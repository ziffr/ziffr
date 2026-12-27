// Calculated values (GLOSSARY: Derived Metric, Offered Metric, Offer; spec 0104 ticket 3): a Metric calculated over offered numbers stores its
// values as observations of its own (source "calculated"), one per period, worked out from FINAL values only (the offered ones come final
// from `readOfferedMetrics`, the own ones are filtered here) and written again when a source corrects a value. Only this module writes them,
// through one database function that looks again, inside its own transaction, at the Metric, its Workspace and every Offer behind it:
// when any is no longer live NOTHING is written (an Offer withdrawn between the read and the write writes no value). A person can never write
// one (the database refuses every other write, trigger observations_not_calculated). What is stored stays when the Offer ends: history is
// kept, nothing new is written. It acts for no person (the route is the job secret's); the owner of the Metric is only the one whose view of
// the offered numbers is read, and when they are no longer a member the job writes nothing.
import { lockedKitThings } from "./kit-lock.js";
import { type Actor } from "./actor";
import { recordAudit } from "./audit-log";
import { markCalculationStopped, targetServesOffers, tellStoppedCalculations } from "./calculated-stop";
import { db } from "./db";
import { evaluate, formulaInputs, offeredInputIds, usesPrevious } from "./formula";
import { isFinalState } from "./value-state";
import { readOfferedMetrics } from "./offered-metrics";
import { offeredKey } from "./offered-overlay";
import { shiftPeriod } from "./periods";
import { reserveIds, sealRow } from "./sealed-columns";
import { getLatestObservations, getMetrics } from "./workspace-data";

const BATCH = 200;

/** What one run did for one Metric: values written, or why nothing was (no word of which Offer or Workspace). */
export type CalculatedRun = { written: number; reason: "ok" | "not-live" | "not-ready" };

/** Works out the values of one calculated Metric and stores those that are new or changed. Checks everything again on every run. */
export async function recomputeCalculatedMetric(metricId: number): Promise<CalculatedRun> {
  const row = await db().from("metrics").select("id, workspace_id, offered_inputs, calculation_stopped_at").eq("id", metricId).maybeSingle();
  if (row.error) throw new Error("A calculated Metric could not be read.");
  if (!row.data) return { written: 0, reason: "not-live" };
  const ws = row.data.workspace_id as string;
  // A Metric that is not live is not waiting for anything: the "Updating" mark goes, so no tile says so for ever.
  const clearMark = async () => { await db().from("metrics").update({ calculation_queued_at: null }).eq("id", metricId).not("calculation_queued_at", "is", null); };
  const notLive = async (): Promise<CalculatedRun> => { await clearMark(); return { written: 0, reason: "not-live" }; };
  // Not ready (the owner is no member, an own input is itself calculated): nothing to wait for either, so the mark goes too.
  const notReady = async (): Promise<CalculatedRun> => { await clearMark(); return { written: 0, reason: "not-ready" }; };
  // A stopped Metric (its Offer ended, spec 0104 decision 2) takes no new values until its Owner resumes it; what it holds stays.
  if (row.data.calculation_stopped_at) return notLive();
  const m = (await getMetrics(ws)).find((x) => x.id === metricId);
  if (!m || !m.uses_offered_inputs || !m.formula || m.archived_at) return notLive();
  // The Workspace is an ordinary one that accepts Offers, and Offers are on (the demo, a Practice and a Trial Workspace never compute). When it
  // no longer is, that is an ending too (decision 11): the Metric stops, keeps its values and its Owner is told.
  if (!(await targetServesOffers(ws))) { await markCalculationStopped(metricId); return notLive(); }
  const entries = (Array.isArray(row.data.offered_inputs) ? row.data.offered_inputs : []) as { metric?: number; offer?: string }[];
  const ids = offeredInputIds(m.formula);
  if (!ids.length || ids.some((id) => !entries.some((e) => e.metric === id))) return notLive();
  // Entries left from an earlier formula stay stored (they keep the audience of the values built from them) but are not inputs now.
  const used = entries.filter((e) => typeof e.metric === "number" && ids.includes(e.metric));
  const offers = await db().from("offers").select("id, metric_id").eq("target_workspace_id", ws).is("withdrawn_at", null).eq("allow_calculations", true).in("id", used.map((e) => String(e.offer)));
  if (offers.error) throw new Error("A calculated Metric could not be read.");
  // Each input needs one live Offer; an earlier Offer of the same Metric that has ended does not matter once another serves it.
  if (ids.some((id) => !used.some((e) => e.metric === id && (offers.data ?? []).some((o) => o.id === e.offer && o.metric_id === id)))) return notLive();
  // The offered numbers are read as the Metric's owner reads them: a person who is a member of this Workspace, never a Guest.
  const member = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", m.owner_id).maybeSingle();
  if (member.error) throw new Error("A calculated Metric could not be read.");
  const role = member.data?.role as Actor["role"] | undefined;
  if (!role || role === "guest") return notReady();
  const read = await readOfferedMetrics({ personId: m.owner_id, workspaceId: ws, role }, ids, "member");
  if (ids.some((id) => !read[id])) return notLive();

  const columns = new Map<string, Map<string, number>>();
  for (const id of ids) columns.set(offeredKey(id), new Map(read[id]!.series.map((p) => [p.period, p.value])));
  if ((await lockedKitThings(ws)).metric.has(m.id)) return notLive();
  const all = await getMetrics(ws);
  const own = formulaInputs(m.formula).filter((s) => !columns.has(s)).map((s) => all.find((x) => x.slug === s));
  if (own.some((x) => !x || x.formula || x.total)) return notReady();
  // Values are stored period by period as the inputs have them: one over a longer period than its own inputs would be wrong (spec 0108), so nothing is written.
  if (own.some((x) => x!.period !== m.period) || ids.some((id) => read[id]!.period !== m.period)) return notReady();
  const ownIds = own.map((x) => x!.id);
  if (ownIds.length) {
    // Own numbers count once they are final, as the offered ones are: a period waiting for approval is left out.
    const [values, states] = await Promise.all([getLatestObservations(ws, { metricIds: ownIds, withHeld: true }), db().from("period_states").select("metric_id, period_start, state").in("metric_id", ownIds)]);
    if (states.error) throw new Error("A calculated Metric could not be read.");
    const open = new Set((states.data ?? []).filter((s) => !isFinalState(s.state as string)).map((s) => `${s.metric_id}|${s.period_start}`));
    for (const x of own) {
      const col = new Map<string, number>();
      for (const o of values) if (o.metric_id === x!.id && typeof o.value === "number" && !open.has(`${o.metric_id}|${o.period_start}`)) col.set(o.period_start, o.value);
      columns.set(x!.slug, col);
    }
  }
  const inputs = formulaInputs(m.formula);
  const back = usesPrevious(m.formula);
  const periods = [...new Set(inputs.flatMap((s) => [...(columns.get(s)?.keys() ?? [])]))].sort();
  const wanted = periods.flatMap((period) => {
    const vars = Object.fromEntries(inputs.map((s) => [s, columns.get(s)?.get(period) ?? NaN]));
    const before = back ? Object.fromEntries(inputs.map((s) => [s, columns.get(s)?.get(shiftPeriod(period, m.period, -1)) ?? NaN])) : {};
    const value = evaluate(m.formula!, vars, before);
    return value === null ? [] : [{ period, value }];
  });
  const latest = await getLatestObservations(ws, { metricIds: [m.id], withHeld: true });
  const stored = new Map(latest.map((o) => [o.period_start, o.value]));
  const storedId = new Map(latest.map((o) => [o.period_start, o.id]));
  const changed = wanted.filter((w) => stored.get(w.period) !== w.value);
  let written = 0;
  // Even with nothing to write the function runs: it looks again at everything and clears the "Updating" mark where all is live.
  for (let i = 0; i === 0 || i < changed.length; i += BATCH) {
    const part = changed.slice(i, i + BATCH);
    const idsFor = part.length ? await reserveIds("observations", part.length) : [];
    const rows = await Promise.all(part.map(async (w, k) => {
      const sealed = await sealRow("observations", ws, { id: idsFor[k], value: w.value });
      // prev: the stored value compared with; the database skips the row when another run has written that period since.
      return { id: idsFor[k], period: w.period, value: sealed.value ?? null, value_sealed: sealed.value_sealed ?? null, prev: storedId.get(w.period) ?? null };
    }));
    const { data, error } = await db().rpc("write_calculated_values", { p_metric: m.id, p_workspace: ws, p_rows: rows });
    if (error) throw new Error("Calculated values could not be written.");
    // 0 for a non-empty batch: something stopped being live between the read and the write; the rest waits for the next run.
    if (part.length && Number(data) === 0) return { written, reason: "not-live" };
    written += Number(data) || 0;
  }
  // The target's log (spec 0104 decision 8): one entry per run that wrote, with the count only, never a value.
  if (written > 0) await recordAudit(ws, null, { kind: "offer.calculation_recalculated", object: { type: "metric", id: m.id, name: m.name }, details: { values: written } });
  return { written, reason: "ok" };
}

