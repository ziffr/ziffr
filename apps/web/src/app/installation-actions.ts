"use server";
// Installation Settings and Installation Admins (spec 0025; GLOSSARY: Installation Admin, Installation Settings):
// thin calls into the core, which checks who may do each. Each answers an error text instead of throwing, so the
// page can show the core's words in a production build too; anyone who may not answers "not found".
import * as connection from "@ziffr/core/marketplace-connection";
import { forPeople } from "@/lib/action-result";
import { revalidatePath } from "next/cache";
import { Forbidden } from "@ziffr/core/actor";
import * as admins from "@ziffr/core/installation-admins";
import * as settings from "@ziffr/core/installation-settings";
import * as replies from "@ziffr/core/installation-replies";
import * as mailboxTest from "@ziffr/core/mailbox-test";
import * as sesFeedback from "@ziffr/core/ses-feedback";
import * as telegramTest from "@ziffr/core/installation-telegram-test";
import * as limits from "@ziffr/core/workspace-limits-admin";
import * as keyChange from "@ziffr/core/workspace-key-change";
import * as usage from "@ziffr/core/installation-usage";
import * as announcements from "@ziffr/core/installation-announcements";
import * as users from "@ziffr/core/installation-users";
import * as organisationPeople from "@ziffr/core/organisation-people";
import { signOutEverywhere as endAllOwnSessions } from "@ziffr/core/admin-session";
import * as workspaces from "@ziffr/core/installation-workspaces";
import * as accountDeletion from "@ziffr/core/installation-account-deletion";
import * as accountRequest from "@ziffr/core/installation-account-deletion-request";
import * as deletions from "@ziffr/core/installation-deletions";
import * as closing from "@ziffr/core/installation-workspace-closing";
import { atAdminAddress, installationActor, signedInActor } from "@/lib/installation";
import { SITE_URL } from "@/lib/sign-in";
import * as practice from "@ziffr/core/practice-workspace";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE } from "@/lib/auth";
import { optionalActor, WORKSPACE_COOKIE } from "@/lib/viewer";

/** What an action answers: what went wrong in the page's words, or that it worked, with a line to show and a
 * problem that did not stop it. */
// Only Ziffr's own words go back (forPeople); anything else is logged here and answered with one line, so no
// internal or provider detail reaches the page.
function unforeseen(e: unknown): string {
  console.error("An Installation settings action failed:", e);
  return "That did not work. Try again.";
}

type Result = { error: string } | { ok: true; message?: string; warning?: string };

async function run(f: (actor: admins.InstallationActor) => Promise<string | void | { notice: string | null; warning: string | null }>): Promise<Result> {
  return withInstallationActor(async (actor) => {
    const said = await f(actor);
    revalidatePath("/installation", "layout");
    if (said && typeof said === "object") return { ok: true, ...(said.notice ? { message: said.notice } : {}), ...(said.warning ? { warning: said.warning } : {}) };
    return said ? { ok: true, message: said } : { ok: true };
  });
}

/** Runs `f` as the signed-in Installation Admin and answers the page's words when it is refused or fails. */
async function withInstallationActor<T extends object>(f: (actor: admins.InstallationActor) => Promise<T>): Promise<T | { error: string }> {
  const actor = await installationActor();
  if (!actor) return { error: "Sign in first." };
  try {
    return await f(actor);
  } catch (e) {
    // Not an Installation Admin: the same answer as for a page that is not there.
    if (e instanceof Forbidden) return { error: "Not found." };
    return { error: forPeople(e) ?? unforeseen(e) };
  }
}

/** Claims the Installation with the setup code from the server log; `connect` is what the step's Marketplace switch shows. */
export async function claimInstallation(code: string, connect: boolean): Promise<Result> {
  const result = await run(async (a) => {
    const claimed = await admins.claimInstallation(a, String(code ?? ""));
    await connection.finishMarketplaceSetup(a, connect !== false);
    return claimed;
  });
  // The sidebar's menu shows the Installation's menu item from now on.
  if ("ok" in result) revalidatePath("/", "layout");
  return result;
}

