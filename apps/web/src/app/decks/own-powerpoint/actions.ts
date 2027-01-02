"use server";
// The screens of a person's own PowerPoint files (spec 0118, ticket 7; GLOSSARY: Fill Spot, Period Rule): thin calls into
// ee/own-powerpoint, which decides who may and checks every choice against the file and the Metrics the person sees.
// Refused in the demo, and while the screens are switched off, except deleting a file one still has. Nothing comes back but whether it worked.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { Refused } from "@ziffr/core/actor";
import { deleteOwnPowerpoint, previewFigures, saveFillSpots } from "@ziffr/ee-own-powerpoint";
import { attempt } from "@/lib/action-result";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";

const OFF = "This is not there.";

async function acting() {
  const actor = await currentActor();
  refuseInDemo(actor);
  if (!ownPowerpointOn()) throw new Refused(OFF);
  return actor;
}

/** Deletes one of the person's own files, also while the screens are switched off. */
export async function removeFile(id: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await deleteOwnPowerpoint(actor, id);
    revalidatePath("/decks/own-powerpoint");
  });
}

/** Keeps which figure goes where. The choices come from a browser: the core checks every one. */
export async function keepSpots(id: string, spots: unknown, version: string) {
  return attempt(async () => {
    await saveFillSpots(await acting(), id, spots, version);
    return { kept: true };
  });
}

/** The figures the person sees of the Metrics they chose, to show how each will be written. */
export async function figuresOf(metricIds: unknown) {
  return attempt(async () => previewFigures(await acting(), metricIds));
}
