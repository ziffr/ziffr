// Filling a Workspace with a Partner Kit's Demo Data (GLOSSARY: Demo Data, Made-up Value; spec 0005 of Partner Kits, T5).
// A paid feature. Every value, target and comment written is marked as made up (core/kit-demo-data.ts says where it may go
// and removes it). Nothing is sent: no Workflow, Webhook or Alert is started. What is there already is never replaced.
// The file is untrusted: it is read by `parseDemoData`, and it reaches only Metrics the Owner sees in their Workspace.
import { type Actor } from "@ziffr/core/actor";
import { readAllowedRange } from "@ziffr/core/allowed-range-check";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures } from "@ziffr/core/feature-access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { assertDemoDataOwner, markDemoData, mayHoldDemoData } from "@ziffr/core/kit-demo-data";
import { sealedSeriesSaves } from "@ziffr/core/metrics";
import { seenMetrics } from "@ziffr/core/pack-export";
import { periodEnd, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { written } from "@ziffr/core/record-value";
import { insertSealed, reserveIds } from "@ziffr/core/sealed-columns";
import type { Metric } from "@ziffr/core/types";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { workspaceCipher } from "@ziffr/core/workspace-keys";
import { generate, seriesLimits } from "@ziffr/showcase/generate";
import { checkDemoFile, type DemoFile } from "@ziffr/pack/demo-file";

/** The periods filled when the file says nothing. */
const DEFAULT_PERIODS = 24;

export type DemoDataFilled = { metrics: number; values: number; targets: number; comments: number; /** Entries of the file that fit no Metric here. */ missing: string[] };

/** A Metric that takes values: entered, not calculated, not archived, no Rating and no Hierarchy cell. */
const takesValues = (m: Metric) => !m.archived_at && !m.formula && m.kind !== "rating" && !m.hierarchy_cell && !m.hierarchy_item_id && !m.offered_inputs?.length;

/** The Metric each entry means: the one set up from a Starter Kit under that key, else the one whose name reads as that key ("Open leads" for open-leads). */
async function metricsOf(actor: Actor, data: DemoFile): Promise<(Metric | undefined)[]> {
  const seen = [...(await seenMetrics(actor)).values()].filter(takesValues).sort((a, b) => a.id - b.id);
  const { data: items, error } = await db().from("pack_setup_items").select("object_id, pack_key").eq("workspace_id", actor.workspaceId).eq("kind", "metric").order("id").limit(5000);
  if (error) throw new Error("The Set ups could not be read.");
  const used = new Set<number>();
  return data.metrics.map((entry) => {
    const byKey = new Set((items ?? []).filter((i) => i.pack_key === entry.id).map((i) => Number(i.object_id)));
    const found = seen.find((m) => !used.has(m.id) && byKey.has(m.id)) ?? seen.find((m) => !used.has(m.id) && m.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === entry.id);
    if (found) used.add(found.id);
    return found;
  });
}

/** Whether filling is offered to this Owner here: the Workspace holds no real value. */
export async function demoDataAllowedHere(actor: Actor): Promise<boolean> {
  await assertDemoDataOwner(actor);
  return mayHoldDemoData(actor);
}

/** Fills the Workspace from a demo.json: the ended periods up to today that hold nothing yet. */
export async function fillDemoData(actor: Actor, file: unknown, now = new Date()): Promise<DemoDataFilled> {
  await assertDemoDataOwner(actor);
  await assertPartnerFeatures(actor);
  if (typeof file !== "string" || !file.trim()) throw new Error("Choose a demo.json file.");
  const read = checkDemoFile(file);
  if (!read.ok) throw new Error(`demo.json: ${read.problems[0]?.path ? `${read.problems[0].path} ` : ""}${read.problems[0]?.message ?? "it could not be read."}`);
  if (!(await mayHoldDemoData(actor))) throw new Error("This Workspace has real values, so demo data cannot go here. Use an empty Workspace.");
  const ws = actor.workspaceId;
  const [metrics, yearStart, day, cipher] = await Promise.all([metricsOf(actor, read.value), yearStartOf(ws), workspaceToday(ws, now), workspaceCipher(ws)]);
  const today = new Date(`${day}T00:00:00`);
  const done: DemoDataFilled = { metrics: 0, values: 0, targets: 0, comments: 0, missing: [] };
  // The mark goes on first: a fill that stops half way is still said and can be removed.
  if (metrics.some(Boolean)) await markDemoData(ws, true);
  for (const [index, entry] of read.value.metrics.entries()) {
    const m = metrics[index];
    if (!m) { done.missing.push(entry.id); continue; }
    done.metrics++;
    const n = entry.values?.length ?? entry.periods ?? DEFAULT_PERIODS;
    const current = periodStart(today, m.period, yearStart);
    // Oldest first, the last being the period that ended most recently.
    const periods = Array.from({ length: n }, (_, i) => shiftPeriod(current, m.period, i - n));
    const range = await readAllowedRange(ws, m.id);
    const fit = (v: number) => Number(Math.min(range.max ?? Infinity, Math.max(range.min ?? -Infinity, v)).toFixed(m.decimals ?? 2));
    const series = (entry.values ?? generate({
      shape: entry.shape ?? "steady-growth", level: entry.level, from: entry.from, to: entry.to, periods: n, seed: `${entry.seed ?? 0}:${entry.id}`,
      ...seriesLimits({ allowedMin: range.min ?? undefined, allowedMax: range.max ?? undefined, level: entry.level, from: entry.from, to: entry.to, targets: entry.targets }, m.format === "percent" || m.unit === "%"),
    })).map((v, i) => entry.points?.find((p) => p.at === i)?.value ?? v);

    const has = await db().from("observations").select("period_start").eq("workspace_id", ws).eq("metric_id", m.id).in("period_start", periods);
    if (has.error) throw new Error("The values could not be read.");
    const taken = new Set((has.data ?? []).map((r) => String(r.period_start).slice(0, 10)));
    const rows = periods.map((period_start, i) => ({ period_start, value: fit(series[i]!) })).filter((r) => !taken.has(r.period_start));
    if (rows.length) {
      // Sealed as any value taken in is (replace-value.ts).
      const ids = await reserveIds("observations", rows.length);
      await db().from("observations").insert(rows.map((r, i) => {
        const sealed = written(cipher, "observations", ids[i]!, r.value);
        const recorded = new Date(Math.min(now.getTime(), Date.parse(`${periodEnd(r.period_start, m.period)}T09:00:00Z`) + 86_400_000)).toISOString();
        return { id: ids[i]!, metric_id: m.id, period_start: r.period_start, value: sealed.value, value_sealed: sealed.value_sealed, submitter_id: actor.personId, source: "web_form", created_at: recorded, made_up: true };
      })).throwOnError();
      done.values += rows.length;
    }

    // Targets, for periods that have none. A later position than the newest value is the running period and those after it.
    const at = (i: number) => periods[i] ?? shiftPeriod(current, m.period, i - n);
    const wanted = new Map((entry.targets ?? []).map((t) => [at(t.at), fit(t.value)]));
    if (wanted.size) {
      const set = await db().from("series_values").select("period_start").eq("workspace_id", ws).eq("metric_id", m.id).eq("kind", "target").in("period_start", [...wanted.keys()]);
      if (set.error) throw new Error("The targets could not be read.");
      for (const r of set.data ?? []) wanted.delete(String(r.period_start).slice(0, 10));
    }
    if (wanted.size) {
      const saves = await sealedSeriesSaves(ws, m.id, "target", [...wanted].map(([period, value]) => ({ period, value })));
      const { error } = await db().rpc("set_series_values", { p_metric: m.id, p_kind: "target", p_saves: saves, p_removes: [], p_note: "Demo data" });
      if (error) throw new Error("The targets could not be saved.");
      await db().from("series_values").update({ made_up: true }).eq("workspace_id", ws).eq("metric_id", m.id).eq("kind", "target").in("period_start", [...wanted.keys()]).throwOnError();
      done.targets += wanted.size;
    }

    // A comment is a closed Question from the Owner to themself, so nobody is told and nothing is left to do.
    for (const c of entry.points ?? []) {
      if (!c.note) continue;
      const period = periods[c.at];
      if (!period) continue;
      const there = await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).eq("made_up", true);
      if (there.error) throw new Error("The comments could not be read.");
      if (there.count) continue;
      await insertSealed("actions", ws, [{ metric_id: m.id, period_start: period, asker_id: actor.personId, assignee_id: actor.personId, kind: "question", status: "closed", question: `Made up: ${c.note}`, made_up: true }]);
      done.comments++;
    }
  }
  if (done.values || done.targets || done.comments) await audit(actor, { kind: "workspace.demo_data_filled", object: { type: "workspace", id: ws }, details: { values: done.values, targets: done.targets, comments: done.comments, metrics: done.metrics } });
  return done;
}
