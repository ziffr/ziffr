// What people and programs see and set of a Metric's Allowed range (GLOSSARY: Allowed range, Approval, Held value; spec 0107, #2583):
// the switch that turns the range on for people, the status and numbers an API answer carries, the "n outside" count. Pure. Who may SEE the range equals who may see the Metric's
// values (and never a Guest: the range is for the people who send values, spec 0107 "Who reads the range outside the Workspace");
// who may SET it is decided in `updateMetricDetails` (the Metric Owner only), not here.
import { Refused } from "./actor";
import { hasRange, judgeAgainstRange, rangeOf, type AllowedRange } from "./allowed-range";
import type { Metric } from "./types";

/** THE SWITCH (spec 0107, ticket 7). While it is false the web form, the API, MCP and SDK neither show nor accept the range:
 * a write of either end is refused with `NOT_AVAILABLE_YET` and reads leave it out, so nobody can set a range that guards nothing.
 * It is its own commit so `git revert` of that commit turns the range off for people again. The core's own functions
 * (`setAllowedRange`, the hold in `record-value.ts`) do not read it. */
export const ALLOWED_RANGE_ON_FOR_PEOPLE = false;

/** What a write of the range says while the switch is off. */
export const NOT_AVAILABLE_YET = "An allowed range is not available yet.";

/** Refuses a write of the range from a person or a program while the switch is off. */
export function assertRangeOnForPeople(): void {
  if (!ALLOWED_RANGE_ON_FOR_PEOPLE) throw new Refused(NOT_AVAILABLE_YET);
}

/** The range as a program reads it: the status always, the numbers only for a caller who may read the Metric's values. */
export type ApiAllowedRange = { status: "none" | "set"; min?: number | null; max?: number | null };

/** The `allowed_range` field of an API answer: nothing while the switch is off or for a Metric nobody sends values; the status
 * only (never the numbers) where `mayRead` is false. `mayRead` is true only for a caller with the scope to read values
 * (metrics:read) and a role that is not Guest. */
export function apiAllowedRange(m: Pick<Metric, "allowed_min" | "allowed_max"> & { formula?: unknown; total?: unknown }, mayRead: boolean): { allowed_range?: ApiAllowedRange } {
  if (!ALLOWED_RANGE_ON_FOR_PEOPLE || m.formula || m.total) return {};
  const r = rangeOf(m);
  if (!hasRange(r)) return { allowed_range: { status: "none" } };
  return { allowed_range: mayRead ? { status: "set", min: r.min, max: r.max } : { status: "set" } };
}

/** How many recorded values lie outside the range now (the "n outside" line). Nothing is changed or hidden by it (decision 3). */
export function countOutside(range: AllowedRange, values: readonly { value: number }[]): number {
  if (!hasRange(range)) return 0;
  return values.reduce((n, v) => (judgeAgainstRange(range, v.value).verdict === "inside" ? n : n + 1), 0);
}
