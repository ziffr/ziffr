// What a Rating Metric takes as a value (GLOSSARY: Rating, Scale, Step; spec 0122): a number that is one of its Scale's Steps,
// nothing else, by every way in. Checked on the server on the value as it arrives, because a sealed value cannot be checked by the
// database. After a lapse of the paid plan nothing new is recorded for a Rating, while what exists stays readable (spec 0122, Paid).
import { Refused, type Actor } from "./actor";
import { db } from "./db";
import { scaleOf, stepsInWords, takesValue } from "./rating-scale";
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
  // The plan comes first: a lapsed Workspace is told nothing of the Scale, not even by a wrong value.
  // Imported where it is used: a static import here ties the submission path to the plan code (and everything it reads), which changes the load order of modules that tests replace.
  const { featureAccess } = await import("./feature-access");
  if ((await featureAccess({ workspaceId } as Actor, "goals_ratings")).value === false) return { outcome: NOT_A_STEP, detail: RATING_LAPSED_WORDS };
  if (!takesValue(scale, value)) return { outcome: NOT_A_STEP, detail: say ? `${metric.name} is a Rating: a value is one of its Steps: ${stepsInWords(scale)}.` : "This Metric is a Rating: a value is one of the Steps of its Scale." };
  return null;
}

/** A Metric's kind and Scale as stored, read by id inside the Workspace (never from a Metric the caller holds, which may be partial or old): null for a Number Metric. */
export async function ratingRowOf(workspaceId: string, metricId: number): Promise<Pick<Metric, "kind" | "scale" | "name"> | null> {
  const { data, error } = await db().from("metrics").select("kind, scale, name").eq("id", metricId).eq("workspace_id", workspaceId).maybeSingle();
  // Fails closed: a Metric that cannot be read takes no value that might belong to a Rating.
  if (error) throw new Error("The Metric could not be read.");
  return data?.kind === "rating" ? (data as Pick<Metric, "kind" | "scale" | "name">) : null;
}

/** The one guard for a number that reaches a Metric by a Correction (replace, add beside, a proposal, a Self-check, a decision): for a Rating it must be a
 * Step of the Scale, with the plan in force; for a Number Metric nothing happens. Throws Refused with words, before anything is written. */
export async function assertStepFor(workspaceId: string, metricId: number, value: number): Promise<void> {
  const rating = await ratingRowOf(workspaceId, metricId);
  if (!rating) return;
  const refusal = await ratingValueRefusal(rating, workspaceId, value, false);
  if (refusal) throw new Refused(refusal.detail);
}
