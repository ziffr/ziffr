"use server";
// The one change the Schedule makes (GLOSSARY: Schedule, Workflow): putting a Metric on a rhythm. A thin call into the
// core, which decides who may. No revalidatePath, so the card stays and its row can say what happened.
import { putOnRhythm } from "@ziffr/core/schedule-rhythm";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Asks for this Metric every period from now on. */
export async function askOnRhythm(metricId: number) {
  return attempt(async () => {
    const { day, hour, way, problem, workflowId } = await putOnRhythm(await currentActor(), metricId);
    return { day, hour, way, problem, workflowId };
  });
}
