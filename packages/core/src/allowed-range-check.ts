// Keeping a Metric's Targets and its Allowed range in step (GLOSSARY: Allowed range, Target Range, Target Series; spec 0107,
// decision 5): an expected value cannot lie outside what the Metric can hold. Reads only; the setter lives in metrics.ts.
import { db } from "./db";
import { Refused } from "./actor";
import { expectedOutside, hasRange, rangeOf, rangeWords, type AllowedRange } from "./allowed-range";
import { openOne, openRows } from "./sealed-columns";

/** The range a Metric holds, read and opened with the Workspace Key. None when it has none or the Metric is not in the Workspace. */
export async function readAllowedRange(ws: string, metricId: number): Promise<AllowedRange> {
  const { data } = await db().from("metrics").select("id, allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  return rangeOf(await openOne("metrics", ws, data));
}

/** Refuses Target Series values outside the Metric's range, before anything is written. The words name the range, which
 * the person changing the Metric's targets may see (they see the Metric). */
export async function assertTargetSeriesInside(ws: string, metricId: number, kind: string, values: readonly number[]): Promise<RangeStamp | null> {
  if (kind !== "target") return null;
  const { data } = await db().from("metrics").select("id, allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  const stamp: RangeStamp = { min: (data?.allowed_min as number | null) ?? null, max: (data?.allowed_max as number | null) ?? null, min_sealed: (data?.allowed_min_sealed as string | null) ?? null, max_sealed: (data?.allowed_max_sealed as string | null) ?? null };
  const range = rangeOf(await openOne("metrics", ws, data));
  if (values.length && hasRange(range) && values.some((v) => expectedOutside(range, v))) throw new Refused(`A target must lie inside the allowed range (${rangeWords(range)}).`);
  return stamp;
}

/** The four range columns of a Metric exactly as read, which `set_series_values` compares under a row lock so a range
 * narrowed in between refuses the save (#2594). Sealed ends stay sealed: nothing here is a number a person may not see. */
export type RangeStamp = { min: number | null; max: number | null; min_sealed: string | null; max_sealed: string | null };

/** The words for a save the database refused because the allowed range changed under it (error ZF481). */
export const RANGE_CHANGED_WORDS = "The allowed range changed while the targets were being saved. Try again.";

/** Refuses a Target Range (from, to) outside the range. */
export function assertTargetRangeInside(range: AllowedRange, from: number | null | undefined, to: number | null | undefined): void {
  if (hasRange(range) && (expectedOutside(range, from) || expectedOutside(range, to))) throw new Refused(`The target must lie inside the allowed range (${rangeWords(range)}).`);
}

/** Refuses a range that a Target Range or a value of the Target Series already lies outside: widen the range or change the
 * target first. Targets that do not open are left out of the check, as they cannot be compared. */
export async function assertRangeFitsTargets(ws: string, metric: { id: unknown; target_min?: unknown; target_max?: unknown }, range: AllowedRange): Promise<void> {
  if (!hasRange(range)) return;
  const own = [metric.target_min, metric.target_max].map((v) => (v === null || v === undefined ? null : Number(v)));
  if (own.some((v) => v !== null && expectedOutside(range, v))) throw new Refused("The Target Range lies outside that allowed range. Change the target first.");
  const { data, error } = await db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ws).eq("metric_id", metric.id as number).eq("kind", "target");
  if (error) throw new Error("The change could not be checked. Try again in a moment.");
  const opened = await openRows("series_values", ws, (data ?? []) as Record<string, unknown>[], "complete");
  if (opened.some((r) => typeof r.value === "number" && expectedOutside(range, r.value))) throw new Refused("Some targets by period lie outside that allowed range. Change them first.");
}
