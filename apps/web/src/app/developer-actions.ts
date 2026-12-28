"use server";
// Server actions of Developer, Test (GLOSSARY: Developer tools): thin wrappers; the core checks who may.
import { checkPackFile } from "@ziffr/core/pack-check";
import { readPackDraft } from "@ziffr/core/pack-drafts";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Checks a Starter Kit file, or one of your own drafts. Nothing is written. */
export async function checkStarterKit(from: { draft?: string; text?: string }) {
  return attempt(async () => {
    const actor = await currentActor();
    const text = from.draft ? (await readPackDraft(actor, String(from.draft))).document : from.text;
    return checkPackFile(actor, text);
  });
}
