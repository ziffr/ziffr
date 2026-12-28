"use server";
// Server actions of Developer, Test (GLOSSARY: Developer tools): thin wrappers; the core checks who may.
import { revalidatePath } from "next/cache";
import { readPackDraft } from "@ziffr/core/pack-drafts";
import { removePackTestCopy, testPack } from "@ziffr/core/pack-test";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Tests a Starter Kit file, or one of your own drafts, in your Nordwind Workspace. */
export async function testStarterKit(from: { draft?: string; text?: string }) {
  return attempt(async () => {
    const actor = await currentActor();
    const text = from.draft ? (await readPackDraft(actor, String(from.draft))).document : from.text;
    const result = await testPack(actor, text);
    revalidatePath("/developer-tools/test");
    return result;
  });
}

/** Removes a test copy from your Nordwind Workspace. */
export async function removeStarterKitTestCopy(installId: number) {
  return attempt(async () => {
    await removePackTestCopy(await currentActor(), installId);
    revalidatePath("/developer-tools/test");
  });
}
