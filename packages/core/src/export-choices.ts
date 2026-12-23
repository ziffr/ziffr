// What the screens of Scheduled Exports need before one is saved (GLOSSARY: Scheduled Export; spec 0132, ticket #3520): what can
// be chosen, about how large a run would be, and whether files may be sent to storage on this Installation.
// SECURITY: Owners and Admins only, checked first. Only Metrics every Member sees and Offered Metrics whose Offer reaches beyond
// members are named or counted, the rule an Export Run applies (givable); anything else is a number without a name. No value leaves: Offered ones are read
// only to count their lines.
import { visibleMetricIds } from "./access";
import { offersAreOn } from "./accepts-offers";
import type { Actor } from "./actor";
import { db } from "./db";
import { count } from "./export-bounds";
import { givable, offeredValues } from "./export-runs";
import { EXPORT_VALUE_ROWS } from "./metric-values-export";
import { MAX_OFFERED_METRICS, readOfferedMetrics, type OfferedMetric } from "./offered-metrics";
import { assertMayLeave } from "./practice";
import { assertManagesExports, METRICS_PER_EXPORT } from "./scheduled-exports";
import { EXPORT_MAX_MB, exportNumber, exportPushAllowed } from "./scheduled-export-settings";
import { settingsInEffect } from "./settings-in-effect";
import { readLinks } from "./tag-rows";
import { visibleTags } from "./tag-sight";
import type { Metric } from "./types";
import { NOT_FINAL_STATES } from "./value-state";
import { getMetrics, withInputs } from "./workspace-data";

/** What an Owner or Admin can put into a Scheduled Export. */
export type ExportChoices = {
  metrics: { id: number; name: string; from: string | null }[];
  tags: { id: string; name: string }[];
};

/** About how large one run of this choice would be. */
export type ExportEstimate = { metrics: number; leftOut: number; rows: number; bytes: number; maxMb: number; tooMuch: boolean };

/** Rough bytes of one `values` line, one `metrics` line and the manifest. */
const BYTES = { csv: 80, json: 170, metric: 150, manifest: 800 };

async function offeredChoices(actor: Actor, only?: number[]): Promise<Map<number, OfferedMetric>> {
  const out = new Map<number, OfferedMetric>();
  if (!(await offersAreOn())) return out;
  // Every Offer, page by page: a run takes an Offered Metric however long ago it was offered, so this does too.
  const offered: number[] = [];
  for (let at = 0; ; at += 1000) {
    const offers = await db().from("offers").select("metric_id").eq("target_workspace_id", actor.workspaceId).is("withdrawn_at", null).order("id").range(at, at + 999);
    if (offers.error) throw new Error("Offered Metrics could not be read. Try again in a moment.");
    offered.push(...(offers.data ?? []).map((o) => o.metric_id as number));
    if ((offers.data ?? []).length < 1000) break;
  }
  const wanted = only && new Set(only);
  const ids = [...new Set(offered)].filter((id) => !wanted || wanted.has(id));
  for (let at = 0; at < ids.length; at += MAX_OFFERED_METRICS) {
    const some = ids.slice(at, at + MAX_OFFERED_METRICS);
    const read = await readOfferedMetrics(actor, some, "beyond");
    for (const id of some) {
      const o = read[id];
      if (o) out.set(id, o);
    }
  }
  return out;
}

