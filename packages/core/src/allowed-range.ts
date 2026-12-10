// The Allowed range of a Metric (GLOSSARY: Allowed range; spec 0107): the lowest and the highest value it can hold.
// Pure, with no imports of the database, so the one comparison lives in one place and browser code may use it too.
// Nothing calls the comparison to hold a value yet: that comes with a later ticket, behind a switch.

/** The two ends of an Allowed range; null is no end on that side. */
export type AllowedRange = { min: number | null; max: number | null };

/** Where a number lies against an Allowed range. */
export type RangeVerdict = "inside" | "below" | "above";

/** The plain words a value outside the range waits for Approval with (spec 0107, decision 1). */
export const OUTSIDE_RANGE_REASON = "outside the allowed range";

/** The biggest number an end may be, as for a Target (a number the database and every screen can hold). */
export const ALLOWED_RANGE_LIMIT = 1e15;

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** The range a Metric row holds: an end that is missing or not a finite number is no end. */
export function rangeOf(m: { allowed_min?: unknown; allowed_max?: unknown } | null | undefined): AllowedRange {
  return { min: num(m?.allowed_min), max: num(m?.allowed_max) };
}

/** Whether a range has an end. */
export const hasRange = (r: AllowedRange): boolean => r.min !== null || r.max !== null;

/** The only place that compares a number with an Allowed range: `inside`, `below` or `above`, with the plain reason
 * when it is not inside. A number that is not finite is never inside. */
export function judgeAgainstRange(range: AllowedRange, value: number): { verdict: RangeVerdict; reason: string | null } {
  if (!Number.isFinite(value)) return { verdict: "above", reason: OUTSIDE_RANGE_REASON };
  if (range.min !== null && value < range.min) return { verdict: "below", reason: OUTSIDE_RANGE_REASON };
  if (range.max !== null && value > range.max) return { verdict: "above", reason: OUTSIDE_RANGE_REASON };
  return { verdict: "inside", reason: null };
}

/** The range as people read it: "0 to 100", "at least 0", "at most 100", or "" with none. */
export function rangeWords(range: AllowedRange, say: (n: number) => string = String): string {
  if (range.min !== null && range.max !== null) return `${say(range.min)} to ${say(range.max)}`;
  if (range.min !== null) return `at least ${say(range.min)}`;
  if (range.max !== null) return `at most ${say(range.max)}`;
  return "";
}

/** What was sent for the two ends, checked: each a finite number of reasonable size or none (null, empty), the lowest not
 * above the highest. A refusal comes back as words, never as a thrown error, so each caller says it its own way. */
export function cleanAllowedRange(min: unknown, max: unknown): { range: AllowedRange; problem?: undefined } | { range?: undefined; problem: string } {
  const ends: (number | null)[] = [];
  for (const v of [min, max]) {
    if (v === null || v === undefined || v === "") { ends.push(null); continue; }
    if (typeof v !== "number" && typeof v !== "string") return { problem: "An allowed range end must be a number." };
    const n = Number(v);
    if (!Number.isFinite(n) || (typeof v === "string" && v.trim() === "")) return { problem: "An allowed range end must be a number." };
    if (Math.abs(n) > ALLOWED_RANGE_LIMIT) return { problem: `An allowed range end must be between -${ALLOWED_RANGE_LIMIT} and ${ALLOWED_RANGE_LIMIT}.` };
    ends.push(n);
  }
  const [lo, hi] = ends;
  if (lo !== null && hi !== null && lo > hi) return { problem: "The lowest allowed is above the highest allowed." };
  return { range: { min: lo, max: hi } };
}

/** Whether an expected value (a Target Range end or a Target Series value) lies outside the range: an expected value
 * cannot (spec 0107, decision 5). A missing number is never outside. */
export function expectedOutside(range: AllowedRange, value: number | null | undefined): boolean {
  return value !== null && value !== undefined && judgeAgainstRange(range, Number(value)).verdict !== "inside";
}

/** A number held to an Allowed range: below the lowest it is the lowest, above the highest it is the highest, else itself
 * (spec 0107: a forecast's expected value and range are cut here). With no range, or a number that is not finite, nothing is cut. */
export function cutAtRange(range: AllowedRange, value: number): number {
  if (!Number.isFinite(value)) return value;
  if (range.min !== null && value < range.min) return range.min;
  if (range.max !== null && value > range.max) return range.max;
  return value;
}
