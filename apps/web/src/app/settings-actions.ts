"use server";
// Settings (spec 0006; GLOSSARY: Delivery Preference, Away, Workspace Profile): thin calls into the core, which
// changes only the acting person's own profile and email choice, and lets only Owners and Admins change the workspace.
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemo } from "@/lib/auth";
import { APPEARANCE_COOKIE, parseAppearance } from "@ziffr/core/appearance";
import { currentActor, DEMO_WORKSPACE_ID, viewerId, WORKSPACE_COOKIE } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { FLASH_COOKIE } from "@/lib/flash";
import * as profile from "@ziffr/core/profile";
import * as appLook from "@ziffr/core/app-look-choice";
import * as businessFunction from "@ziffr/core/business-function";
import * as optOut from "@ziffr/core/email-opt-out";
import * as usageDigest from "@ziffr/core/usage-digest";
import * as captureAddress from "@ziffr/core/capture-address";
import * as workspace from "@ziffr/core/workspace-settings";
import * as organisations from "@ziffr/core/organisations";
import { offersAreOn, setAcceptsOffers as setAccepts } from "@ziffr/core/accepts-offers";
import { refuseInDemo } from "@ziffr/core/demo";
import * as held from "@ziffr/core/held-sending-settings";
import * as madeUp from "@ziffr/ee-promotion";
import * as fiscalYear from "@ziffr/core/fiscal-year";
import * as quiet from "@ziffr/core/quiet-hours";
import * as limits from "@ziffr/core/limits";
import * as announcements from "@ziffr/core/workspace-announcements";
import * as accountDeletion from "@ziffr/core/account-deletion";
import * as organisationPeople from "@ziffr/core/organisation-people";
import * as workspaceDeletion from "@ziffr/core/workspace-deletion-request";

/** Changes your own name and colour. */
export async function updateMyProfile(input: { name?: string; color?: string }) {
  return attempt(async () => {
    await profile.updateMyProfile(await currentActor(), { name: input?.name, color: input?.color });
    revalidatePath("/", "layout");
  });
}

/** Sets or clears your own Business Function in this Workspace (the core checks the value against the list). */
export async function setMyBusinessFunction(value: string | null) {
  return attempt(async () => {
    await businessFunction.setMyBusinessFunction(await currentActor(), value);
    revalidatePath("/settings/profile");
  });
}

/** Switches "Developer tools" for yourself: whether Developer shows in your menu. It grants nothing. */
export async function setDeveloperTools(on: boolean) {
  return attempt(async () => {
    await profile.setMyDeveloperTools(await currentActor(), on);
    revalidatePath("/", "layout");
  });
}

/** Sets how Ziffr's own screens are drawn for you (GLOSSARY: Appearance). A person's choice is stored by the core and
 * follows them to every device; the browser keeps a copy for the sign-in page. In the demo, where nothing is stored,
 * only the browser's copy is set. */
export async function setAppearance(choice: string) {
  return attempt(async () => {
    const appearance = parseAppearance(choice);
    // Strict: a value that is not one of the four is refused, not turned into System.
    if (appearance !== choice) throw new Error("Pick one of the choices.");
    if (!(await isDemo())) await profile.setMyAppearance(await currentActor(), choice);
    (await cookies()).set(APPEARANCE_COOKIE, appearance, { path: "/", maxAge: 31536000, sameSite: "lax", httpOnly: false });
    revalidatePath("/", "layout");
  });
}

/** Chooses between the Workspace's App Look and Ziffr's own for your screens (GLOSSARY: App Look). Stored by the core; in the demo nothing is stored. */
export async function setAppLookChoice(choice: string) {
  return attempt(async () => {
    const actor = await currentActor();
    if (!(await isDemo())) await appLook.setMyAppLookChoice(actor, choice);
    revalidatePath("/", "layout");
  });
}

type LookInput = string | { light?: Record<string, string>; dark?: Record<string, string> };

/** One change of the Workspace's saved App Looks (Owners and Admins; refused in the demo). The core checks who, ids, names and every value. */
function changeAppLooks<T>(action: string, change: (actor: Awaited<ReturnType<typeof currentActor>>) => Promise<T>) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, `settings-actions:${action}`);
    const out = await change(actor);
    revalidatePath("/", "layout");
    return out;
  });
}

/** Adds a look, or the text of a look file, to the Workspace's saved App Looks; applies nothing. */
export async function addWorkspaceAppLook(name: string, input: LookInput) {
  return changeAppLooks("addWorkspaceAppLook", (actor) => appLook.addAppLook(actor, name, input));
}