/** Records that the notice about the Marketplace connection was seen (spec 0070); changes no setting. */
export async function noteMarketplaceNotice(): Promise<Result> {
  const result = await run((a) => connection.noteMarketplaceNotice(a));
  if ("ok" in result) revalidatePath("/", "layout");
  return result;
}

/** Turns the connection to the Marketplace on or off (spec 0070). */
export async function setMarketplaceConnection(connect: boolean): Promise<Result> {
  const result = await run((a) => connection.setMarketplaceConnection(a, connect === true));
  if ("ok" in result) revalidatePath("/", "layout");
  return result;
}

/** Adds an Installation Admin by the address of someone who signed in here before. */
/** Who may be named for a sole Organisation Admin's Organisation, read only when asked. */
export async function loadInstallationSuccessors(userId: string, organisationId: string) {
  return withInstallationActor(async (a) => ({ people: await organisationPeople.installationSuccessorCandidates(a, String(userId ?? "").slice(0, 64), String(organisationId ?? "").slice(0, 64)) }));
}

/** Names another Organisation Admin in place of a sole one; the core decides whether it may, and audits it. */
export async function nameInstallationSuccessor(userId: string, organisationId: string, personId: string): Promise<Result> {
  return run((a) => organisationPeople.installationNameSuccessor(a, String(userId ?? "").slice(0, 64), String(organisationId ?? "").slice(0, 64), String(personId ?? "").slice(0, 64)));
}

export async function addInstallationAdmin(email: string): Promise<Result> {
  return run((a) => admins.addInstallationAdmin(a, String(email ?? "")));
}

/** Removes an Installation Admin added on the page; never the last one. */
export async function removeInstallationAdmin(personId: string): Promise<Result> {
  const result = await run((a) => admins.removeInstallationAdmin(a, String(personId ?? "")));
  if ("ok" in result) revalidatePath("/", "layout");
  return result;
}

/** Saves the settings of one section: text sets one, null removes it. */
export async function saveInstallationSettings(section: string, values: Record<string, string | null>): Promise<Result> {
  return run((a) => settings.saveInstallationSettings(a, String(section ?? ""), values));
}

/** Asks Telegram about the bot in effect and registers its webhook again. */
export async function checkTelegram(): Promise<Result> {
  return run(async (a) => {
    const r = await settings.checkTelegram(a);
    return r.ok ? r.message : { notice: null, warning: r.message };
  });
}

/** Sends a test email to your own address with the mail settings in effect. */
export async function sendTestEmail(): Promise<Result> {
  return run(async (a) => `Sent to ${(await settings.sendTestEmail(a)).to}. Look in that inbox.`);
}

/** Lets Ziffr mail an address again that bounced or reported a mail as spam. */
export async function liftMailBlock(address: string): Promise<Result> {
  return run(async (a) => ((await sesFeedback.liftMailBlock(a, String(address ?? "").slice(0, 400))) ? "Lifted. Ziffr mails this address again." : "Ziffr was not holding back mail to this address."));
}

/** Sends the mailbox a message with a plus address, reads it back over IMAP, and says what worked or failed. */
export async function receiveTestEmail(): Promise<Result> {
  return run(async (a) => {
    const r = await mailboxTest.receiveTestEmail(a);
    return `The test email arrived and was deleted. ${r.serverName ? `The mail server calls itself ${r.serverName}. Under A mailbox in Replies by email, choose Confirm this name if that is the server of your mailbox: it then vouches for senders.` : "The message carried no mail server name, so a reply by mailbox waits until its sender confirms it by email."}`;
  });
}

/** Confirms the mail server name the last Receive a test email showed as the name for the mailbox's sender check; the core reads the name from the test's record, the browser only says which one it saw. */
export async function confirmMailServerName(shown: string): Promise<Result> {
  return run(async (a) => `Confirmed: ${(await mailboxTest.confirmMailServerName(a, shown)).name} now vouches for senders of replies by mailbox.`);
}

