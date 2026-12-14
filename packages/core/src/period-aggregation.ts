// The Period Figure of a period, made from its live Raw Records by the Metric's In-period Aggregation (GLOSSARY: Period
// Figure, Raw Record, In-period Aggregation; spec 0110, ticket 2). Pure: the core opens the sealed values and hands them
// in, the database never aggregates. The figures are the ones today's In-period Aggregations make: Last and First take a value
// as it is, Sum adds exactly and rounds to 6 decimals after every value (adding-up.ts), so a Metric that was on "add up"
// keeps its figures to the last digit; Average is the exact sum over the exact count; Min and Max compare.
import { addUp } from "./adding-up";
import { exactTotal } from "./exact";
import type { Summary } from "./raw-fold";

/** How a period's figure is made from the values that arrived for it (the Metric's In-period Aggregation). */
export type InPeriodAggregation = "last" | "first" | "sum" | "average" | "min" | "max";

/** Every aggregation, in the order the form offers them. */
export const IN_PERIOD_AGGREGATIONS: readonly InPeriodAggregation[] = ["last", "first", "sum", "average", "min", "max"];

/** True for a value the database holds as an In-period Aggregation (what comes back from a query is untrusted text). */
export const isInPeriodAggregation = (v: unknown): v is InPeriodAggregation => IN_PERIOD_AGGREGATIONS.includes(v as InPeriodAggregation);

/** The figure of values in the order they arrived (oldest first); null for none. */
export function figureOf(kind: InPeriodAggregation, values: readonly number[]): number | null {
  if (!values.length) return null;
  switch (kind) {
    case "last": return values[values.length - 1];
    case "first": return values[0];
    case "sum": return values.slice(1).reduce(addUp, values[0]);
    case "average": return exactTotal(values, values.length);
    case "min": return values.reduce((a, b) => (b < a ? b : a));
    case "max": return values.reduce((a, b) => (b > a ? b : a));
  }
}

/** The figure of a summary of folded values (raw-fold.ts) and the values that came after it, oldest first; with no summary, the figure of the values. Sum goes on from the summary's sum step by step, so a folded period has the figure an unfolded one has, to the last digit. */
export function figureOfWithSummary(kind: InPeriodAggregation, summary: Summary | null, values: readonly number[]): number | null {
  if (!summary) return figureOf(kind, values);
  switch (kind) {
    case "last": return values.length ? values[values.length - 1] : summary.last;
    case "first": return summary.first;
    case "sum": return values.reduce(addUp, summary.sum);
    case "average": return exactTotal([summary.hi, summary.lo, ...values], summary.count + values.length);
    case "min": return values.reduce((a, b) => (b < a ? b : a), summary.min);
    case "max": return values.reduce((a, b) => (b > a ? b : a), summary.max);
  }
}

/** What the core knows of a period when a value arrives. `live` is the opened live Raw Records, oldest first, or null when one did not open. */
export type PeriodSight = { stored: number | null; live: readonly number[] | null; value: number; replacesFilledIn: boolean; /** What an earlier fold left of the period's older values, if it did (raw-fold.ts). */ summary?: Summary | null };

/** What to write: the new figure, whether the live Raw Records are superseded first, and the one figure that stands in for them when they are. */
export type FigurePlan = { after: number; supersede: boolean; baseline: number | null };

/**
 * The figure after a value arrives. When the live Raw Records make the stored figure, the new one joins them. When they
 * do not (a path that does not write Raw Records changed the figure: Undo, a Correction, an import), the stored figure
 * stands as the baseline in their place, so no figure ever changes because of the Raw Records. A Filled-in Value the
 * submitter replaces is replaced whole, whatever the aggregation.
 */
export function planFigure(kind: InPeriodAggregation, s: PeriodSight): FigurePlan {
  const summary = s.summary ?? null;
  if (s.replacesFilledIn) return { after: s.value, supersede: s.live === null || s.live.length > 0 || Boolean(summary), baseline: null };
  if (s.live !== null && figureOfWithSummary(kind, summary, s.live) === s.stored) return { after: figureOfWithSummary(kind, summary, [...s.live, s.value]) as number, supersede: false, baseline: null };
  const values = s.stored === null ? [s.value] : [s.stored, s.value];
  return { after: figureOf(kind, values) as number, supersede: s.live === null || s.live.length > 0 || Boolean(summary), baseline: s.stored };
}