/** Writes new values into one saved App Look. */
export async function saveWorkspaceAppLook(id: string, input: LookInput) {
  return changeAppLooks("saveWorkspaceAppLook", async (actor) => { await appLook.saveAppLook(actor, id, input); });
}

/** Renames one saved App Look. */
export async function renameWorkspaceAppLook(id: string, name: string) {
  return changeAppLooks("renameWorkspaceAppLook", async (actor) => { await appLook.renameAppLook(actor, id, name); });
}

/** Applies one saved App Look for everyone, or goes back to Ziffr's own with null. */
export async function applyWorkspaceAppLook(id: string | null) {
  return changeAppLooks("applyWorkspaceAppLook", (actor) => appLook.applyAppLook(actor, id));
}

/** Deletes one saved App Look that is not applied. */
export async function deleteWorkspaceAppLook(id: string) {
  return changeAppLooks("deleteWorkspaceAppLook", (actor) => appLook.deleteAppLook(actor, id));
}

/** Renames the workspace (Owners and Admins). */
export async function renameWorkspace(name: string) {
  return attempt(async () => {
    await workspace.renameWorkspace(await currentActor(), name);
    revalidatePath("/", "layout");
  });
}

/** Renames the Organisation of the current Workspace; the core checks the person is one of its Organisation Admins, never trusting the id. */
export async function renameOrganisation(organisationId: string, name: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:renameOrganisation");
    await organisations.renameOrganisation(actor, organisationId, name);
    revalidatePath("/", "layout");
  });
}

/** Sets the month the workspace's year starts in (Owners and Admins); the core checks the month and what is stored. */
export async function setYearStart(month: number) {
  return attempt(async () => {
    await fiscalYear.setYearStart(await currentActor(), month);
    // Every page names quarters and years from it.
    revalidatePath("/", "layout");
  });
}

/** Sets the workspace's Number Style (Owners and Admins); the core checks it is one of the four. */
export async function setNumberStyle(style: string) {
  return attempt(async () => {
    await workspace.setNumberStyle(await currentActor(), style);
    // Every page will write its values in it.
    revalidatePath("/", "layout");
  });
}

/** Sets the languages answers are read in (Owners and Admins); the core keeps only languages it has words for. */
export async function setAnswerLanguages(languages: string[]) {
  return attempt(async () => {
    await workspace.setAnswerLanguages(await currentActor(), languages);
    revalidatePath("/settings/workspace");
  });
}

/** Makes or replaces your own address for sending a value by email; the answer is the only time it is shown. */
export async function createQuickAddAddress() {
  return attempt(async () => {
    const made = await captureAddress.createCaptureAddress(await currentActor());
    revalidatePath("/settings/deliveries");
    return made;
  });
}

/** Removes your own address for sending a value by email: it stops working at once. */
export async function removeQuickAddAddress() {
  return attempt(async () => {
    await captureAddress.removeCaptureAddress(await currentActor());
    revalidatePath("/settings/deliveries");
  });
}

/** Sets the workspace's Attainment method (Owners and Admins); the core checks it is ratio or distance. */
/** Switches sending a value without being asked (Quick add) on or off for the Workspace; the core allows Owners and
 * Admins only. */
export async function setQuickAdd(on: boolean) {
  return attempt(async () => {
    await workspace.setQuickAdd(await currentActor(), on);
    revalidatePath("/settings/workspace");
  });
}

/** Switches "Assistants act after a yes" (spec 0134) for the Workspace; the core allows Owners and Admins only. */
export async function setAssistantsActAfterYes(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    // The demo's one sentence comes first: a visitor never meets the switch's words.
    refuseInDemo(actor, "settings-actions:setAssistantsActAfterYes");
    await workspace.setAssistantsActAfterYes(actor, on);
    revalidatePath("/settings/workspace");
  });
}

/** Sets or clears the current Workspace's Stage (an Owner; the core checks). */
export async function setWorkspaceStage(stage: string | null) {
  return attempt(async () => { await workspace.setWorkspaceStage(await currentActor(), stage); revalidatePath("/", "layout"); });
}

/** Turns Hold what goes out on or off (an Owner; turning off needs the confirmation; the core checks). */
export async function setHoldWhatGoesOut(on: boolean, confirmed = false) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:setHoldWhatGoesOut");
    await held.setHoldWhatGoesOut(actor, on, { confirmed });
    revalidatePath("/settings/workspace");
  });
}

/** What turning the hold off would send again, to show before confirming. */
export async function whatWouldBeSent() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:whatWouldBeSent");
    return held.wouldBeSent(actor);
  });
}

