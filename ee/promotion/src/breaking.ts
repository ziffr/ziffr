// Promotion (spec 0136): changes to a Metric that can break the numbers the target already has, and the changes the
// Metric page itself would refuse.
import type { Actor } from "@ziffr/core/actor";
import { assertRangeFitsTargets, assertTargetRangeInside } from "@ziffr/core/allowed-range-check";
import { db } from "@ziffr/core/db";
import { formulaInputs } from "@ziffr/core/formula";
import { ratingChangeRefusal } from "@ziffr/core/rating-scale";
import type { FieldChange } from "./compare";
import type { Part } from "./definitions";

/** A change that needs its own tick, with the sentence to show beside it. */
export type BreakingChange = { field: string; values: number; sentence: string };

const LABELS: Record<string, string> = { unit: "unit", period: "period", formula: "formula", scale: "Scale", allowed_min: "Allowed range", allowed_max: "Allowed range" };

/** What one Metric of the target holds: its values, and its targets and projections by period. */
export type Held = { values: number; byPeriod: number };

/** Ids and slugs asked about in one request. */
const BATCH = 500;
const batches = <T>(list: T[]): T[][] => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));

/** Counts what the target's Metrics hold, for all of them together. A Derived Metric takes no values of its own: its
 * history is that of what it is calculated from. */
export async function heldValues(target: Actor, metrics: { id: number; formula?: string | null }[]): Promise<(id: number) => Held> {
  const slugsOf = new Map(metrics.map((m) => [m.id, m.formula ? formulaInputs(m.formula) : []]));
  const bySlug = new Map<string, number>();
  for (const slugs of batches([...new Set([...slugsOf.values()].flat())])) {
    const found = await db().from("metrics").select("id, slug").eq("workspace_id", target.workspaceId).in("slug", slugs).throwOnError();
    for (const r of found.data ?? []) bySlug.set(String(r.slug), Number(r.id));
  }
  const counts = new Map<number, Held>();
  for (const ids of batches([...new Set([...slugsOf.keys(), ...bySlug.values()])])) {
    const found = await db().rpc("promotion_value_counts", { p_workspace: target.workspaceId, p_metrics: ids }).throwOnError();
    for (const r of (found.data ?? []) as { metric_id: number; observations: number; series: number }[]) counts.set(Number(r.metric_id), { values: Number(r.observations), byPeriod: Number(r.series) });
  }
  return (id) => {
    const own = new Set([id, ...(slugsOf.get(id) ?? []).flatMap((s) => bySlug.get(s) ?? [])]);
    return { values: [...own].reduce((sum, i) => sum + (counts.get(i)?.values ?? 0), 0), byPeriod: counts.get(id)?.byPeriod ?? 0 };
  };
}

const words = (e: unknown): string => (e instanceof Error ? e.message : "This change is refused on the Metric's page.");

/** What taking the source's changes would break in the target, and why some of them are refused outright. */
export async function metricRisks(target: Actor, source: Part, existing: Part, changes: FieldChange[], held: (id: number) => Held): Promise<{ breaking: BreakingChange[]; refusals: string[] }> {
  const m = existing.metric;
  const next = source.metric;
  const differing = new Set(changes.map((c) => c.field));
  const refusals: string[] = [];
  if (!m || !next || !differing.size) return { breaking: [], refusals };
  if (existing.locked) return { breaking: [], refusals: [existing.locked] };
  const { values, byPeriod } = held(m.id);
  if (differing.has("kind")) refusals.push("A Number does not become a Rating, or a Rating a Number.");
  if (differing.has("period")) {
    if (values) refusals.push("The period cannot change once the Metric has values: they would sit in the wrong periods.");
    else if (byPeriod) refusals.push("The period cannot change while the Metric has targets or projections by period.");
  }
  if (m.kind === "rating") {
    const columns = next as unknown as Record<string, unknown>;
    const why = ratingChangeRefusal(m as unknown as Record<string, unknown>, Object.fromEntries([...differing].filter((f) => f in columns).map((f) => [f, columns[f]])));
    if (why) refusals.push(why);
  }
  const range = { min: next.allowed_min ?? null, max: next.allowed_max ?? null };
  if (differing.has("allowed_min") || differing.has("allowed_max")) {
    if (next.formula || source.fields.total_targets) refusals.push("A Derived Metric or Total has no allowed range: nobody sends it values.");
    else if (m.owner_id !== target.personId) refusals.push("Only the Metric's owner sets or changes its allowed range.");
  }
  if (["allowed_min", "allowed_max", "target_min", "target_max"].some((f) => differing.has(f))) {
    try {
      assertTargetRangeInside(range as never, next.target_min, next.target_max);
      await assertRangeFitsTargets(target.workspaceId, { id: m.id, target_min: next.target_min, target_max: next.target_max }, range as never);
    } catch (e) {
      refusals.push(words(e));
    }
  }
  const breaking = values
    ? Object.keys(LABELS).filter((f) => differing.has(f)).filter((f) => !(f === "allowed_max" && differing.has("allowed_min")))
      .map((field) => ({ field, values, sentence: `${existing.name} has ${values} ${values === 1 ? "value" : "values"} in this Workspace. Changing its ${LABELS[field]} changes what they mean.` }))
    : [];
  return { breaking, refusals };
}
