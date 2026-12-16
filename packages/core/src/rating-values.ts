// What a Rating Metric takes as a value (GLOSSARY: Rating, Scale, Step; spec 0122): a number that is one of its Scale's Steps,
// nothing else, by every way in. Checked on the server on the value as it arrives, because a sealed value cannot be checked by the
// database. After a lapse of the paid plan nothing new is recorded for a Rating, while what exists stays readable (spec 0122, Paid).
import type { Actor } from "./actor";
import { featureAccess } from "./feature-access";
import { scaleOf, stepOfNumber, stepsInWords } from "./rating-scale";
import type { Metric } from "./types";

/** The outcome name of a value that is no Step of the Scale (and, for a lapsed plan, of a Rating that takes no new value). */
export const NOT_A_STEP = "rejected_not_a_step";

/** Why a Rating takes no new value from a paid plan that has lapsed. Says nothing about the plan. */
export const RATING_LAPSED_WORDS = "Ratings and Goals are part of a paid plan. This Rating and its history stay as they are, and it takes new values again with a paid plan.";

/** Why a value cannot be recorded for a Rating, or null when it may (and for every Metric that is not a Rating). `breakdown` is whether
 * the value came with rows: a Rating has none, for rows of Steps add up to nothing. Only the Scale's own words go back, which the sender
 * of a value to this Metric may read when the caller allows it (`say`); otherwise the refusal holds only the rule. */
export async function ratingValueRefusal(metric: Pick<Metric, "kind" | "scale" | "name">, workspaceId: string, value: number, breakdown: boolean, say = true): Promise<{ outcome: string; detail: string } | null> {
  if (metric.kind !== "rating") return null;
  const scale = scaleOf(metric.scale);
  if (!scale) return { outcome: NOT_A_STEP, detail: "This Rating's Scale could not be read, so nothing is recorded for it." };
  if (breakdown) return { outcome: NOT_A_STEP, detail: "A Rating takes a Step, with no breakdown." };
  if (!stepOfNumber(scale, value)) return { outcome: NOT_A_STEP, detail: say ? `${metric.name} is a Rating: a value is one of its Steps: ${stepsInWords(scale)}.` : "This Metric is a Rating: a value is one of the Steps of its Scale." };
  if ((await featureAccess({ workspaceId } as Actor, "goals_ratings")).value === false) return { outcome: NOT_A_STEP, detail: RATING_LAPSED_WORDS };
  return null;
}
