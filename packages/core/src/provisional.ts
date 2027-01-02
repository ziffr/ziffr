// Provisional values (GLOSSARY: Provisional value, Update Request; spec 0149). A value given for the running period in
// answer to an Update Request is kept in `provisional_values`, never among the Observations, so nothing that reads
// Observations counts it. The first ordinary value of the period replaces it; a newer provisional one replaces an older.
import { kitLockRefusal, withoutLocked } from "./kit-lock";
import { randomUUID } from "node:crypto";
import { condensedSpans } from "./condensed-values";
import { db } from "./db";
import { formulaInputs } from "./formula";
import { buildSeries } from "./series";
import { totalParts } from "./total-parts";
import { restsOnTotal } from "./totals";
import { formulaTargets, getLatestObservations, getMetrics, withInputs } from "./workspace-data";
import { yearStartFor, yearStartOf } from "./fiscal-year";
import { periodStart } from "./periods";
import type { Period } from "./types";
import type { Metric, Observation } from "./types";
import { openRows, sealRow } from "./sealed-columns";
import { announceJourney } from "./webhook-announce";
import { closePrompt } from "./prompt-ways";
import { workspaceToday } from "./workspace-clock";
import { settingsChanged, workspaceSettingsOf } from "./workspace-row";
import { markAnswered } from "./update-request-notice";
import type { ShownProvisional } from "./provisional-words";
import type { ValueSource } from "./types";

/** The Provisional value a period currently shows. Visibility is the caller's: ask only for Metrics the person sees. */
export type Provisional = { metricId: number; period: string; asOf: string; value: number; submitterId: string | null };

/** The one helper that says whether a shown value is provisional: for each Metric and period with a Provisional value
 * and no Observation of that period, the value. Anything not listed is an ordinary value. */
export async function provisionalValues(ws: string, metricIds: number[]): Promise<Provisional[]> {
  if (!metricIds.length) return [];
  // Read by Workspace and cut here: a list of thousands of ids does not fit a request.
  const wanted = new Set(metricIds);
  const { data: all, error } = await db().from("provisional_values").select("id, metric_id, period_start, as_of, value, value_sealed, submitter_id, created_at").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error("The provisional values could not be read.", { cause: error });
  const latest = new Map<string, Record<string, unknown>>();
  for (const r of (all ?? []).filter((x) => wanted.has(Number(x.metric_id)))) if (!latest.has(`${r.metric_id}:${r.period_start}`)) latest.set(`${r.metric_id}:${r.period_start}`, r);
  const rows = [...latest.values()];
  if (!rows.length) return [];
  metricIds = [...new Set(rows.map((r) => Number(r.metric_id)))];
  const [{ data: firm }, spans, { data: kept }, today] = await Promise.all([
    db().from("observations").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", metricIds).in("period_start", [...new Set(rows.map((r) => r.period_start as string))]),
    condensedSpans(ws, metricIds),
    db().from("metrics").select("id, retention").eq("workspace_id", ws).in("id", metricIds),
    workspaceToday(ws),
  ]);
  // The first month Retention still keeps (spec 0033): an older period is gone, or about to be.
  const horizon = new Map((kept ?? []).flatMap((m) => {
    const months = Number((m.retention as { keep_months?: unknown } | null)?.keep_months);
    if (!Number.isInteger(months) || months <= 0) return [];
    const from = new Date(`${today}T00:00:00Z`);
    from.setUTCMonth(from.getUTCMonth() - months, 1);
    return [[Number(m.id), from.toISOString().slice(0, 10)] as const];
  }));
  const shown = rows.filter((r) => {
    const period = String(r.period_start), metric = Number(r.metric_id);
    return !(firm ?? []).some((o) => o.metric_id === metric && o.period_start === period)
      && !spans.some((c) => c.metric_id === metric && c.period_start <= period && c.period_end >= period)
      && period >= (horizon.get(metric) ?? "");
  });
  const opened = (await openRows("provisional_values", ws, shown)) as Record<string, unknown>[];
  return opened.flatMap((r) => typeof r.value === "number" ? [{ metricId: Number(r.metric_id), period: String(r.period_start), asOf: String(r.as_of), value: r.value, submitterId: (r.submitter_id as string | null) ?? null }] : []);
}

/** For each Metric, the Provisional value of its latest such period: what a page shows beside the final numbers. A
 * Derived Metric or Total with a Provisional input has one too, worked out for display only.
 * Visibility is the caller's: pass only Metrics the person sees; `sees` says which parts a Total may count, and without
 * it no Total has a value. */
