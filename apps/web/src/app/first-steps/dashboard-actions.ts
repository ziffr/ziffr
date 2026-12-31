"use server";
// The number and the first Dashboard of First Steps (spec 0151; GLOSSARY: First Steps, Submission, Dashboard). Both
// actions only call the core, which checks who may.
import { revalidatePath } from "next/cache";
import { addEarlierValues, createFirstDashboard } from "@ziffr/core/first-dashboard";
import { recordOwnValue } from "@ziffr/core/record-own-value";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

async function actorIn(workspaceId: string) {
  const actor = await currentActor();
  if (actor.workspaceId !== workspaceId) throw new Error("You switched Workspaces in another tab. Reload this page.");
  return actor;
}

/** Sends the person's own number for a Metric they are asked for; the answer is the intake's own words. */
export async function sendFirstNumber(workspaceId: string, metricId: number, value: string) {
  return attempt(async () => {
    if (!Number.isSafeInteger(metricId) || metricId <= 0) throw new Error("That is not a Metric.");
    const r = await recordOwnValue(await actorIn(workspaceId), metricId, { value: String(value ?? "").slice(0, 40) });
    return { ok: r.ok, detail: r.detail };
  });
}

/** Adds past values for a Metric the person submits; the core checks who, which periods and what was typed. */
export async function addEarlier(workspaceId: string, metricId: number, entries: unknown) {
  return attempt(async () => {
    const r = await addEarlierValues(await actorIn(workspaceId), metricId, entries);
    revalidatePath("/", "layout");
    return r;
  });
}

/** Makes the first Dashboard, with the numbers drawn as picked. */
export async function makeFirstDashboard(workspaceId: string, look: string) {
  return attempt(async () => {
    const id = await createFirstDashboard(await actorIn(workspaceId), look);
    revalidatePath("/", "layout");
    return { id };
  });
}