/** Starts the Telegram round trip test: answers the link that opens the bot with a one-time code. */
export async function startTelegramTest(): Promise<{ error: string } | { url: string }> {
  const actor = await installationActor();
  if (!actor) return { error: "Sign in first." };
  try {
    return await telegramTest.startTelegramTest(actor);
  } catch (e) {
    if (e instanceof Forbidden) return { error: "Not found." };
    return { error: forPeople(e) ?? unforeseen(e) };
  }
}

/** Where the actor's latest Telegram test stands, while the page waits for it. */
export async function telegramTestStatus(): Promise<telegramTest.TelegramTestStatus | { error: string }> {
  const actor = await installationActor();
  if (!actor) return { error: "Sign in first." };
  try {
    return await telegramTest.telegramTestStatus(actor);
  } catch {
    return { error: "Not found." };
  }
}

/** Runs an action that answers a secret this once: the secret, or what went wrong in the page's words. */
async function secretOnce(make: (a: admins.InstallationActor) => Promise<{ secret: string }>): Promise<{ error: string } | { secret: string }> {
  return withInstallationActor(async (actor) => {
    const r = await make(actor);
    revalidatePath("/installation", "layout");
    return r;
  });
}

/** Makes a new signing secret for replies by email and answers it this once, for the inbound provider's forwarder. */
export async function makeInboundSecret(): Promise<{ error: string } | { secret: string }> {
  return secretOnce((a) => replies.makeInboundSecret(a));
}

/** Starts the replies-by-email test: an email to your own address whose reply comes back through the provider. */
export async function startReplyTest(): Promise<Result> {
  return run(async (a) => `Sent to ${(await replies.startReplyTest(a)).to}. Reply to it; this page says when the reply arrives.`);
}

/** Where the actor's latest replies-by-email test stands, while the page waits for it. */
export async function replyTestStatus(): Promise<replies.ReplyTestStatus | { error: string }> {
  const actor = await installationActor();
  if (!actor) return { error: "Sign in first." };
  try {
    return await replies.replyTestStatus(actor);
  } catch {
    return { error: "Not found." };
  }
}

/** Sets one Workspace's own limit (`metrics` empty for none), or with null gives it back to the default. */
export async function setWorkspaceLimit(workspaceId: string, value: { metrics: string; label: string } | null): Promise<Result> {
  return run((a) => limits.setWorkspaceLimit(a, String(workspaceId ?? ""), value === null ? null : { metrics: String(value?.metrics ?? ""), label: String(value?.label ?? "") }));
}

/** Makes a new key version current for one Workspace; the re-encryption job moves its data over (spec 0028). */
export async function changeWorkspaceKey(workspaceId: string): Promise<Result> {
  return run(async (a) => { await keyChange.changeWorkspaceKey(a, String(workspaceId ?? "")); return "The Workspace Key was changed. The encryption job moves the data over, a little at a time."; });
}

/** Makes a Usage Key and answers its secret this once; a live one stops working. */
export async function makeUsageKey(): Promise<{ error: string } | { secret: string }> {
  return secretOnce((a) => usage.makeUsageKey(a));
}

/** Revokes the live Usage Key. */
export async function revokeUsageKey(): Promise<Result> {
  return run((a) => usage.revokeUsageKey(a));
}

// Announcements (spec 0054; GLOSSARY: Announcement): the core checks every field again and the Installation Admin.

/** Makes an Announcement from what the form sent. */
export async function createInstallationAnnouncement(input: unknown): Promise<Result> {
  return run(async (a) => { await announcements.createInstallationAnnouncement(a, input); return "Announcement added."; });
}

/** Changes every field of an Announcement. */
export async function updateInstallationAnnouncement(id: string, input: unknown): Promise<Result> {
  return run(async (a) => { await announcements.updateInstallationAnnouncement(a, String(id ?? ""), input); return "Announcement saved."; });
}