export async function shownProvisional(ws: string, metricIds: number[], forExport = false, sees?: (metricId: number) => boolean): Promise<Record<number, ShownProvisional>> {
  const out: Record<number, ShownProvisional> = {};
  // A locked Starter Kit's numbers are shown nowhere (kit-lock.ts); a data export keeps them, as it keeps ordinary values.
  const ids = forExport ? metricIds : await withoutLocked(ws, metricIds, (id) => id);
  if (!ids.length) return out;
  const take = (id: number, p: ShownProvisional) => { if (!out[id] || out[id].period < p.period) out[id] = { period: p.period, asOf: p.asOf, value: p.value }; };
  // Most Workspaces hold none: then nothing further is read. Whether one holds any comes with the Workspace's own row.
  const row = await workspaceSettingsOf(ws);
  if (!row) throw new Error("The provisional values could not be read.");
  if (!(row.provisional_values as unknown[]).length) return out;
  const metrics = await getMetrics(ws);
  const wanted = new Set(ids);
  // Nor is a number worked out from a locked one: its value would tell of the input.
  const derived = metrics.filter((m) => wanted.has(m.id) && m.formula && !m.uses_offered_inputs && (sees || !restsOnTotal(m)));
  const inputsOf = new Map(derived.map((m) => [m.id, withInputs(metrics, [m.id])]));
  const all = [...new Set([...inputsOf.values()].flat())];
  const open = new Set(forExport ? all : await withoutLocked(ws, all, (id) => id));
  const worked = derived.filter((m) => inputsOf.get(m.id)!.every((id) => open.has(id)));
  const needed = withInputs(metrics, worked.map((m) => m.id));
  const early = await provisionalValues(ws, [...new Set([...ids, ...needed])]);
  for (const p of early) if (wanted.has(p.metricId)) take(p.metricId, p);
  const inputs = early.filter((p) => needed.includes(p.metricId));
  if (inputs.length) for (const [id, p] of await workedOut(ws, metrics, worked, needed, inputs, sees)) take(id, p);
  return out;
}

/** The Derived Metrics and Totals among `worked` in the periods where an input is Provisional. The values are built in
 * memory and returned for display: nothing is stored, so nothing that counts reads them. */
async function workedOut(ws: string, metrics: Metric[], worked: Metric[], needed: number[], inputs: Provisional[], sees?: (metricId: number) => boolean): Promise<[number, ShownProvisional][]> {
  const [observations, targets, yearStart, today] = await Promise.all([getLatestObservations(ws, { metricIds: needed }), formulaTargets(ws, metrics, needed), yearStartOf(ws), workspaceToday(ws)]);
  const totals = sees && (await totalParts(ws, metrics.filter((m) => needed.includes(m.id)), { sees }));
  const added = inputs.map((p) => ({ metric_id: p.metricId, period_start: p.period, value: p.value }) as Observation);
  const series = buildSeries(metrics.filter((m) => needed.includes(m.id)), [...observations, ...added], targets, totals || undefined, yearStart, today);
  return worked.flatMap((m) => {
    const slugs = new Set(formulaInputs(m.formula!));
    const own = inputs.filter((p) => slugs.has(metrics.find((x) => x.id === p.metricId)?.slug ?? ""));
    return (series[m.slug] ?? []).flatMap((point): [number, ShownProvisional][] => {
      const behind = own.filter((p) => p.period === point.period).map((p) => p.asOf).sort();
      // The oldest day of its inputs: the number is no newer than that.
      return behind.length ? [[m.id, { period: point.period, asOf: behind[0], value: point.value }]] : [];
    });
  });
}

/** Whether any of these Metrics holds a Provisional value: a Workspace Export with one says a newer format. */
export async function hasProvisional(ws: string, metricIds: number[]): Promise<boolean> {
  for (let i = 0; i < metricIds.length; i += 200) {
    const { data, error } = await db().from("provisional_values").select("id").eq("workspace_id", ws).in("metric_id", metricIds.slice(i, i + 200)).limit(1);
    if (error) throw new Error("The provisional values could not be read.", { cause: error });
    if (data?.length) return true;
  }
  return false;
}

/** A Provisional value out of an import (spec 0149): kept apart from values, with no person and no Update Request. The
 * id makes a repeated run add nothing. */
