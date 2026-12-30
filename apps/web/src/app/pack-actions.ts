"use server";
// Packs (spec 0030, GLOSSARY: Pack): thin calls into the core, which checks the file again on the server, and who may
// install, update or uninstall (Owners and Admins; Owners for a Pack with Themes; never in the demo).
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { Refused } from "@ziffr/core/actor";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { installPackFile, readPackFile } from "@ziffr/core/packs";
import { installSolution, previewSolutionFile, removeSolution, type SolutionChoices } from "@ziffr/core/solutions";
import { deletePackDraft } from "@ziffr/core/pack-drafts";
import { setKitFavourite } from "@ziffr/core/kit-favourites";
import { checkPackDraftOnGithub, importPackDraftFromGithub } from "@ziffr/core/pack-draft-github";
import { comparePackDraftUpload, downloadPackDraft, replacePackDraftFromUpload, uploadPackDraft } from "@ziffr/core/pack-draft-upload";
import { findPacks, installFromMarketplace, installLookedAtFromMarketplace, installMarketplaceSolution, kitComments, readMarketplaceUpdate, updateFromMarketplace, type MarketplaceFilters } from "@ziffr/core/marketplace";
import { marketplaceDrawings } from "@ziffr/core/marketplace-drawings";
import { dashboardPackOffer } from "@ziffr/core/dashboard-pack-offer";
import { checkExportNames, exportPack, exportWho, themeLogoForExport, type ExportChoice, type ExportManifest, type ExportOptionsChosen } from "@ziffr/core/pack-export";
import { tryExportedPack } from "@ziffr/core/pack-export-try";
import { installIncludedPack, readIncludedPack, readIncludedUpdate, updateIncludedPack } from "@ziffr/core/included-packs";
import { readPackUpdate, readUninstall, takeNewVersion, uninstallPack, updatePackFile } from "@ziffr/core/pack-updates";

/** Marks or unmarks one Starter Kit as the viewer's own Favourite (spec 0140); the core checks the id and who asks. */
export async function favouriteStarterKit(id: string, favourite: boolean) {
  return attempt(async () => {
    await setKitFavourite(await currentActor(), String(id ?? ""), favourite === true);
    revalidatePath("/settings/starter-kits");
  });
}

/** Deletes one of the viewer's own Pack Drafts (spec 0073); the core refuses anyone else's. */
export async function removePackDraft(id: string) {
  return attempt(async () => {
    await deletePackDraft(await currentActor(), String(id ?? ""));
    revalidatePath("/settings/starter-kits");
  });
}

/** The file of one of the viewer's own Pack Drafts, to save: the exact stored text, for its creator only. */
export async function downloadPackDraftFile(id: string) {
  return attempt(async () => downloadPackDraft(await currentActor(), String(id ?? "")));
}

/** Makes a new Pack Draft of an uploaded file; the core checks the text, which comes from a browser. */
export async function uploadPackDraftFile(text: string) {
  return attempt(async () => {
    const done = await uploadPackDraft(await currentActor(), text);
    if (done.kind === "added") revalidatePath("/settings/starter-kits");
    return done;
  });
}

/** What an uploaded file would do to one of the viewer's own drafts; changes nothing. */
export async function comparePackDraftFile(id: string, text: string) {
  return attempt(async () => comparePackDraftUpload(await currentActor(), String(id ?? ""), text));
}

/** Replaces one of the viewer's own drafts with the file they compared it with, unless the draft changed since. */
export async function replacePackDraftFile(id: string, text: string, seen: string) {
  return attempt(async () => {
    const done = await replacePackDraftFromUpload(await currentActor(), String(id ?? ""), text, String(seen ?? ""));
    if (done.kind === "replaced") revalidatePath("/settings/starter-kits");
    return done;
  });
}

/** Makes a new Pack Draft of a public file on GitHub; the core judges the address, which comes from a browser. */
export async function importDraftFromGithub(address: string) {
  return attempt(async () => {
    const done = await importPackDraftFromGithub(await currentActor(), String(address ?? ""));
    if (done.kind === "added") revalidatePath("/settings/starter-kits");
    return done;
  });
}

/** Reads the file on GitHub of one of the viewer's own drafts again and compares it; changes nothing. */
export async function checkDraftOnGithub(id: string) {
  return attempt(async () => checkPackDraftOnGithub(await currentActor(), String(id ?? "")));
}

/** Reads an uploaded Pack file for its Preview; nothing is written. The problems come back with their lines. */
export async function readPack(text: string) {
  return attempt(async () => readPackFile(await currentActor(), String(text ?? "")));
}

/** Installs an uploaded Pack file after its warnings were confirmed; returns the install's id. */
export async function installPack(text: string, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string }) {
  return attempt(async () => {
    let looksLeftOut: { name: string; reason: string }[] = [];
    const id = await installPackFile(await currentActor(), String(text ?? ""), { unsigned: confirmed?.unsigned === true, assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms }, (l) => { looksLeftOut = l; });
    revalidatePath("/", "layout");
    return { id, looksLeftOut };
  });
}