/** Switches an Announcement on or off. */
export async function setInstallationAnnouncementActive(id: string, active: boolean): Promise<Result> {
  return run(async (a) => { await announcements.setInstallationAnnouncementActive(a, String(id ?? ""), active === true); return active === true ? "Announcement switched on." : "Announcement switched off."; });
}

/** Deletes an Announcement for good. */
export async function deleteInstallationAnnouncement(id: string): Promise<Result> {
  return run(async (a) => { await announcements.deleteInstallationAnnouncement(a, String(id ?? "")); return "Announcement deleted."; });
}

// The Practice Workspace (spec 0063; GLOSSARY: Practice Workspace): the core decides who may make one and start it over.

/** Makes or remakes the person's Practice Workspace and opens it; what went wrong comes back as words. It is the
 * person's own Workspace, not a page of the panel, so it also answers away from the Admin Address (its "Start over"
 * is in the app); the core takes any real person, for their own Practice Workspace only (spec 0063). */
async function openedPracticeWorkspace(work: (actor: admins.InstallationActor) => Promise<string>): Promise<{ error: string }> {
  const actor = await signedInActor();
  if (!actor) return { error: "Sign in first." };
  let id: string;
  try {
    id = await work(actor);
  } catch (e) {
    return { error: forPeople(e) ?? unforeseen(e) };
  }
  const jar = await cookies();
  jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
  jar.delete(DEMO_COOKIE);
  revalidatePath("/", "layout");
  // The Admin Address shows no Workspace: Ziffr itself does, where it is chosen in the Workspace switcher.
  redirect((await atAdminAddress()) ? `${SITE_URL}/` : "/");
}

/** Makes the signed-in person's own Practice Workspace and opens it. */
export async function makePracticeWorkspace(): Promise<{ error: string }> {
  return openedPracticeWorkspace((actor) => practice.makePracticeWorkspace(actor));
}

/** Deletes the named Practice Workspace, the person's own, makes a fresh one and opens it. */
export async function startOverPracticeWorkspace(workspaceId: string): Promise<{ error: string }> {
  return openedPracticeWorkspace((actor) => practice.startOverPracticeWorkspace(actor, String(workspaceId ?? "")));
}

/** Deletes the named Practice Workspace, the signed-in person's own, with nothing made in its place. */
export async function deletePracticeWorkspace(workspaceId: string): Promise<{ error: string } | void> {
  const actor = await signedInActor();
  if (!actor) return { error: "Sign in first." };
  try {
    await practice.deletePracticeWorkspace(actor, String(workspaceId ?? ""));
  } catch (e) {
    return { error: forPeople(e) ?? unforeseen(e) };
  }
  // A person whose open Workspace it was is moved to another by the cookie lookup; the shell draws again.
  revalidatePath("/", "layout");
  redirect("/settings/profile");
}

// Users and Workspaces (spec 0066; GLOSSARY: User, Blocked User, Trial Workspace): the core checks the Installation
// Admin, the id and the hourly limit, and records each in the panel's Changes.

/** Blocks a User. */
export async function blockUser(userId: string): Promise<Result> {
  return run(async (a) => { await users.blockUser(a, String(userId ?? "")); return "Blocked and signed out everywhere."; });
}

/** Ends what a blocked User made once more, to finish a sweep that failed halfway. */
export async function endAccessAgain(userId: string): Promise<Result> {
  return run(async (a) => { await users.endBlockedAccessAgain(a, String(userId ?? "")); return "Everything they made is ended."; });
}

/** Lifts a User's block. */
export async function unblockUser(userId: string): Promise<Result> {
  return run(async (a) => { await users.unblockUser(a, String(userId ?? "")); return "Unblocked. They can sign in again."; });
}

/** Ends every session of a User. */
export async function signOutUser(userId: string): Promise<Result> {
  return run(async (a) => { await users.signOutUser(a, String(userId ?? "")); return "Signed out everywhere."; });
}

