"use server";
// Ratings (spec 0122, GLOSSARY: Rating, Scale, Step): thin calls into ee/goals. The core reads the Scale in full, checks the plan
// (`goals_ratings`) and who may create or copy; what a browser sends is only a name, a preset id or a list of labelled Steps.
import { createWithPeople } from "@ziffr/core/waiting-submitters";
import { newPeopleFrom } from "../new-people";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attemptAsVisitor } from "@/lib/demo-write";
import { createRating, copyRatingWithScale } from "@ziffr/ee-goals";
import { Refused } from "@ziffr/core/actor";
import { parseNewMetricSettings } from "@ziffr/core/new-metric-settings";
import { getNumberStyle } from "@/lib/data";
import { isScalePreset } from "@ziffr/core/rating-scale";

export type RatingFormInput = { name: string; description: string; period: string; polarity: string; submitters?: string[]; askMe?: boolean; askEvery?: boolean; newPeople?: string; scalePreset: string; steps: { label: string; value: number | null }[]; settings?: string };

/** One choice of Scale from a browser: a preset id or "custom" with a short list of Steps; the core validates the rest. */
function scaleChoice(preset: unknown, steps: unknown): { scalePreset?: string; scale?: unknown } {
  if (preset === "custom") {
    if (!Array.isArray(steps) || steps.length > 12) throw new Refused("A Scale has 2 to 12 Steps.");
    return { scalePreset: "custom", scale: steps.map((s) => ({ label: String(s?.label ?? ""), value: s?.value === null ? null : Number(s?.value) })) };
  }
  if (!isScalePreset(preset)) throw new Refused("Pick a Scale for the Rating.");
  return { scalePreset: preset };
}

/** Makes a Rating from the "New rating" form; the Scale cannot be changed afterwards. */
export async function createRatingAction(input: RatingFormInput) {
  return attemptAsVisitor("metrics/new/rating/actions:createRatingAction", async () => {
    const actor = await currentActor();
    // What the browser sends is a list of ids; the core checks they are members or Contacts of this Workspace (assertSubmittersIn). No ticked box
    // means nobody, as for a Number; the form ticks the creator to start with.
    const submitters = Array.isArray(input.submitters) ? input.submitters.slice(0, 500).map(String) : [];
    const numberStyle = await getNumberStyle();
    const made = await createWithPeople(actor, submitters, newPeopleFrom(input.newPeople), (ids, hold) => createRating(actor, {
      submitters: ids, askMe: input.askMe !== false, askEvery: typeof input.askEvery === "boolean" ? input.askEvery : undefined, name: String(input.name ?? ""), description: String(input.description ?? ""), period: String(input.period ?? "month"), polarity: String(input.polarity ?? "higher"),
      ...scaleChoice(input.scalePreset, input.steps), settings: hold(parseNewMetricSettings(input.settings)), numberStyle,
    } as never));
    revalidatePath("/", "layout");
    return made;
  });
}

/** "Create a copy with a different Scale": a new Rating with the same description, and a Scale chosen again. */
export async function copyRatingWithScaleAction(metricId: number, input: { name: string; scalePreset: string; steps: { label: string; value: number | null }[] }) {
  return attemptAsVisitor("metrics/new/rating/actions:copyRatingWithScaleAction", async () => {
    const made = await copyRatingWithScale(await currentActor(), Number(metricId), { name: String(input.name ?? ""), ...scaleChoice(input.scalePreset, input.steps) });
    revalidatePath("/", "layout");
    return made;
  });
}
