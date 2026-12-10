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
export async function assertTargetSeriesInside(ws: string, metricId: number, kind: string, values: readonly number[]): Promise<void> {
  if (kind !== "target" || !values.length) return;
  const range = await readAllowedRange(ws, metricId);
  if (hasRange(range) && values.some((v) => expectedOutside(range, v))) throw new Refused(`A target must lie inside the allowed range (${rangeWords(range)}).`);
}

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
  const opened = await openRows("series_values", ws, (data ?? []) as Record<string, unknown>[]);
  if (opened.some((r) => typeof r.value === "number" && expectedOutside(range, r.value))) throw new Refused("Some targets by period lie outside that allowed range. Change them first.");
}
