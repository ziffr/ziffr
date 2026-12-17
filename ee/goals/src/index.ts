// Ratings and Goals (GLOSSARY: Rating, Scale, Step, Goal; spec 0122, slice 1). The paid operations: making a Rating Metric with its
// Scale, and copying one with a different Scale (the Scale itself is fixed once the Metric exists). Each calls `assertFeature(actor,
// "goals_ratings")` first. Everything that only reads a Rating (lists, charts, history, export) and the rules a Scale must meet live in the
// open core (rating-scale.ts, rating-values.ts), so an existing Rating stays readable after a lapse. Ziffr Business License, see ../../LICENSE.
import type { Actor } from "@ziffr/core/actor";
import { Refused } from "@ziffr/core/actor";
import { assertFeature } from "@ziffr/core/feature-access";
import { createMetric, metricDraftFrom, metricEffects, type MetricEffects, type MetricInput } from "@ziffr/core/metrics";

/** What a Rating is made from: a Metric's description, and its Scale by preset or as a list of Steps. Unit, format, decimals and aggregation are not offered. */
export type RatingInput = Omit<MetricInput, "kind" | "unit" | "unitPosition" | "format" | "decimals" | "aggregation" | "fromCatalogId" | "duplicateOf">;

/** Makes a Rating Metric owned by the actor. Refused (FeatureUnavailable) on a plan without `goals_ratings`; the Scale is read in full by the core. */
export async function createRating(actor: Actor, input: RatingInput, effects: MetricEffects = metricEffects, origin: { accessKeyId?: number } = {}) {
  await assertFeature(actor, "goals_ratings");
  return createMetric(actor, { ...input, kind: "rating" }, effects, origin);
}

/** "Create a copy with a different Scale": a new Rating with the original's description, Workflow, Submitters, Polarity and period and a Scale chosen
 * again. The original keeps its Scale and its history, and is left as it is (archive it separately); no value, Share or target is copied, for a
 * Step number of one Scale means nothing in another. Only someone who sees the original may copy it. */
export async function copyRatingWithScale(actor: Actor, metricId: number, scale: { scalePreset?: string; scale?: unknown; name?: string }, effects: MetricEffects = metricEffects, origin: { accessKeyId?: number } = {}) {
  await assertFeature(actor, "goals_ratings");
  const draft = await metricDraftFrom(actor, metricId);
  if (draft.kind !== "rating") throw new Refused("Only a Rating is copied with a different Scale.");
  return createMetric(actor, {
    name: scale.name === undefined ? draft.name : String(scale.name), description: draft.description, calculationNote: draft.calculation_note, period: draft.period, submissionRule: draft.submission_rule,
    polarity: draft.polarity, askNote: draft.ask_note, sources: draft.sources, workflowId: draft.workflow?.id ?? null, submitters: draft.submitters, duplicateOf: draft.duplicateOf,
    kind: "rating", scalePreset: scale.scalePreset, scale: scale.scale,
  }, effects, origin);
}

export { CHECK_IN_QUESTION, ratingCheckIn, recordCheckIn, type CheckIn } from "./check-in";
