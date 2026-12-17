// The one way to read a Rating's values for any calculation (GLOSSARY: Rating, Scale, Step; spec 0122, "Decision: Not applicable is -1").
// A Rating's value is the number of one of its Steps, and "Not applicable" is the reserved number -1: a recorded answer (the period
// counts as answered, no reminder follows) that is no rating. Averages, trends, roll-ups, charts, Heads-ups, forecasts and exports to
// calculations read a Rating's values only through this file, so -1 can never be averaged in as if it were a Step. A chart leaves a
// gap. Where a person READS a value (history, a label) the value is shown as what it is: "Not applicable". Pure, no database.
import { scaleOf, nearestStep, NOT_APPLICABLE_VALUE, type Scale, type Step } from "./rating-scale";

/** The reserved value of "Not applicable" in `observations.value`: below every Step, for a Scale's own Steps are never negative. */
export const NOT_APPLICABLE = NOT_APPLICABLE_VALUE;

/** Whether a stored value of a Rating is "Not applicable". */
export const isNotApplicable = (value: number | null | undefined): boolean => value === NOT_APPLICABLE;

/** The Step "Not applicable" of a Scale (the one with no number), or null when the Scale has none: -1 is then no value of it. */
export const notApplicableStep = (scale: Scale): Step | null => scale.find((s) => s.value === null) ?? null;

/** Whether a Metric of this kind and Scale is a Rating (what the reader applies to). */
export const isRating = (metric: { kind?: unknown }): boolean => metric.kind === "rating";

/** The values of a Rating that count in a calculation: Not applicable left out. THE reader: every average, trend, roll-up, chart,
 * Heads-up and calculation export of a Rating goes through here (the guard test lists each place). Items keep their order. */
export function ratedValues<T extends { value: number }>(items: readonly T[]): T[] {
  return items.filter((i) => !isNotApplicable(i.value));
}

/** The values of a Metric of any kind that count in a calculation: for a Rating, Not applicable left out; for any other Metric, all of them
 * (a Number Metric may hold -1 as a number). The form every caller that does not know the kind yet uses. */
export function countedValues<T extends { value: number }>(metric: { kind?: unknown }, items: readonly T[]): T[] {
  return isRating(metric) ? ratedValues(items) : [...items];
}

/** The average of a Rating's Steps, Not applicable left out, and the Step nearest to it (the lower on a tie), or null when nothing counts.
 * Shown as an average, never as a Step (spec 0122, Roll-up). */
export function ratingAverage(stored: unknown, values: readonly number[]): { average: number; nearest: Step | null; counted: number } | null {
  const counted = ratedValues(values.map((value) => ({ value })));
  if (!counted.length) return null;
  const average = counted.reduce((a, c) => a + c.value, 0) / counted.length;
  const scale = scaleOf(stored);
  return { average, nearest: scale ? nearestStep(scale, average) : null, counted: counted.length };
}
