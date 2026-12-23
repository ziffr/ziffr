"use server";
// The value file of a Hierarchy (spec 0131; GLOSSARY: Hierarchy cell): thin calls into ee/hierarchies, which decides what
// the signed-in person may name and send and checks every input. The file's text is held for the request only.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { Refused } from "@ziffr/core/actor";
import { previewValueFile, recordValueFile, valueFileTemplate } from "@ziffr/ee-hierarchies";

async function actor() {
  if (await isDemo()) throw new Refused("The demo takes no value files.");
  return currentActor();
}

/** What each row would do, without recording anything. */
export async function previewValues(input: { hierarchyId: string; file: string }) {
  return attempt(async () => previewValueFile(await actor(), input));
}

/** Records the rows that can be. */
export async function recordValues(input: { hierarchyId: string; file: string; expected: Record<string, string> }) {
  return attempt(async () => {
    const r = await recordValueFile(await actor(), input);
    revalidatePath("/hierarchies", "layout");
    return r;
  });
}

/** A file to fill in, with the person's own cells. */
export async function templateFile(hierarchyId: string) {
  return attempt(async () => ({ csv: await valueFileTemplate(await actor(), hierarchyId) }));
}