type Described = Pick<ExportOptionsChosen, "guide" | "comesFrom" | "setUp" | "positions" | "names">;
/** What the browser sent of "Describe your Pack"; the set-up questions only while the guided set-up is switched on. */
const chosen = (withTags: boolean, described: Described): ExportOptionsChosen => ({ tags: withTags !== false, guide: described?.guide, comesFrom: described?.comesFrom, setUp: described?.setUp, positions: described?.positions, names: described?.names });

/** A Pack of what the viewer picked in their Workspace, as its file's text, and what had to stay out. */
export async function exportAsPack(manifest: ExportManifest, choice: ExportChoice, withTags = true, described: Described = {}) {
  return attempt(async () => exportPack(await currentActor(), manifest, choice, chosen(withTags, described)));
}

/** What the guided set-up would read of that file, for "Try it"; nothing is written. */
export async function tryAsPack(manifest: ExportManifest, choice: ExportChoice, withTags = true, described: Described = {}) {
  return attempt(async () => tryExportedPack(await currentActor(), manifest, choice, chosen(withTags, described)));
}

/** "Who does what" for this pick (spec 0058): who holds which place, to name Positions; nothing is written. */
export async function exportWhoDoesWhat(choice: ExportChoice) {
  return attempt(async () => exportWho(await currentActor(), choice));
}

/** The names, addresses and Group names the file would still carry, with where; nothing is written. */
export async function exportNameCheck(manifest: ExportManifest, choice: ExportChoice, withTags = true, described: Described = {}) {
  return attempt(async () => checkExportNames(await currentActor(), manifest, choice, chosen(withTags, described)));
}

/** The logo of one of the viewer's Themes, as the Export dialog previews it. */
export async function themeLogoPreview(themeId: number) {
  return attempt(async () => themeLogoForExport(await currentActor(), themeId));
}

/** What updating an installed Pack from a newer file would do; nothing is written. */
export async function readUpdate(installId: number, text: string) {
  return attempt(async () => readPackUpdate(await currentActor(), Number(installId), String(text ?? "")));
}

/** Updates an installed Pack from a newer file after its warnings were confirmed. */
export async function updatePack(installId: number, text: string, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string }) {
  return attempt(async () => {
    const plan = await updatePackFile(await currentActor(), Number(installId), String(text ?? ""), { unsigned: confirmed?.unsigned === true, assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms });
    revalidatePath("/", "layout");
    return plan;
  });
}

/** What uninstalling a Pack would remove and keep; nothing is written. */
export async function readUninstallPlan(installId: number) {
  return attempt(async () => readUninstall(await currentActor(), Number(installId)));
}

/** Uninstalls a Pack: removes what nobody changed and nothing uses, keeps the rest; with `removeLogo`, the kept Themes lose the Pack's logo. */
export async function uninstall(installId: number, removeLogo?: boolean) {
  return attempt(async () => {
    const plan = await uninstallPack(await currentActor(), Number(installId), { removeLogo: removeLogo === true });
    revalidatePath("/", "layout");
    return plan;
  });
}

/** Takes the newer version waiting beside a changed template or Theme. */
export async function takeOffer(table: "templates" | "themes", id: number) {
  return attempt(async () => {
    await takeNewVersion(await currentActor(), table === "themes" ? "themes" : "templates", Number(id));
    revalidatePath("/", "layout");
  });
}

/** Free Packs on the Marketplace for what a person searched and filtered for. Only the words, the filters and the Pack
 * Tag are sent, of the filters only values Ziffr knows (the core checks them); nothing of the Workspace. */
export async function searchPacks(query: string, filters?: MarketplaceFilters) {
  return attempt(async () => findPacks(await currentActor(), String(query ?? ""), filters));
}

/** The Packs the New dashboard window offers; the core answers Owners and Admins only, with Packs' public words. */
export async function offerDashboardPacks() {
  return attempt(async () => dashboardPackOffer(await currentActor()));
}

/** What the cards of these Marketplace Packs are drawn from, each file's signature checked; null for a plain card. */
export async function drawMarketplacePacks(packs: { packId: string; version: string }[]) {
  // Untrusted as it comes: the core checks each id and version, and how many there are.
  return attempt(async () => marketplaceDrawings(await currentActor(), packs));
}

/** A page of the Comments on a listed Starter Kit (spec 0141); the core checks the id, the page and who asks, and
 * checks what the Marketplace answers. */
export async function readKitComments(packId: string, page: number) {
  return attempt(async () => kitComments(await currentActor(), String(packId ?? ""), Number(page)));
}

/** Installs a Pack from the Marketplace, its signature checked. */
export async function installFromTheMarketplace(packId: string, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }) {
  return attempt(async () => {
    let looksLeftOut: { name: string; reason: string }[] = [];
    const id = await installFromMarketplace(await currentActor(), String(packId ?? ""), String(version ?? ""), { assistantTexts: confirmed?.assistantTexts === true, shareContact: typeof confirmed?.shareContact === "string" ? confirmed.shareContact : undefined, terms: confirmed?.terms, flows: typeof confirmed?.flows === "string" ? confirmed.flows : undefined }, (l) => { looksLeftOut = l; });
    revalidatePath("/", "layout");
    return { id, looksLeftOut };
  });
}