/** The Metrics and Tags a Scheduled Export can choose, each by name. */
export async function exportChoices(actor: Actor): Promise<ExportChoices> {
  assertManagesExports(actor);
  const own = await getMetrics(actor.workspaceId);
  const { ok } = await givable(actor.workspaceId, own, own.map((m) => m.id));
  const offered = await offeredChoices(actor);
  // Only Tags the person sees through a Metric, so a name never tells that a private Metric exists.
  const tags = await visibleTags(actor);
  return {
    metrics: [
      ...own.filter((m) => ok.has(m.id)).map((m) => ({ id: m.id, name: m.name, from: null })),
      ...[...offered].map(([id, o]) => ({ id, name: o.name, from: o.source_workspace_name })),
    ].sort((a, b) => (a.from ?? "").localeCompare(b.from ?? "") || a.name.localeCompare(b.name)),
    tags: tags.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** The lines a run leaves out of these recorded values: those of periods waiting for Approval or sent back. */
async function waitingLines(ws: string, ids: number[]): Promise<number> {
  const periods = new Map<number, string[]>();
  for (let at = 0; at < ids.length; at += 100) {
    const { data, error } = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", ids.slice(at, at + 100)).in("state", [...NOT_FINAL_STATES]);
    if (error) throw new Error("The values could not be counted.");
    for (const s of data ?? []) periods.set(s.metric_id as number, [...(periods.get(s.metric_id as number) ?? []), s.period_start as string]);
  }
  let sum = 0;
  for (const [id, some] of periods) sum += (await count("observations", [id], some)) + (await count("breakdown_rows", [id], some));
  return sum;
}

/** About how many Metrics, lines and bytes a run of this choice would hold: counts for the Workspace's own Metrics, and for
 * Offered ones the lines the Offer carries (never a database count, which would include the source's unapproved values).
 * Input is untrusted: anything that is not an id of the right shape, or a Tag the actor does not see, is ignored. */
export async function estimateExport(actor: Actor, input: { metricIds?: unknown; tagIds?: unknown; format?: unknown }): Promise<ExportEstimate> {
  assertManagesExports(actor);
  const ws = actor.workspaceId;
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, METRICS_PER_EXPORT) : []);
  const ids = new Set(list(input?.metricIds).filter((v): v is number => Number.isSafeInteger(v) && (v as number) > 0));
  const asked = list(input?.tagIds).filter((v): v is string => typeof v === "string");
  const tags = new Set<string>();
  if (asked.length) {
    const mine = new Set((await visibleTags(actor)).map((t) => t.id));
    for (const id of asked) if (mine.has(id)) tags.add(id);
  }
  const byTag = new Set<number>();
  if (tags.size) for (const link of await readLinks(ws)) if (tags.has(link.tag_id) && !ids.has(link.metric_id)) byTag.add(link.metric_id);
  const all: Metric[] = await getMetrics(ws);
  const chosen = new Set([...ids, ...byTag]);
  const own = all.filter((m) => chosen.has(m.id));
  // The rule of an Export Run (givable): a withheld Metric is only counted in leftOut.
  const { ok, seen } = await givable(ws, all, own.map((m) => m.id));
  const shown = own.filter((m) => ok.has(m.id));
  const foreign = [...ids].filter((id) => !all.some((m) => m.id === id));
  const offered = foreign.length ? await offeredChoices(actor, foreign) : new Map<number, OfferedMetric>();
  const recorded = shown.filter((m) => !m.formula).map((m) => m.id);
  let rows = recorded.length ? (await count("observations", recorded)) + (await count("breakdown_rows", recorded)) - (await waitingLines(ws, recorded)) : 0;
  for (const [id, o] of offered) rows += offeredValues(id, { ...o, changed: {} }).length;
  // A calculated Metric has no recorded values: about as many as one of its inputs, counting only inputs every Member sees.
  for (const m of shown.filter((m) => m.formula)) {
    const inputs = withInputs(all, [m.id]).filter((id) => id !== m.id && seen.has(id));
    if (inputs.length) rows += Math.round((await count("observations", inputs)) / inputs.length);
  }
  const metrics = shown.length + offered.size;
  // A Metric the person does not see that only a Tag brought is not counted, so a count never tells that it exists.
  const visible = byTag.size ? await visibleMetricIds(ws, actor.personId, all) : new Set<number>();
  const counted = ids.size + [...byTag].filter((id) => ok.has(id) || visible.has(id)).length;
  const leftOut = counted - metrics;
  const bytes = rows * (input?.format === "json" ? BYTES.json : BYTES.csv) + metrics * BYTES.metric + BYTES.manifest;
  const maxMb = exportNumber(EXPORT_MAX_MB, await settingsInEffect());
  return { metrics, leftOut, rows, bytes, maxMb, tooMuch: counted > METRICS_PER_EXPORT || rows > EXPORT_VALUE_ROWS || bytes > maxMb * 1024 * 1024 };
}

/** What the screens may offer in this Workspace: whether files may go to storage, and why nothing can be set up here (the
 * Practice Workspace), if so. */
export async function exportScreenRules(actor: Actor): Promise<{ push: boolean; why: string | null }> {
  assertManagesExports(actor);
  let why: string | null = null;
  try { await assertMayLeave(actor.workspaceId, "webhook"); } catch (e) { why = (e as Error).message; }
  return { push: exportPushAllowed(await settingsInEffect()), why };
}