/** Ends every session of the signed-in Installation Admin on both addresses (spec 0084 B2b), then sends them to sign in. */
export async function signOutEverywhere(): Promise<Result> {
  const actor = await installationActor();
  if (!actor) return { error: "Sign in first." };
  try {
    await endAllOwnSessions(actor);
  } catch (e) {
    if (e instanceof Forbidden) return { error: "Not found." };
    return { error: forPeople(e) ?? unforeseen(e) };
  }
  redirect("/login");
}

/** Closes a Workspace: nobody signs in to it, nothing acts for it; its data stays. `contact` is whom members are told to ask. */
export async function closeWorkspace(workspaceId: string, contact: string): Promise<Result> {
  return run(async (a) => { await closing.closeWorkspace(a, String(workspaceId ?? ""), String(contact ?? "")); return "The Workspace is closed."; });
}

/** Deletes a User's account after their typed address matches; refused while they belong to a Workspace. */
export async function deleteUserAccount(userId: string, typedAddress: string): Promise<Result> {
  return run(async (a) => { await accountDeletion.deleteUserAccount(a, String(userId ?? ""), String(typedAddress ?? "")); return "The account is deleted."; });
}

/** Asks to delete a User's account after seven days (spec 0071), with or without the Workspaces only they own (issue #2946).
 * The core checks the Installation Admin, the typed address, the reason and the plan. */
export async function requestAccountDeletion(userId: string, typedAddress: string, mode: string, reason: string, workspacesChecked: boolean, immediately = false, confirmedWorkspaceIds: string[] = []): Promise<Result> {
  return run(async (a) => {
    const r = await accountRequest.requestUserAccountDeletion(a, String(userId ?? ""), String(typedAddress ?? ""), undefined, { mode: String(mode ?? ""), reason: String(reason ?? ""), workspacesChecked: workspacesChecked === true, immediately: immediately === true, confirmedWorkspaceIds: Array.isArray(confirmedWorkspaceIds) ? confirmedWorkspaceIds.map(String) : [] });
    if (r.immediately) return r.workspaces ? `The account and ${r.workspaces} Workspace${r.workspaces === 1 ? "" : "s"} are deleted.` : "The account is deleted.";
    return r.workspaces ? `The account and ${r.workspaces} Workspace${r.workspaces === 1 ? "" : "s"} will be deleted in seven days. Everyone in them was told.` : "The account will be deleted in seven days. The person was told.";
  });
}

/** Cancels one waiting deletion request (of a person's account or of a Workspace); the core checks the Installation Admin. */
export async function cancelWaitingDeletion(kind: string, id: string): Promise<Result> {
  return run(async (a) => { const { emailed } = await deletions.cancelWaitingDeletion(a, String(kind ?? ""), String(id ?? "")); return emailed === false ? "The request is cancelled. Nothing will be deleted. Nobody could be emailed about it." : "The request is cancelled. Nothing will be deleted."; });
}

/** Opens a closed Workspace again. */
export async function reopenWorkspace(workspaceId: string): Promise<Result> {
  return run(async (a) => { await closing.reopenWorkspace(a, String(workspaceId ?? "")); return "The Workspace is open again."; });
}

/** Ends a running trial now. The core checks the Installation Admin, the typed name and the trial. */
export async function endWorkspaceTrial(workspaceId: string, typedName: string): Promise<Result> {
  return run(async (a) => {
    const { deletedAt, held, ownerTold } = await workspaces.endTrial(a, String(workspaceId ?? ""), String(typedName ?? ""));
    const end = deletedAt ? `The Workspace is deleted on ${deletedAt.slice(0, 10)}.` : held ? "The Workspace is held, with no room to open it: nothing is sent or taken until there is." : "The Workspace stays.";
    return `The trial has ended. ${end}${ownerTold ? "" : " Its Owner could not be sent a message: please tell them yourself."}`;
  });
}

/** Gives a running trial more days. */
export async function extendTrial(workspaceId: string, days: string): Promise<Result> {
  return run(async (a) => { const { endsAt } = await workspaces.extendTrial(a, String(workspaceId ?? ""), String(days ?? "")); return `The trial now ends on ${endsAt.slice(0, 10)}.`; });
}
