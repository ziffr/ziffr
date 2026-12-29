"use server";
// What's in a Pack Draft (spec 0073, ticket 3; GLOSSARY: Pack Draft): thin calls into the core, which checks the switch,
// the person, every id and every shape again on the server. The browser sends a name, ids and a draft's item key; never
// a Pack's file, and never where an item came from.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { addToPackDraft, createPackDraftFromWorkspace, previewPackDraftRetake, retakePackDraftItem, type PackDraftPick } from "@ziffr/core/pack-draft-items";
import { previewPackDraftRemoval, removePackDraftItem } from "@ziffr/core/pack-draft-remove";
import { savePackDraftClassification } from "@ziffr/core/pack-draft-classification";
import { savePackDraftMadeFor } from "@ziffr/core/pack-draft-made-for";
import { addPackDraftFeed } from "@ziffr/core/pack-draft-feed";
import { addPackDraftFlows, confirmPackDraftValues, removePackDraftFlow } from "@ziffr/core/pack-draft-flows";
import { keepPackStatusKey, preparePackHandOver, refreshPackStatus, refreshPackStatuses } from "@ziffr/core/pack-draft-publish";
import { savePackDraftAbout, savePackDraftSetUp, type PackDraftAboutInput } from "@ziffr/core/pack-draft-steps";
import type { PackSetUpChoice } from "@ziffr/core/pack-export-set-up";

/** Makes a Pack Draft of the viewer's own from what they picked. */
export async function createDraftFromPick(name: string, pick: PackDraftPick) {
  return attempt(async () => {
    const taken = await createPackDraftFromWorkspace(await currentActor(), { name: String(name ?? ""), pick });
    revalidatePath("/settings/starter-kits");
    return taken;
  });
}

/** Takes more things into one of the viewer's drafts. */
export async function addPickToDraft(id: string, pick: PackDraftPick) {
  return attempt(async () => {
    const taken = await addToPackDraft(await currentActor(), String(id ?? ""), pick);
    revalidatePath("/settings/starter-kits", "layout");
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
    revalidatePath("/settings/starter-kits", "layout");
    return done;
  });
}

/** What removing one item of a draft would take out. */
export async function previewRemoval(id: string, key: string) {
  return attempt(async () => previewPackDraftRemoval(await currentActor(), String(id ?? ""), String(key ?? "")));
}

/** Removes one item, as the preview with this stamp showed it. */
export async function removeDraftItem(id: string, key: string, stamp: string) {
  return attempt(async () => {
    const done = await removePackDraftItem(await currentActor(), String(id ?? ""), String(key ?? ""), String(stamp ?? ""));
    revalidatePath("/settings/starter-kits", "layout");
    return done;
  });
}

/** Saves "Tell people" into one of the viewer's drafts, or says why nothing was saved. */
export async function saveDraftAbout(id: string, input: PackDraftAboutInput) {
  return attempt(async () => {
    const done = await savePackDraftAbout(await currentActor(), String(id ?? ""), input);
    if (done.saved) revalidatePath("/settings/starter-kits", "layout");
    return done;
  });
}

/** Saves "Whom it is for" into one of the viewer's drafts; the core checks every value. */
export async function saveDraftClassification(id: string, input: unknown) {
  return attempt(async () => {
    await savePackDraftClassification(await currentActor(), String(id ?? ""), input);
    revalidatePath("/settings/starter-kits", "layout");
  });
}

/** Saves "Set-up questions" into one of the viewer's drafts, or says why nothing was saved. */
export async function saveDraftSetUp(id: string, input: { seen: string; setUp: PackSetUpChoice }) {
  return attempt(async () => {
    const done = await savePackDraftSetUp(await currentActor(), String(id ?? ""), input);
    if (done.saved) revalidatePath("/settings/starter-kits", "layout");
    return done;
  });
}

/** Saves what the creator says under "Made for": the sizes, and whether they looked at them. */
export async function saveDraftMadeFor(id: string, input: { seen: string; sizes: string[]; looked: boolean }) {
  return attempt(async () => {
    await savePackDraftMadeFor(await currentActor(), String(id ?? ""), input);
    revalidatePath("/settings/starter-kits", "layout");
  });
}

/** Prepares one Hand-over of the viewer's own draft: the file, its flows, a nonce and the Marketplace's address for the
 * form. */
export async function prepareDraftHandOver(id: string, whatsNew?: string) {
  return attempt(async () => preparePackHandOver(await currentActor(), String(id ?? ""), whatsNew === undefined ? undefined : String(whatsNew)));
}

/** Keeps the Status Key the Marketplace's window answered with. It goes to the server and never comes back. */
export async function keepDraftStatusKey(id: string, nonce: string, statusKey: string) {
  return attempt(async () => {
    await keepPackStatusKey(await currentActor(), String(id ?? ""), { nonce: String(nonce ?? ""), statusKey: String(statusKey ?? "") });
    revalidatePath("/settings/starter-kits", "layout");
  });
}

/** Asks the Marketplace where one of the viewer's own drafts stands, and answers what is then kept: only what their
 * pages show anyway, never the Status Key. */
export async function checkDraftStatus(id: string) {
  return attempt(async () => {
    const status = await refreshPackStatus(await currentActor(), String(id ?? ""));
    revalidatePath("/settings/starter-kits", "layout");
    return status;
  });
}

/** Asks about each of the viewer's drafts that waits for an answer, when My Packs is opened. */
export async function checkDraftStatuses() {
  return attempt(async () => {
    const changed = await refreshPackStatuses(await currentActor());
    if (changed) revalidatePath("/settings/starter-kits", "layout");
  });
}

/** Keeps the files n8n exported with a draft, cleaned first; answers what was removed from each. */
export async function addDraftFlows(id: string, flows: Record<string, string>) {
  return attempt(async () => addPackDraftFlows(await currentActor(), String(id ?? ""), flows));
}

/** Takes one automation out of a draft. */
export async function removeDraftFlow(id: string, file: string) {
  return attempt(async () => removePackDraftFlow(await currentActor(), String(id ?? ""), String(file ?? "")));
}

/** Replaces and confirms the values the creator wrote into the draft's automations. */
export async function confirmDraftValues(id: string, replace: Record<string, string>, reviewed: string) {
  return attempt(async () => confirmPackDraftValues(await currentActor(), String(id ?? ""), replace, reviewed));
}

/** Takes a Feed into a draft with the template that fills its numbers. */
export async function addDraftFeed(id: string, feedId: string, template: string) {
  return attempt(async () => addPackDraftFeed(await currentActor(), String(id ?? ""), String(feedId ?? ""), String(template ?? "")));
}
