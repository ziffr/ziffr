// A Rating's Target (GLOSSARY: Target Range, Rating, Step, Scale, Polarity; spec 0122, Targets for Ratings): one Step to reach, stored as the Step's number in the
// Target Range's one bound that fits the Polarity (target_min where higher is better: "at least"; target_max where lower is better: "at most"). Pure rules, so
// the Metric page, the Goal tile, a View Link and a Snapshot judge and word it the same; no database, so browsers import it. A Rating has no Target Series.
import type { GoalTone } from "./goal-tile";

/** The words for a period that reached the Target. */
export const TARGET_MET_WORDS = "Target met";
/** The words for a period that did not reach it. */
export const TARGET_BELOW_WORDS = "Below target";

/** How a Rating's latest Step stands against its Target: reached or not (a period with nothing to judge has none). */
export type RatingTargetVerdict = "met" | "below";

/** The words of a verdict, said in words as well as in colour. */
export const RATING_TARGET_VERDICT_WORDS: Record<RatingTargetVerdict, string> = { met: TARGET_MET_WORDS, below: TARGET_BELOW_WORDS };

/** The tone of a verdict, as any Target is judged: green for reached, red for below. */
export const RATING_TARGET_VERDICT_TONE: Record<RatingTargetVerdict, GoalTone> = { met: "good", below: "bad" };

type Carrier = { polarity?: unknown; target_min?: unknown; target_max?: unknown };

const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The Step number a Rating must reach: its lower bound where higher is better, its upper bound where lower is better; null without a Target, and for the
 * "closer to target" Polarity, which offers none for a Rating. */
export function ratingTargetStep(metric: Carrier): number | null {
  if (metric.polarity === "higher") return finite(metric.target_min);
  if (metric.polarity === "lower") return finite(metric.target_max);
  return null;
}

/** Whether the latest value reached the Target: higher is better means that Step or a higher one, lower is better that Step or a lower one. Null where there is
 * nothing to judge: no Target, no value, Not applicable (-1, which is never missed) or a number that is no numbered Step of the Scale. */
export function judgeRatingTarget(metric: Carrier & { scale?: unknown }, value: number | null | undefined): RatingTargetVerdict | null {
  const step = ratingTargetStep(metric);
  const at = finite(value);
  if (step === null || at === null || at < 0) return null;
  const numbered = Array.isArray(metric.scale) ? metric.scale.some((s) => finite(s?.value) === at) : false;
  if (!numbered) return null;
  return (metric.polarity === "higher" ? at >= step : at <= step) ? "met" : "below";
}

/** The label of a numbered Step of a stored Scale, or null. */
function labelOf(scale: unknown, step: number): string | null {
  const hit = Array.isArray(scale) ? scale.find((s) => finite(s?.value) === step) : undefined;
  return typeof hit?.label === "string" ? hit.label : null;
}

/** The Target in words, "On track or better" (higher is better) or "On track or lower" (lower is better); null without a Target or where its Step is not on the Scale. */
export function ratingTargetWords(metric: Carrier & { scale?: unknown }): string | null {
  const step = ratingTargetStep(metric);
  const label = step === null ? null : labelOf(metric.scale, step);
  return label === null ? null : `${label} ${metric.polarity === "lower" ? "or lower" : "or better"}`;
}

/** The sentence a screen leads the Target with: "Target: On track or better". */
export function ratingTargetSentence(metric: Carrier & { scale?: unknown }): string | null {
  const words = ratingTargetWords(metric);
  return words === null ? null : `Target: ${words}`;
}

/** The Target Range columns a chosen Step is stored in for a Polarity: the Step number in the one bound that fits it, the other cleared; both cleared for none. */
export function ratingTargetColumns(polarity: string, step: number | null): { targetMin: number | null; targetMax: number | null } {
  return polarity === "lower" ? { targetMin: null, targetMax: step } : { targetMin: step, targetMax: null };
}
