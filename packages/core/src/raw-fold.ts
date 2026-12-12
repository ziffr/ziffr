// The summary of a period's folded Raw Records (GLOSSARY: Raw Record, Period Figure, In-period Aggregation; spec 0110, ticket 4).
// Pure: the core opens the sealed parts and hands them in. A fold keeps what every In-period Aggregation needs of the values it
// replaces: the first and last, the smallest and largest, the count, the sum as Sum adds it (rounded after every step, adding-up.ts) and
// the exact sum for Average (as two doubles, the nearer one and what is left of it, so the exact total survives the sealed column).
// Nothing here knows a sealed value, a database or who is asking.
import { addUp } from "./adding-up";
import { fractionOf, minus, nearest, plus, type Fraction } from "./exact";
import { figureOfWithSummary, type InPeriodAggregation } from "./period-aggregation";

/** The parts a summary is stored in, one live Raw Record each (`raw_records.summary_part`). */
export const SUMMARY_PARTS = ["first", "last", "min", "max", "count", "sum", "exact_hi", "exact_lo"] as const;

/** One part of a summary. */
export type SummaryPart = (typeof SUMMARY_PARTS)[number];

/** What a fold keeps of the values it replaced. `hi` and `lo` are the exact sum: hi is the double nearest to it, lo the double nearest to what hi leaves out. */
export type Summary = { first: number; last: number; min: number; max: number; count: number; sum: number; hi: number; lo: number };

/** The default number of newest values a period keeps unfolded. */
export const DEFAULT_KEEP_NEWEST = 300;
/** The default days after a period ends that it is rolled up. */
export const DEFAULT_ROLL_UP_DAYS = 35;

const ZERO: Fraction = { num: BigInt(0), den: BigInt(1) };

/** The summary the stored parts make, null for none, undefined when the parts are not a whole summary (a part missing or twice, or not a number): the caller then does not trust it. */
export function summaryOf(parts: readonly { part: string | null; value: unknown }[]): Summary | null | undefined {
  if (!parts.length) return null;
  const by = new Map<string, number>();
  for (const p of parts) {
    if (typeof p.part !== "string" || typeof p.value !== "number" || !Number.isFinite(p.value) || by.has(p.part)) return undefined;
    by.set(p.part, p.value);
  }
  if (by.size !== SUMMARY_PARTS.length || !SUMMARY_PARTS.every((k) => by.has(k))) return undefined;
  const count = by.get("count")!;
  if (!Number.isInteger(count) || count < 1) return undefined;
  return { first: by.get("first")!, last: by.get("last")!, min: by.get("min")!, max: by.get("max")!, count, sum: by.get("sum")!, hi: by.get("exact_hi")!, lo: by.get("exact_lo")! };
}

/** The summary of an older summary and the values (oldest first, at least one) folded into it. */
export function foldInto(summary: Summary | null, values: readonly number[]): Summary {
  if (!values.length) throw new Error("A fold needs at least one value.");
  // With no older summary the first value starts the sum, so it is not added to itself.
  const sum = summary ? values.reduce(addUp, summary.sum) : values.slice(1).reduce(addUp, values[0]);
  const exact = values.reduce((a, v) => plus(a, fractionOf(v)), summary ? plus(fractionOf(summary.hi), fractionOf(summary.lo)) : ZERO);
  const hi = nearest(exact);
  return {
    first: summary ? summary.first : values[0],
    last: values[values.length - 1],
    min: values.reduce((a, b) => (b < a ? b : a), summary ? summary.min : values[0]),
    max: values.reduce((a, b) => (b > a ? b : a), summary ? summary.max : values[0]),
    count: (summary ? summary.count : 0) + values.length,
    sum,
    hi,
    lo: nearest(minus(exact, fractionOf(hi))),
  };
}

/** The value of each part of a summary, in the order of {@link SUMMARY_PARTS}. */
export function partsOf(s: Summary): { part: SummaryPart; value: number }[] {
  const by: Record<SummaryPart, number> = { first: s.first, last: s.last, min: s.min, max: s.max, count: s.count, sum: s.sum, exact_hi: s.hi, exact_lo: s.lo };
  return SUMMARY_PARTS.map((part) => ({ part, value: by[part] }));
}

/** True when folding `folded` (oldest first) into `older` changes nothing: for an Average the summary's exact total is held whole by its two doubles, and with the `kept` values after it the figure is the one the unfolded values make, to the last digit. Else the fold is not made and the Raw Records stay as they are. */
export function foldKeepsFigure(kind: InPeriodAggregation, older: Summary | null, folded: readonly number[], kept: readonly number[]): boolean {
  const next = foldInto(older, folded);
  const exact = folded.reduce((a, v) => plus(a, fractionOf(v)), older ? plus(fractionOf(older.hi), fractionOf(older.lo)) : ZERO);
  // Only an Average reads the exact total; the other figures are exact whatever the total's digits.
  if (kind === "average" && minus(plus(fractionOf(next.hi), fractionOf(next.lo)), exact).num !== BigInt(0)) return false;
  return figureOfWithSummary(kind, older, [...folded, ...kept]) === figureOfWithSummary(kind, next, kept);
}