const MOST_METRICS = 200;
const MOST_MS = 40_000;
let sweepAfter = 0;

/** The sweep: every calculated Metric over offered numbers is looked at (a Metric's own run decides what it may write). Metrics marked
 * "Updating" go first; the job stops after MOST_METRICS Metrics or about 40 seconds and the rest waits for the next run (the others carry on
 * from where this run stopped). Answers counts only. */
export async function calculatedJob(): Promise<{ metrics: number; written: number; stopped: number; failed: number; told: number }> {
  const out = { metrics: 0, written: 0, stopped: 0, failed: 0, told: 0 };
  // Newly stopped Metrics tell their Owner first, once (a failed run of the rest must not keep it waiting).
  try { out.told = await tellStoppedCalculations(); } catch { out.failed++; }
  const began = Date.now();
  const spent = () => out.metrics >= MOST_METRICS || Date.now() - began > MOST_MS;
  const run = async (id: number) => {
    out.metrics++;
    try {
      const r = await recomputeCalculatedMetric(id);
      out.written += r.written;
      if (r.reason !== "ok") out.stopped++;
    } catch {
      out.failed++;
    }
  };
  const queued = await db().from("metrics").select("id").eq("uses_offered_inputs", true).is("archived_at", null).is("calculation_stopped_at", null).not("calculation_queued_at", "is", null).order("calculation_queued_at").limit(MOST_METRICS);
  if (queued.error) throw new Error("Calculated Metrics could not be listed.");
  const done = new Set<number>();
  for (const r of queued.data ?? []) {
    if (spent()) return out;
    done.add(r.id as number);
    await run(r.id as number);
  }
  const rest = await db().from("metrics").select("id").eq("uses_offered_inputs", true).is("archived_at", null).is("calculation_stopped_at", null).gt("id", sweepAfter).order("id").limit(MOST_METRICS);
  if (rest.error) throw new Error("Calculated Metrics could not be listed.");
  if (!(rest.data ?? []).length) sweepAfter = 0;
  for (const r of rest.data ?? []) {
    if (spent()) return out;
    sweepAfter = r.id as number;
    if (!done.has(sweepAfter)) await run(sweepAfter);
  }
  return out;
}
