"use server";
// What's in a Pack Draft (spec 0073, ticket 3; GLOSSARY: Pack Draft): thin calls into the core, which checks the switch,
// the person, every id and every shape again on the server. The browser sends a name, ids and a draft's item key; never
// a Pack's file, and never where an item came from.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { addToPackDraft, createPackDraftFromWorkspace, previewPackDraftRetake, retakePackDraftItem, type PackDraftPick } from "@ziffr/core/pack-draft-items";
import { savePackDraftAbout, savePackDraftSetUp, type PackDraftAboutInput } from "@ziffr/core/pack-draft-steps";
import type { PackSetUpChoice } from "@ziffr/core/pack-export-set-up";

/** Makes a Pack Draft of the viewer's own from what they picked. */
export async function createDraftFromPick(name: string, pick: PackDraftPick) {
  return attempt(async () => {
    const taken = await createPackDraftFromWorkspace(await currentActor(), { name: String(name ?? ""), pick });
    revalidatePath("/settings/packs");
    return taken;
  });
}

/** Takes more things into one of the viewer's drafts. */
export async function addPickToDraft(id: string, pick: PackDraftPick) {
  return attempt(async () => {
    const taken = await addToPackDraft(await currentActor(), String(id ?? ""), pick);
    revalidatePath("/settings/packs", "layout");
    return taken;
  });
}

/** What taking one item again would change; nothing is written. */
export async function previewRetake(id: string, key: string) {
  return attempt(async () => previewPackDraftRetake(await currentActor(), String(id ?? ""), String(key ?? "")));
}

/** Takes one item again, as the preview with this stamp showed it. */
export async function takeItAgain(id: string, key: string, stamp: string) {
  return attempt(async () => {
    const done = await retakePackDraftItem(await currentActor(), String(id ?? ""), String(key ?? ""), String(stamp ?? ""));
    revalidatePath("/settings/packs", "layout");
    return done;
  });
}

/** Saves "Tell people" into one of the viewer's drafts, or says why nothing was saved. */
export async function saveDraftAbout(id: string, input: PackDraftAboutInput) {
  return attempt(async () => {
    const done = await savePackDraftAbout(await currentActor(), String(id ?? ""), input);
    if (done.saved) revalidatePath("/settings/packs", "layout");
    return done;
  });
}

/** Saves "Set-up questions" into one of the viewer's drafts, or says why nothing was saved. */
export async function saveDraftSetUp(id: string, input: { seen: string; setUp: PackSetUpChoice }) {
  return attempt(async () => {
    const done = await savePackDraftSetUp(await currentActor(), String(id ?? ""), input);
    if (done.saved) revalidatePath("/settings/packs", "layout");
    return done;
  });
}