export async function importProvisional(ws: string, metricId: number, period: string, value: number, more: { asOf: string; createdAt?: string; id?: string }): Promise<void> {
  const row = await sealRow("provisional_values", ws, { id: more.id ?? randomUUID(), workspace_id: ws, metric_id: metricId, period_start: period, as_of: more.asOf, value, source: "web_form", ...(more.createdAt ? { created_at: more.createdAt } : {}) });
  const { error } = await db().from("provisional_values").upsert(row, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error("Values could not be written.");
  settingsChanged();
}

/** The Update Request a value from this sender answers, or null when the value is an ordinary one: it came by a Prompt
 * of one, or the sender has such a Prompt open for this Metric and period (in the same person's place, `standsFor`) and
 * was not also asked the ordinary way. While the period runs, an expired or cancelled request still counts: the number
 * cannot be the final one yet. A form names no Prompt on a personal link, so there a closed one counts too: that is how
 * an early number is corrected, or a cancelled request answered late. A period that is over or has a value takes only
 * ordinary ones. */
export async function updateAskAnswered(ws: string, metricId: number, period: string, senderId: string | null, promptId: number | null, standsFor: string | null = null, typedInForm = false): Promise<{ requestId: number } | null> {
  const [{ data, error }, { data: firm, error: unread }, { data: metric, error: noMetric }] = await Promise.all([
    db().from("prompts").select("id, submitter_id, stands_in_for, answered_at, update_request_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period),
    db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).limit(1),
    db().from("metrics").select("period").eq("workspace_id", ws).eq("id", metricId).maybeSingle(),
  ]);
  // Unreadable must not pass for "not asked": an early number would then stand as the final one.
  if (error || unread || noMetric) throw new Error("The value could not be recorded. Try again in a moment.", { cause: error ?? unread ?? noMetric });
  // With a value already there, this one follows the Metric's In-period Aggregation and Approval, as any value does.
  if (firm?.length || !metric) return null;
  const today = await workspaceToday(ws);
  // Once the period is over, what arrives is its number.
  if (periodStart(today, metric.period as Period, await yearStartFor(ws, metric.period as Period)) !== period) return null;
  const all = data ?? [];
  const replied = promptId === null ? undefined : all.find((p) => Number(p.id) === promptId);
  if (replied && replied.update_request_id === null) return null;
  let ids: number[];
  if (replied) ids = [Number(replied.update_request_id)];
  else {
    const mine = all.filter((p) => p.submitter_id === senderId && (p.stands_in_for ?? null) === standsFor && (typedInForm || p.answered_at === null));
    if (mine.some((p) => p.update_request_id === null)) return null;
    ids = mine.map((p) => Number(p.update_request_id));
  }
  // A Feed has no Prompts: what it sends for a Metric asked of it (Run now) is early too, until the request expires. A
  // cancelled one still counts: the run it started goes on.
  let expiring: string | null = null;
  if (!ids.length && senderId && replied === undefined) {
    const { data: feed, error: noFeed } = await db().from("feeds").select("person_id").eq("workspace_id", ws).eq("person_id", senderId).maybeSingle();
    if (noFeed) throw new Error("The value could not be recorded. Try again in a moment.", { cause: noFeed });
    if (feed) {
      const { data: items, error: noItems } = await db().from("update_request_metrics").select("request_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period);
      if (noItems) throw new Error("The value could not be recorded. Try again in a moment.", { cause: noItems });
      ids = (items ?? []).map((i) => Number(i.request_id));
      expiring = today;
    }
  }
  if (!ids.length) return null;
  let query = db().from("update_requests").select("id").eq("workspace_id", ws).in("id", ids);
  if (expiring) query = query.gte("expires_on", expiring);
  const { data: open, error: noRequest } = await query.order("id", { ascending: false }).limit(1);
  if (noRequest) throw new Error("The value could not be recorded. Try again in a moment.", { cause: noRequest });
  return open?.[0] ? { requestId: Number(open[0].id) } : null;
}

/** Keeps a Provisional value, closes the Update Request asks for it and tells Webhooks, marked `provisional`. The
 * ordinary asking of the period is not touched. */
export async function recordProvisional(i: { ws: string; metricId: number; period: string; value: number; submitterId: string | null; source: ValueSource; requestId: number; said: string }): Promise<void> {
  const asOf = await workspaceToday(i.ws);
  const row = await sealRow("provisional_values", i.ws, { id: randomUUID(), workspace_id: i.ws, metric_id: i.metricId, period_start: i.period, as_of: asOf, value: i.value, submitter_id: i.submitterId, source: i.source, request_id: i.requestId });
  const { error } = await db().from("provisional_values").insert(row);
  if (kitLockRefusal(error)) throw kitLockRefusal(error)!;
  if (error) throw new Error("The value could not be recorded. Try again in a moment.", { cause: error });
  // The Workspace's row says whether it holds any: read again if asked later in this request.
  settingsChanged();
  const { data: open } = await db().from("prompts").select("id").eq("workspace_id", i.ws).eq("metric_id", i.metricId).eq("period_start", i.period).not("update_request_id", "is", null).is("answered_at", null);
  for (const p of open ?? []) await closePrompt(i.ws, Number(p.id), i.source === "spreadsheet" ? "web_form" : i.source, i.said);
  await markAnswered(i.ws, i.metricId, i.period);
  for (const type of ["value.submitted", "value.recorded"] as const) await announceJourney(type, i.metricId, i.period, { personId: i.submitterId, provisional: true });
}
