// Goal check-in (GLOSSARY: Check-in, Rating, Step, Value Note; spec 0122, slice 2). A Rating's Prompt asks "How is this going, and what changed?":
// the person picks one Step of the Scale and may add a Value Note, and both are recorded together as one value. The paid operations: reading the
// question with the Scale's Steps, and recording the answer. Both check who asks BEFORE any word of the Scale is revealed. Ziffr Business License, see ../../LICENSE.
import type { Actor } from "@ziffr/core/actor";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { featureAccess, assertFeature } from "@ziffr/core/feature-access";
import { recordingOffer, recordOwnValue } from "@ziffr/core/record-own-value";
import { ratingRowOf, ratingValueRefusal } from "@ziffr/core/rating-values";
import { NOT_APPLICABLE_VALUE, notApplicableLabel, numberedSteps, scaleOf } from "@ziffr/core/rating-scale";
import type { SubmissionEffects } from "@ziffr/core/submissions";

/** The words a Rating's Prompt asks with; a Goal check-in is always this question, never the Metric's own wording. */
export const CHECK_IN_QUESTION = "How is this going, and what changed?";

/** What the check-in screen needs: the Metric's name, the question, the Steps in the Scale's order (Not applicable, when the Scale has it, last with the reserved number -1) and whether a note is offered. */
export type CheckIn = { metricId: number; name: string; question: string; steps: { label: string; value: number }[]; askNote: boolean };

/** The check-in for one Rating, or null when the actor does not submit it, it is no Rating, or the plan has lapsed (a lapsed Rating takes no new value and is never asked).
 * Who may answer is decided first: only a person who submits the Metric reads its Scale. */
export async function ratingCheckIn(actor: Actor, metricId: number): Promise<CheckIn | null> {
  const offer = await recordingOffer(actor, Number(metricId));
  if (!offer) return null;
  const rating = await ratingRowOf(actor.workspaceId, offer.metricId);
  const scale = rating ? scaleOf(rating.scale) : null;
  if (!rating || !scale) return null;
  if ((await featureAccess(actor, "goals_ratings")).value === false) return null;
  const na = notApplicableLabel(scale);
  const steps = numberedSteps(scale).map((s) => ({ label: s.label, value: s.value }));
  if (na !== null) steps.push({ label: na, value: NOT_APPLICABLE_VALUE });
  return { metricId: offer.metricId, name: offer.name, question: CHECK_IN_QUESTION, steps, askNote: offer.notes !== false };
}

/** Records a check-in: one Step (a number of the Scale, or -1 for Not applicable where the Scale has it) and an optional Value Note, together, through the same
 * intake as any value (Lock, Approval and rule apply). Refused to whoever does not submit the Metric (before the Scale is read), to a Metric that is no Rating,
 * on a plan without `goals_ratings`, and for a number that is no Step. */
export async function recordCheckIn(actor: Actor, metricId: number, input: { step: number; note?: string; period?: string }, effects?: SubmissionEffects) {
  if (!(await recordingOffer(actor, Number(metricId)))) throw new Forbidden("You do not submit this Metric, so you cannot check in on it.");
  await assertFeature(actor, "goals_ratings");
  const rating = await ratingRowOf(actor.workspaceId, Number(metricId));
  if (!rating) throw new Refused("A check-in is for a Rating.");
  const step = Number(input.step);
  if (!Number.isInteger(step)) throw new Refused("Choose one of the Steps.");
  const refusal = await ratingValueRefusal(rating, actor.workspaceId, step, false);
  if (refusal) throw new Refused(refusal.detail);
  return recordOwnValue(actor, Number(metricId), { value: String(step), period: input.period, note: input.note }, effects);
}