/** Picks the testers of a Workspace that holds what goes out. */
export async function setTesters(testers: string[]) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:setTesters");
    await held.setTesters(actor, testers);
    revalidatePath("/settings/workspace");
  });
}

/** Fills the chosen Metrics with made-up values. */
export async function fillMadeUpValues(metricIds: number[]) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:fillMadeUpValues");
    const made = await madeUp.fillMadeUpValues(actor, metricIds);
    revalidatePath("/", "layout");
    return made;
  });
}

/** Removes the made-up values of the chosen Metrics. */
export async function removeMadeUpValues(metricIds?: number[]) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings-actions:removeMadeUpValues");
    const removed = await held.removeMadeUpValues(actor, metricIds);
    revalidatePath("/", "layout");
    return removed;
  });
}

/** Switches Accepts Offers (spec 0088) on or off for the Workspace; the core allows its Owner only. Switching on is refused while Offers
 * are not switched on for this Installation, so nothing half built is reached by a crafted call. */
export async function setAcceptsOffers(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    // The demo's one sentence comes first, as in the other actions: a visitor never meets the gate's words.
    refuseInDemo(actor, "settings-actions:setAcceptsOffers");
    // Only switching ON needs the gate: switching off always works, so Offers can be ended after the gate is closed.
    if (on === true && !(await offersAreOn())) throw new Error("Offers are not available yet.");
    const done = await setAccepts(actor, on);
    revalidatePath("/settings/workspace");
    return done;
  });
}

export async function setAttainmentMethod(method: string) {
  return attempt(async () => {
    await workspace.setAttainmentMethod(await currentActor(), method);
    // Every Attainment of a Metric without a method of its own changes.
    revalidatePath("/", "layout");
  });
}

/** Sets the Workspace Profile (Owners and Admins); the core checks every field against its list. */
export async function setWorkspaceProfile(input: Record<string, string | null>) {
  return attempt(async () => {
    await workspace.setWorkspaceProfile(await currentActor(), input);
    revalidatePath("/settings/workspace");
  });
}

/** Turns Prompts and reminders by email on or off for you in this workspace. */
export async function setEmailReminders(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    if (on === true) await optOut.optBackIn(actor);
    else await optOut.optOutOfEmail(actor);
    revalidatePath("/settings/deliveries");
    revalidatePath("/settings/emails");
    revalidatePath("/connectors", "layout");
  });
}

/** Turns the monthly usage email on or off for you, in every workspace of yours (Owners get it). */
export async function setUsageDigestOn(on: boolean) {
  return attempt(async () => {
    await usageDigest.setUsageDigest(await currentActor(), on === true);
    revalidatePath("/settings/emails");
  });
}

/** Sets your own quiet hours, or with null follows the Workspace's default again; the core checks the shape. */
export async function setMyQuietHours(rule: { fromHour: number; toHour: number; days: number[]; timeZone: string | null } | null) {
  return attempt(async () => {
    await quiet.setMyQuietHours(await currentActor(), rule === null ? null : { fromHour: Number(rule?.fromHour), toHour: Number(rule?.toHour), days: Array.isArray(rule?.days) ? rule.days.map(Number) : [], timeZone: rule?.timeZone == null ? null : String(rule.timeZone) });
    revalidatePath("/settings/deliveries");
  });
}

/** Sets the Workspace's default quiet hours, or with null removes them (Owners and Admins). */
export async function setWorkspaceQuietHours(rule: { fromHour: number; toHour: number; days: number[] } | null) {
  return attempt(async () => {
    await quiet.setWorkspaceQuietHours(await currentActor(), rule === null ? null : { fromHour: Number(rule?.fromHour), toHour: Number(rule?.toHour), days: Array.isArray(rule?.days) ? rule.days.map(Number) : [], timeZone: null });
    revalidatePath("/settings/workspace");
    revalidatePath("/settings/deliveries");
  });
}

/** Sets or clears one limit of the workspace (Owners and Admins); the core checks the key and the range again. */
export async function setWorkspaceSettableLimit(key: string, value: number | null) {
  return attempt(async () => {
    await limits.setWorkspaceSettableLimit(await currentActor(), key, value);
    revalidatePath("/", "layout");
  });
}

/** Sets or clears one limit of your own; the core checks the key and the range again. */
export async function setMySettableLimit(key: string, value: number | null) {
  return attempt(async () => {
    await limits.setMySettableLimit(await currentActor(), key, value);
    revalidatePath("/", "layout");
  });
}

// Workspace Announcements (spec 0054; GLOSSARY: Announcement): the core checks Owner or Admin, the Workspace and every field again.