// A set-up page names the Workspace it was drawn for, and nothing is added once the person looks at another one. The id is
// only compared, never used to pick a Workspace.
async function drawnFor(workspaceId: string | undefined) {
  const actor = await currentActor();
  if (workspaceId !== undefined && actor.workspaceId !== workspaceId) throw new Refused("You switched Workspaces in another tab. Reload this page.");
  return actor;
}

/** Adds a Marketplace Pack from its set-up page: only the file whose mark the page opened with. */
export async function addLookedAtFromTheMarketplace(packId: string, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string; fileMark?: string }, workspaceId?: string) {
  return attempt(async () => {
    let looksLeftOut: { name: string; reason: string }[] = [];
    const id = await installLookedAtFromMarketplace(await drawnFor(workspaceId), String(packId ?? ""), String(version ?? ""), { assistantTexts: confirmed?.assistantTexts === true, shareContact: typeof confirmed?.shareContact === "string" ? confirmed.shareContact : undefined, terms: confirmed?.terms, flows: typeof confirmed?.flows === "string" ? confirmed.flows : undefined, fileMark: typeof confirmed?.fileMark === "string" ? confirmed.fileMark : undefined }, (l) => { looksLeftOut = l; });
    revalidatePath("/", "layout");
    return { id, looksLeftOut };
  });
}

/** Installs a Starter Kit of several Workspaces from the Marketplace, its signature checked. */
export async function installSolutionFromTheMarketplace(packId: string, version: string, choices: SolutionChoices & { shareContact?: string; terms?: string; flows?: string }) {
  return attempt(async () => {
    const done = await installMarketplaceSolution(await currentActor(), String(packId ?? ""), String(version ?? ""), choices);
    revalidatePath("/", "layout");
    return done;
  });
}

/** What updating an installed Pack to a Marketplace version would do; nothing is written. */
export async function readMarketplaceUpdatePlan(installId: number, version: string) {
  return attempt(async () => readMarketplaceUpdate(await currentActor(), Number(installId), String(version ?? "")));
}

/** Updates an installed Pack to a Marketplace version, its signature checked. */
export async function updateFromTheMarketplace(installId: number, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }) {
  return attempt(async () => {
    const plan = await updateFromMarketplace(await currentActor(), Number(installId), String(version ?? ""), { assistantTexts: confirmed?.assistantTexts === true, shareContact: typeof confirmed?.shareContact === "string" ? confirmed.shareContact : undefined, terms: confirmed?.terms, flows: typeof confirmed?.flows === "string" ? confirmed.flows : undefined });
    revalidatePath("/", "layout");
    return plan;
  });
}

/** One of Ziffr's own Packs' Preview, named by its id (looked up in the list that comes with Ziffr); nothing is written. */
export async function readIncludedPackFile(packId: string) {
  return attempt(async () => readIncludedPack(await currentActor(), String(packId ?? "")));
}

/** Installs one of Ziffr's own Packs, named by its id, by a person's click. */
export async function installIncludedPackFile(packId: string, confirmed: { assistantTexts: boolean; terms?: string }, workspaceId?: string) {
  return attempt(async () => {
    let looksLeftOut: { name: string; reason: string }[] = [];
    const id = await installIncludedPack(await drawnFor(workspaceId), String(packId ?? ""), { assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms }, (l) => { looksLeftOut = l; });
    revalidatePath("/", "layout");
    return { id, looksLeftOut };
  });
}

/** What updating an installed one of Ziffr's own Packs to the version that comes with this Ziffr would do; nothing is written. */
export async function readIncludedUpdatePlan(installId: number) {
  return attempt(async () => readIncludedUpdate(await currentActor(), Number(installId)));
}

/** Updates an installed one of Ziffr's own Packs to the version that comes with this Ziffr. */
export async function updateIncludedPackFile(installId: number, confirmed: { assistantTexts: boolean; terms?: string }) {
  return attempt(async () => {
    const plan = await updateIncludedPack(await currentActor(), Number(installId), { assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms });
    revalidatePath("/", "layout");
    return plan;
  });
}

/** What installing a file that sets up several Workspaces would do, or null for any other file; writes nothing. */
export async function readSolutionFile(text: string) {
  return attempt(async () => previewSolutionFile(await currentActor(), text));
}

/** Installs a Kit Solution from a file, all or nothing; the core checks who asks and every choice. */
export async function installSolutionFile(text: string, choices: SolutionChoices) {
  return attempt(async () => {
    const done = await installSolution(await currentActor(), text, choices);
    revalidatePath("/", "layout");
    return done;
  });
}

/** Removes an installed Kit Solution with the Workspaces it made, after each name was typed. */
export async function removeSolutionAction(id: number, typed: Record<string, string>) {
  return attempt(async () => {
    await removeSolution(await currentActor(), Number(id), typed);
    revalidatePath("/", "layout");
  });
}