/** Makes an Announcement for the Workspace from what the form sent (Owners and Admins). */
export async function createWorkspaceAnnouncement(input: unknown) {
  return attempt(async () => {
    await announcements.createWorkspaceAnnouncement(await currentActor(), input);
    revalidatePath("/settings/workspace");
    return { ok: true as const, message: "Announcement added." };
  });
}

/** Changes every field of one of the Workspace's Announcements (Owners and Admins). */
export async function updateWorkspaceAnnouncement(id: string, input: unknown) {
  return attempt(async () => {
    await announcements.updateWorkspaceAnnouncement(await currentActor(), String(id ?? ""), input);
    revalidatePath("/settings/workspace");
    return { ok: true as const, message: "Announcement saved." };
  });
}

/** Switches one of the Workspace's Announcements on or off (Owners and Admins). */
export async function setWorkspaceAnnouncementActive(id: string, active: boolean) {
  return attempt(async () => {
    await announcements.setWorkspaceAnnouncementActive(await currentActor(), String(id ?? ""), active === true);
    revalidatePath("/settings/workspace");
    return { ok: true as const, message: active === true ? "Announcement switched on." : "Announcement switched off." };
  });
}

/** Deletes one of the Workspace's Announcements for good (Owners and Admins). */
export async function deleteWorkspaceAnnouncement(id: string) {
  return attempt(async () => {
    await announcements.deleteWorkspaceAnnouncement(await currentActor(), String(id ?? ""));
    revalidatePath("/settings/workspace");
    return { ok: true as const, message: "Announcement deleted." };
  });
}

/** Emails you the code that confirms deleting your account (spec 0071). Only you can ask; the core refuses an owner. */
export async function requestAccountDeletion() {
  return attempt(async () => { await accountDeletion.requestAccountDeletion(await currentActor()); });
}

/** Confirms deleting your account with the emailed code; the core decides the way and the day. */
/** The signed-in person with or without a Workspace: the last Organisation Admin may have been removed from their last one. */
async function selfActor() {
  return { personId: await viewerId(), workspaceId: (await isDemo()) ? DEMO_WORKSPACE_ID : "" };
}

/** Who could be named for one Organisation, read only when the person asks. */
export async function loadAdminSuccessors(organisationId: string) {
  return attempt(async () => {
    const found = await organisationPeople.adminSuccessors(await selfActor());
    return { people: found.find((o) => o.organisationId === organisationId)?.people ?? [] };
  });
}

/** Names another Organisation Admin, so the last one can delete their account. The core decides whether it may. */
export async function appointAdminSuccessor(organisationId: string, personId: string) {
  return attempt(async () => {
    await organisationPeople.appointAdminSuccessor(await selfActor(), String(organisationId ?? "").slice(0, 64), String(personId ?? "").slice(0, 64));
    revalidatePath("/settings/profile");
    revalidatePath("/my-data");
  });
}

export async function confirmAccountDeletion(code: string) {
  return attempt(async () => {
    const done = await accountDeletion.confirmAccountDeletion(await currentActor(), String(code ?? "").slice(0, 16));
    revalidatePath("/", "layout");
    return done;
  });
}

/** Keeps your account: ends a deletion that is waiting. Needs only your signed-in session. */
export async function keepMyAccount() {
  return attempt(async () => {
    await accountDeletion.keepMyAccount(await currentActor());
    revalidatePath("/", "layout");
  });
}

/** An Owner asks to delete the Workspace, typing its name: it waits seven days, its Owners are emailed. */
export async function requestWorkspaceDeletion(typedName: string) {
  return attempt(async () => {
    const asked = await workspaceDeletion.requestWorkspaceDeletion(await currentActor(), typedName);
    revalidatePath("/", "layout");
    return { runAt: asked.runAt };
  });
}

/** An Owner deletes the Workspace at once, typing its name, and goes Home: another Workspace of theirs, or the welcome. */
export async function deleteWorkspaceNow(typedName: string) {
  return attempt(async () => {
    await workspaceDeletion.deleteWorkspaceNow(await currentActor(), typedName);
    const jar = await cookies();
    jar.delete(WORKSPACE_COOKIE);
    // Says "Workspace deleted" on the page they land on: only which message, never the Workspace's name.
    jar.set(FLASH_COOKIE, "workspace-deleted", { path: "/", maxAge: 60, sameSite: "lax", httpOnly: false });
    revalidatePath("/", "layout");
    redirect("/");
  });
}

/** An Owner or Admin cancels a waiting deletion of the Workspace. */
export async function cancelWorkspaceDeletion() {
  return attempt(async () => {
    await workspaceDeletion.cancelWorkspaceDeletion(await currentActor());
    revalidatePath("/", "layout");
  });
}
