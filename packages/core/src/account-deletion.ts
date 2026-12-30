// Deleting your account: plan, ask, confirm and keep (spec 0071 ticket 2; GLOSSARY: Deleted person). "Account" here is a
// person's sign-in and details, never a Workspace. The core decides which way a deletion goes and what happens to each
// Workspace, never the browser, and decides again when the deletion runs (a later ticket). A person who owns a Workspace
// cannot be deleted until they hand it over (Transfer ownership) or delete it: there is no automatic succession (owner,
// 3 December 2026, spec 0084 decision 19). Everyone else is removed from their Workspaces and erased (`erasePerson`).
// The request is confirmed by a code emailed to the person's address; only they can ask, no Admin and no key.
// Security: the code is stored only as a hash, expires, and ends after a few wrong tries; the table is service role only.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { db } from "./db";
import { isInstallationAdminOrThrow, serverAdminAddresses, endOperationsExemptions } from "./installation-admins";
import { erasePerson } from "./erase-person";
import { practiceWorkspaceIdOf, removePracticeWorkspaceForErasure } from "./practice-workspace";
import { removeMember } from "./handover";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { ServerFault } from "./server-fault";
import { splitOwned, storedPlan, tellOthers, whyBlockedCoOwned, whyWorkspacesStay } from "./account-and-workspaces-deletion";
import { whyWorkspaceStays } from "./workspace-deletion-request";
import { deleteWorkspaceWith } from "./unused-workspaces";
import { keepAddressForLastEmail, mailDeletionConfirmed, mailDeletionRefused, noticeErased, sendDeletionReminders, sendLastEmails } from "./account-deletion-mail";

/** Days a deletion waits when a Workspace is shared; the account works and can be kept meanwhile. */
export const DELETION_WAIT_DAYS = 7;
/** Minutes the emailed code works. */
export const DELETION_CODE_MINUTES = 30;
/** Wrong codes that end a request. */
export const DELETION_CODE_TRIES = 5;
/** Seconds before another code may be asked for. */
const CODE_GAP_SECONDS = 60;
/** Codes one person may ask for in a day. */
export const DELETION_CODES_PER_DAY = 5;
/** Minutes a started run holds the request, so two runs at once do not both erase. */
const RUN_LEASE_MINUTES = 10;

const FAILED = "Ziffr could not do that. Try again.";
const codeHash = (personId: string, code: string) => createHash("sha256").update(`ziffr-delete-account:${personId}:${code}`).digest("hex");

/** What happens to one of the person's Workspaces. */
export type PlannedWorkspace = {
  workspaceId: string;
  name: string;
  role: "owner" | "admin" | "member" | "guest";
  /** Another Owner, Admin or Member is there too (Guests, Contacts, Feeds, invitations and View Links do not count). */
  shared: boolean;
};

/** The plan the page shows before anything is asked. */
export type AccountDeletionPlan = {
  /** Null when it cannot go ahead (`blocked` says why). */
  path: "now" | "later" | null;
  waitDays: number;
  /** Workspaces they own: each must be handed over ("transfer") or deleted ("delete") first. */
  owned: PlannedWorkspace[];
  /** Workspaces they leave when they are erased, with what they are in each. */
  leaving: PlannedWorkspace[];
  /** Plain words when it cannot go ahead. */
  blocked: string | null;
  /** Organisations that would be left with Workspaces and no Organisation Admin: each needs another Admin first. */
  onlyAdminOf: { organisationId: string; name: string }[];
};

/** What an Organisation Admin is told when they are the last one of an Organisation that still has Workspaces. */
export const onlyOrganisationAdminWords = (orgs: { name: string }[]): string =>
  `You are the only Organisation Admin of ${orgs.map((o) => `"${o.name}"`).join(", ")}, which still has Workspaces. Make someone else an Organisation Admin first.`;

function personOnly(actor: Actor): string {
  // Only the person themself, signed in: never a key, never someone else's id.
  if (!actor?.personId || actor.key) throw new Forbidden("Only you can delete your account.");
  return actor.personId;
}

/** The only Installation Admin of an Installation other people use is refused: they name another first. Every read fails
 * closed: a "no" made up from an error would let the deletion go on. */
async function onlyAdminOthersUse(personId: string): Promise<boolean> {
  if (!(await isInstallationAdminOrThrow({ personId }))) return false;
  const { data: me, error: e1 } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  if (e1) throw new ServerFault(FAILED);
  const mine = ((me?.email as string | null) ?? "").toLowerCase();
  if (serverAdminAddresses().some((a) => a !== mine)) return false;
  const { count: admins, error: e2 } = await db().from("installation_admins").select("person_id", { count: "exact", head: true }).neq("person_id", personId);
  if (e2) throw new ServerFault(FAILED);
  if ((admins ?? 0) > 0) return false;
  const { count: others, error: e3 } = await db().from("profiles").select("id", { count: "exact", head: true }).neq("id", personId).not("auth_user_id", "is", null).is("made_up_in", null);
  if (e3) throw new ServerFault(FAILED);
  return (others ?? 0) > 0;
}

/** What deleting the acting person's account would do: which way it goes, and what happens to each Workspace. Reads only
 * their own Memberships and the Workspace names they already see. Refused in the demo. */
export async function planAccountDeletion(actor: Actor): Promise<AccountDeletionPlan> {
  refuseInDemo(actor);
  return planFor(personOnly(actor));
}

/** The plan for one person: the same rules for the page and for the job that runs the deletion, which decides again. */
export async function planFor(personId: string): Promise<AccountDeletionPlan> {
  const { data: mine, error } = await db().from("memberships").select("workspace_id, role, workspaces(name)").eq("user_id", personId);
  if (error) throw new ServerFault(FAILED);
  // The person's own Practice Workspace is deleted with the account and never blocks it ("you own a Workspace").
  const practice = await practiceWorkspaceIdOf(personId);
  const ids = (mine ?? []).map((m) => m.workspace_id as string).filter((id) => id !== practice);
  const sharedIn = new Set<string>();
  if (ids.length) {
    const { data: others, error: e2 } = await db().from("memberships").select("workspace_id").in("workspace_id", ids).neq("user_id", personId).in("role", ["owner", "admin", "member"]);
    if (e2) throw new ServerFault(FAILED);
    for (const o of others ?? []) sharedIn.add(o.workspace_id as string);
  }
  const rows: PlannedWorkspace[] = (mine ?? []).filter((m) => m.workspace_id !== practice).map((m) => {
    const w = m.workspaces as unknown as { name: string } | { name: string }[] | null;
    const role = m.role as PlannedWorkspace["role"];
    // Shared only when the person is themself an Owner, Admin or Member there and someone else is too.
    return { workspaceId: m.workspace_id as string, name: (Array.isArray(w) ? w[0]?.name : w?.name) ?? "A Workspace", role, shared: role !== "guest" && sharedIn.has(m.workspace_id as string) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const owned = rows.filter((r) => r.role === "owner");
  const { data: alone, error: e3 } = await db().rpc("organisations_left_without_admin", { p_person: personId });
  if (e3) throw new ServerFault(FAILED);
  const onlyAdminOf = ((alone ?? []) as { organisation_id: string; name: string }[]).map((o) => ({ organisationId: o.organisation_id, name: o.name }));
  const base = { waitDays: DELETION_WAIT_DAYS, owned, leaving: rows.filter((r) => r.role !== "owner"), onlyAdminOf };
  if (await onlyAdminOthersUse(personId)) return { ...base, path: null, blocked: "You are the only Installation Admin and other people use this Installation. Add another Installation Admin first." };
  if (owned.length) return { ...base, path: null, blocked: "You own a Workspace. Make someone else its Owner or delete it first." };
  if (onlyAdminOf.length) return { ...base, path: null, blocked: onlyOrganisationAdminWords(onlyAdminOf) };
  return { ...base, path: rows.some((r) => r.shared) ? "later" : "now", blocked: null };
}

/** Emails the person a code to confirm they want their account deleted. At most one per minute; the earlier code ends.
 * Needs email to be set up, since the code is the proof that the person themself asks. */
export async function requestAccountDeletion(actor: Actor, transport?: MailTransport): Promise<void> {
  const personId = personOnly(actor);
  const plan = await planAccountDeletion(actor);
  if (plan.blocked) throw new Refused(plan.blocked);
  if (!(await mailOn())) throw new Refused("Email is not set up here, so Ziffr cannot send you a code. Ask whoever runs this Installation.");
  const { data: who } = await db().from("profiles").select("email, auth_user_id").eq("id", personId).maybeSingle();
  const address = (who?.email as string | null) ?? null;
  if (!address || !who?.auth_user_id) throw new Refused("Ziffr has no address to send the code to.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  const fresh = {
    asked_at: now.toISOString(), code_hash: codeHash(personId, code),
    code_expires_at: new Date(now.getTime() + DELETION_CODE_MINUTES * 60_000).toISOString(), tries: 0,
  };
  const { data: last } = await db().from("account_deletions").select("asked_at, confirmed_at, codes_sent, codes_since").eq("person_id", personId).maybeSingle();
  if (last?.confirmed_at) throw new Refused("Your account is already waiting to be deleted. Keep it first if you changed your mind.");
  const JUST_SENT = "A code was just sent. Wait a minute before asking for another.";
  if (!last) {
    // A second request at the same moment hits the primary key, and is refused like one inside the minute.
    const { error } = await db().from("account_deletions").insert({ person_id: personId, ...fresh, codes_sent: 1, codes_since: now.toISOString() });
    if (error) throw error.code === "23505" ? new Refused(JUST_SENT) : new ServerFault(FAILED);
  } else {
    const dayOver = now.getTime() - new Date(last.codes_since as string).getTime() >= 86_400_000;
    if (!dayOver && (last.codes_sent as number) >= DELETION_CODES_PER_DAY) throw new Refused("Too many codes today. Try again tomorrow.");
    // The minute is claimed in the update itself (only a row asked for before the gap, and still as read, is changed), so two
    // requests at once cannot both send a code.
    const { data: claimed, error } = await db().from("account_deletions")
      .update({ ...fresh, codes_sent: dayOver ? 1 : (last.codes_sent as number) + 1, codes_since: dayOver ? now.toISOString() : last.codes_since })
      .eq("person_id", personId).is("confirmed_at", null).eq("asked_at", last.asked_at as string)
      .lt("asked_at", new Date(now.getTime() - CODE_GAP_SECONDS * 1000).toISOString()).select("person_id");
    if (error) throw new ServerFault(FAILED);
    if (!claimed?.length) throw new Refused(JUST_SENT);
  }
  try {
    await sendMail({ to: address, subject: "Your code to delete your Ziffr account", text: `Your code is ${code}. It works for ${DELETION_CODE_MINUTES} minutes.\n\nType it where you asked to delete your account. If this was not you, ignore this email: nothing is deleted without the code.`, evenIfBlocked: true }, null, transport);
  } catch {
    // The row stays, so the day's count does; the code that was never delivered ends.
    await db().from("account_deletions").update({ code_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", personId).is("confirmed_at", null);
    throw new Refused("The code could not be sent. Try again later.");
  }
}

/** Confirms with the emailed code. The core decides the way again: "now" deletes as soon as the job runs, "later" seven
 * days from today. Returns the way and the day. A wrong code spends a try; too many end the request. */
export async function confirmAccountDeletion(actor: Actor, typed: string, transport?: MailTransport): Promise<{ path: "now" | "later"; runAt: string }> {
  const personId = personOnly(actor);
  const plan = await planAccountDeletion(actor);
  if (plan.blocked || !plan.path) throw new Refused(plan.blocked ?? FAILED);
  const { data: row } = await db().from("account_deletions").select("code_hash, code_expires_at, tries, confirmed_at").eq("person_id", personId).maybeSingle();
  if (!row || row.confirmed_at) throw new Refused("Ask for a code first.");
  if (row.tries >= DELETION_CODE_TRIES || new Date(row.code_expires_at as string).getTime() < Date.now()) {
    // The row stays (it holds the day's count of codes); the code is no use, and a new one replaces it.
    throw new Refused("That code has ended. Ask for a new one.");
  }
  // Spend the try first, on the value read and on the code it belongs to, so two guesses at once cannot both count as one
  // and a code sent just now is never checked against an old hash.
  const { data: spent, error } = await db().from("account_deletions").update({ tries: row.tries + 1 }).eq("person_id", personId).eq("tries", row.tries).eq("code_hash", row.code_hash as string).is("confirmed_at", null).select("person_id");
  if (error) throw new ServerFault(FAILED);
  if (!spent?.length) throw new Refused("Try again.");
  const given = Buffer.from(codeHash(personId, String(typed ?? "").replace(/\D/g, "").slice(0, 6)));
  const real = Buffer.from(row.code_hash as string);
  if (given.length !== real.length || !timingSafeEqual(given, real)) throw new Refused("That code is not right.");
  const runAt = new Date(Date.now() + (plan.path === "later" ? DELETION_WAIT_DAYS * 86_400_000 : 0)).toISOString();
  const { data: done, error: e2 } = await db().from("account_deletions").update({ path: plan.path, confirmed_at: new Date().toISOString(), run_at: runAt, refused: null, reminder_sent_at: null, requested_by_admin: false, mode: "account_only", plan_workspace_ids: [], reason: null, run_done: {} }).eq("person_id", personId).eq("code_hash", row.code_hash as string).is("confirmed_at", null).select("person_id");
  if (e2 || !done?.length) throw new ServerFault(FAILED);
  // The email says the day and how to keep the account; if it cannot go, the request stands (every page shows the day).
  await mailDeletionConfirmed(personId, runAt, plan.path, transport);
  return { path: plan.path, runAt };
}

/** The day the acting person's account will be deleted, or null when nothing waits. Only their own. */
export async function myAccountDeletion(actor: Actor): Promise<{ runAt: string; path: "now" | "later" } | null> {
  if (!actor?.personId || actor.key) return null;
  const { data } = await db().from("account_deletions").select("run_at, path").eq("person_id", actor.personId).not("confirmed_at", "is", null).maybeSingle();
  return data ? { runAt: data.run_at as string, path: data.path as "now" | "later" } : null;
}

/** Keeps the account: ends a waiting deletion. Needs only the signed-in session. Nothing to keep is not an error. While the
 * job holds the request (it signs people out and removes them from Workspaces) it cannot be kept: saying "stays" then
 * would be untrue, so it is refused plainly. */
export async function keepMyAccount(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  const personId = personOnly(actor);
  // The row stays: it holds the day's count of codes, so asking, keeping and asking again cannot flood codes. Only the
  // confirmation and the code end. The update itself checks that no run holds the lease, so a run claimed in between
  // cannot be cancelled by it (the job re-checks too, see `stillConfirmed`).
  const attempt = async () => {
    const lapsed = new Date(Date.now() - RUN_LEASE_MINUTES * 60_000).toISOString();
    const cleared = { confirmed_at: null, path: null, run_at: null, run_started_at: null, refused: null, requested_by_admin: false, mode: "account_only", plan_workspace_ids: [], reason: null, run_done: {}, code_expires_at: new Date(Date.now() - 1000).toISOString() };
    // First the one an Installation Admin asked for: the update itself says it was that one, so its audit line is exact.
    const { data: asked, error: e0 } = await db().from("account_deletions").update(cleared)
      .eq("person_id", personId).eq("requested_by_admin", true).not("confirmed_at", "is", null).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("person_id");
    if (e0) throw new ServerFault(FAILED);
    if (asked?.length) { await auditIds("account_deletion.admin_request_kept", personId); return true; }
    const { data, error } = await db().from("account_deletions").update(cleared)
      .eq("person_id", personId).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("person_id");
    if (error) throw new ServerFault(FAILED);
    return !!data?.length;
  };
  // The Workspaces that were closing for this request, read before it is cleared, so their people can be told it was kept.
  const closing = await storedPlan(personId).catch(() => []);
  if (await attempt()) { if (closing.length) await tellOthers(personId, closing, { cancelled: true }); return; }
  // A run may have ended between the update and the read below, so ask once more before refusing.
  const { data: row, error: e2 } = await db().from("account_deletions").select("confirmed_at").eq("person_id", personId).maybeSingle();
  if (!e2 && row?.confirmed_at && (await attempt())) { if (closing.length) await tellOthers(personId, closing, { cancelled: true }); return; }
  if (e2) throw new ServerFault(FAILED);
  if (row?.confirmed_at) throw new Refused("Your account is already being deleted and cannot be kept.");
}

/** What one run of the job did. */
export type DeletionRun = "erased" | "refused" | "failed" | "busy" | "postponed" | "none";

/** One line in the Installation's audit: the kind and the ids, never a name or an address. */
async function auditIds(kind: string, personId: string): Promise<void> {
  const { error } = await db().from("installation_audit_events").insert({ actor_id: personId.slice(0, 64), actor_name: "Ziffr", kind, subject: personId });
  if (error) console.error(`Installation audit: could not record ${kind}`);
}

/** Still confirmed (not kept meanwhile)? Atomic with renewing the lease: one conditional update, so a Keep that lands after
 * it is refused by the lease and one that landed before makes this answer no. Called before each removal and before erasing. */
async function stillConfirmed(personId: string, lease: RunLease): Promise<boolean> {
  // Only the run that holds the lease it wrote, for the confirmation it claimed, may renew it: a run that stalled past the
  // lease and lost it to another matches nothing and must neither erase nor clear the other's lease.
  const next = new Date().toISOString();
  const { data, error } = await db().from("account_deletions").update({ run_started_at: next }).eq("person_id", personId).eq("confirmed_at", lease.confirmedAt).eq("run_started_at", lease.mine).select("person_id");
  if (error) throw new ServerFault(FAILED);
  if (data?.length) lease.mine = next;
  return !!data?.length;
}

/** The lease one run holds: the value it wrote at claim time and the confirmation it claimed. */
type RunLease = { mine: string; confirmedAt: string };

/** The longest-standing unblocked Owner of a Workspace besides the person: who takes over what they leave. Null when there is none. */
async function takingOver(workspaceId: string, personId: string): Promise<string | null> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").neq("user_id", personId).order("created_at");
  if (error) throw new ServerFault(FAILED);
  // An Owner who is not blocked is preferred: a blocked one cannot act, and the Workspace would be left to them alone.
  for (const o of data ?? []) {
    const { data: blocked, error: eb } = await db().rpc("person_blocked_in", { p_person: o.user_id as string, p_workspace: workspaceId });
    if (eb) throw new ServerFault(FAILED);
    if (blocked !== true) return o.user_id as string;
  }
  return null;
}

/**
 * Runs one confirmed deletion (spec 0071). It decides again, as the plan does: a person who owns a Workspace is never
 * erased (no automatic succession, spec 0084 decision 19), so the request ends with its reason recorded and nothing is
 * erased. Otherwise it signs them out everywhere, removes them from each Workspace through the hand-over of removing a
 * member, and calls `erasePerson`. Each step can run twice; a failed run is retried by the next one (the request stays),
 * and the audit line names ids only. Called by the job; it is never reachable by a person or a key.
 */
export async function runAccountDeletion(personId: string): Promise<DeletionRun> {
  const { data: row, error } = await db().from("account_deletions").select("person_id").eq("person_id", personId).not("confirmed_at", "is", null).maybeSingle();
  if (error) throw new ServerFault(FAILED);
  if (!row) return "none";
  // One run at a time: the lease is claimed in the update itself.
  const now = Date.now();
  const lapsed = new Date(now - RUN_LEASE_MINUTES * 60_000).toISOString();
  const { data: claimed, error: e1 } = await db().from("account_deletions").update({ run_started_at: new Date(now).toISOString() })
    .eq("person_id", personId).not("confirmed_at", "is", null).lte("run_at", new Date(now).toISOString()).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("person_id, confirmed_at, path, requested_by_admin, mode, plan_workspace_ids, run_done");
  if (e1) throw new ServerFault(FAILED);
  if (!claimed?.length) return "busy";
  const lease: RunLease = { mine: new Date(now).toISOString(), confirmedAt: claimed[0].confirmed_at as string };
  // What this run has already done to the person, so a later stop tells them the truth (spec 0071 follow-up #1948).
  // A retry starts from what the earlier runs recorded on the request (#2986): a first Workspace may already be gone.
  const before = (claimed[0].run_done ?? {}) as { signedOut?: boolean; removedFrom?: number; deleted?: number };
  const done = { signedOut: before.signedOut === true, removedFrom: Number(before.removedFrom) || 0, deleted: Number(before.deleted) || 0 };
  // Counts only, never a name; best effort, as it only words a mail. Only for the lease this run holds.
  const remember = async () => { await db().from("account_deletions").update({ run_done: done }).eq("person_id", personId).eq("confirmed_at", lease.confirmedAt).eq("run_started_at", lease.mine); };
  const stop = async (why: "owns_workspace" | "only_admin" | "organisation_admin" | "failed", ends: boolean): Promise<DeletionRun> => {
    // A refusal ends the confirmation (nothing is erased and the job does not come back); a failure keeps it for the next run.
    // Only with the lease this run holds and for the confirmation it claimed: a lost lease, or a request kept meanwhile,
    // changes nothing and says nothing.
    // The people of Workspaces that were to go with the account are told nothing was (more) deleted: read before the plan is cleared.
    const closing = ends && claimed[0].mode === "account_and_workspaces" ? await storedPlan(personId).catch(() => []) : [];
    const { data: changed, error: es } = await db().from("account_deletions").update(ends ? { refused: why, path: null, confirmed_at: null, run_at: null, run_started_at: null, mode: "account_only", plan_workspace_ids: [], reason: null, run_done: {} } : { refused: why, run_started_at: null })
      .eq("person_id", personId).eq("confirmed_at", lease.confirmedAt).eq("run_started_at", lease.mine).select("person_id");
    if (es) throw new ServerFault(FAILED);
    if (!changed?.length) return "none";
    await auditIds(`account_deletion.${why === "failed" ? "failed" : "refused"}`, personId);
    // The person is told when the job refuses; a failure is retried and says nothing yet.
    if (closing.length) await tellOthers(personId, closing, { cancelled: true, deletedSoFar: done.deleted > 0 }).catch(() => 0);
    if (why !== "failed") await mailDeletionRefused(personId, why, undefined, done, !!claimed[0].requested_by_admin);
    return why === "failed" ? "failed" : "refused";
  };
  try {
    const plan = await planFor(personId);
    // "Delete account and its Workspaces" (#2946): the Workspaces only this person owns, and only those in the plan stored
    // with the request, go with the account. One that has another Owner now is only left; a sole-owned one that is not in
    // the plan (they became its Owner since) stops the run, as ever.
    const withWorkspaces = !!claimed[0].requested_by_admin && claimed[0].mode === "account_and_workspaces";
    const planned = new Set((claimed[0].plan_workspace_ids as string[] | null) ?? []);
    const split = withWorkspaces ? await splitOwned(personId) : { sole: [], coOwned: [], blockedCoOwned: [] };
    // A block that appeared since the request: a co-owned Workspace is never deleted and cannot be left to a blocked Owner.
    // Stops before sign-out, nothing deleted; the request ends and the members are told that nothing was deleted.
    if (whyBlockedCoOwned(split.blockedCoOwned)) return await stop("owns_workspace", true);
    if (plan.owned.length && !(withWorkspaces && split.sole.every((w) => planned.has(w.workspaceId)))) return await stop("owns_workspace", true);
    // Asked of the plan itself: owning Workspaces is named first there, and going with the account does not end this block.
    if (plan.onlyAdminOf.length) return await stop("organisation_admin", true);
    if (plan.blocked && !(withWorkspaces && plan.owned.length && plan.blocked.startsWith("You own a Workspace"))) return await stop("only_admin", true);
    // An Installation Admin's request is never run on another Installation Admin: they became one since it was made.
    if (claimed[0].requested_by_admin && (await isInstallationAdminOrThrow({ personId }))) return await stop("only_admin", true);
    // Decided again at run time (spec 0071): confirmed as "now", but a shared Workspace came since, so the wait applies. The
    // day moves out, the person is told, and nothing is removed.
    if (claimed[0].path === "now" && plan.path === "later") {
      const runAt = new Date(Date.now() + DELETION_WAIT_DAYS * 86_400_000).toISOString();
      const { data: moved, error: em } = await db().from("account_deletions").update({ path: "later", run_at: runAt, run_started_at: null, reminder_sent_at: null })
        .eq("person_id", personId).eq("confirmed_at", lease.confirmedAt).eq("run_started_at", lease.mine).select("person_id");
      if (em) throw new ServerFault(FAILED);
      if (!moved?.length) return "none";
      await mailDeletionConfirmed(personId, runAt, "later", undefined, !!claimed[0].requested_by_admin, true);
      return "postponed";
    }
    // Read again before anything is done to the person, so a promotion since the plan stops the run while nothing has
    // happened yet: their Owner roles, and below, for a request an Admin made, whether they are an Installation Admin now
    // (the removal below still refuses an Owner inside the database's own row lock).
    const practiceId = await practiceWorkspaceIdOf(personId);
    let ownedNow = db().from("memberships").select("workspace_id").eq("user_id", personId).eq("role", "owner");
    if (practiceId) ownedNow = ownedNow.neq("workspace_id", practiceId);
    const { data: nowOwned, error: eo } = await ownedNow.limit(1);
    if (eo) throw new ServerFault(FAILED);
    if (nowOwned?.length && !withWorkspaces) return await stop("owns_workspace", true);
    // Before anything is done to the person: a Workspace that cannot go (a plan came since, the demo...) ends the request now.
    // The Workspaces are looked at as one set (a plan's Workspaces cannot go one by one), as at the request.
    if (withWorkspaces && (await whyWorkspacesStay(split.sole))) return await stop("owns_workspace", true);
    // A block that landed since the check above is read again right before sign-out (#2986): a Workspace that would be left to
    // a blocked Owner alone ends the request now, and one with nobody to take over fails here, not after the person is signed out.
    if (withWorkspaces) {
      const again = await splitOwned(personId);
      if (whyBlockedCoOwned(again.blockedCoOwned)) return await stop("owns_workspace", true);
      for (const w of again.coOwned) if (!(await takingOver(w.workspaceId, personId))) return await stop("owns_workspace", true);
    }
    if (claimed[0].requested_by_admin && (await isInstallationAdminOrThrow({ personId }))) return await stop("only_admin", true);
    // Asked once more just before signing them out: since the plan was read, the other Admin may have left or been blocked, and
    // the database would refuse only after they were already half removed.
    const { data: stillLast, error: lastError } = await db().rpc("organisations_left_without_admin", { p_person: personId });
    if (lastError) throw new ServerFault(FAILED);
    if (((stillLast ?? []) as unknown[]).length) return await stop("organisation_admin", true);
    const { data: who, error: whoFailed } = await db().from("profiles").select("auth_user_id").eq("id", personId).maybeSingle();
    if (whoFailed) throw new ServerFault(FAILED);
    if (who?.auth_user_id) {
      const { error: out } = await db().rpc("sign_out_everywhere", { p_user: who.auth_user_id as string });
      if (out) throw new ServerFault(FAILED);
      done.signedOut = true;
      await remember();
    }
    if (withWorkspaces) {
      // A Workspace with another Owner (a new one came, or it was never sole) is only left, handed to that Owner.
      const leave = async (w: { workspaceId: string }) => {
        const successor = await takingOver(w.workspaceId, personId);
        if (!successor) throw new ServerFault(FAILED);
        await removeMember({ personId: successor, workspaceId: w.workspaceId, role: "owner" }, personId, successor);
        done.removedFrom++;
        await remember();
      };
      for (const w of split.sole) {
        if (!(await stillConfirmed(personId, lease))) return "none";
        // A paid plan that came since is never touched: the request ends and the person is told.
        if (await whyWorkspaceStays(w.workspaceId)) return await stop("owns_workspace", true);
        // The database checks again, under the Workspace's lock, that no other Owner has joined since.
        const gone = await deleteWorkspaceWith(w.workspaceId, () => db().rpc("delete_workspace_now_if_sole", { p_workspace: w.workspaceId, p_person: personId }), true);
        if (gone) { done.deleted++; await remember(); continue; }
        // Not deleted: another Owner joined meanwhile (then it is only left), or it cannot go (a plan, closed by an admin): stop.
        if ((await splitOwned(personId)).coOwned.some((c) => c.workspaceId === w.workspaceId)) { await leave(w); continue; }
        return await stop("owns_workspace", true);
      }
      for (const w of split.coOwned) {
        if (!(await stillConfirmed(personId, lease))) return "none";
        await leave(w);
      }
      await auditIds(`account_deletion.workspaces_deleted_${done.deleted}`, personId); // the count only, never a name
    }
    for (const w of plan.leaving) {
      // Kept meanwhile (the lease had lapsed): stop and leave things as they are; the request no longer exists.
      if (!(await stillConfirmed(personId, lease))) return "none";
      // The plan was read a moment ago: if they became an Owner here since, they are not removed and not erased.
      const { data: nowRole, error: er } = await db().from("memberships").select("role").eq("workspace_id", w.workspaceId).eq("user_id", personId).maybeSingle();
      if (er) throw new ServerFault(FAILED);
      if (!nowRole) continue; // already out of this Workspace: nothing to remove
      if (nowRole.role === "owner") return await stop("owns_workspace", true);
      const successor = await takingOver(w.workspaceId, personId);
      if (!successor) throw new ServerFault(FAILED);
      // The successor acts as an Admin, never as an Owner: the hand-over then refuses, inside its own row lock, to remove
      // someone who became an Owner after the re-read above (a promotion in between changes nothing).
      try {
        await removeMember({ personId: successor, workspaceId: w.workspaceId, role: "admin" }, personId, successor);
      } catch (e) {
        // Only the database's own Owner refusal means "owns a Workspace"; any other Forbidden is a failure to retry.
        if (e instanceof Forbidden && /Only Owners remove an Owner/.test(e.message)) return await stop("owns_workspace", true);
        throw e;
      }
      done.removedFrom++;
      await remember();
    }
    if (!(await stillConfirmed(personId, lease))) return "none";
    // The person's own Practice Workspace goes first, its ways to send to themself switched off, then the person is erased.
    await removePracticeWorkspaceForErasure(personId);
    // The address goes with the person, so it is kept sealed for the last email first (nothing is kept without email).
    const notice = await keepAddressForLastEmail(personId);
    // The scan for unmatched intake can be long: each page renews the lease, and a lost lease stops the run.
    await erasePerson({ personId }, { stillMine: async () => { if (!(await stillConfirmed(personId, lease))) throw new ServerFault(FAILED); } });
    // Their Installation Admin role went with them.
    await endOperationsExemptions();
    await noticeErased(notice).catch(() => {}); // the person is erased already: a failed last note is not a failed run
  } catch {
    return await stop("failed", false);
  }
  await auditIds("account_deletion.done", personId);
  return "erased";
}

/** The job: runs every confirmed deletion whose day has come, one after another. Answers only the counts. */
export async function runDueAccountDeletions(): Promise<Record<DeletionRun, number>> {
  const counts: Record<DeletionRun, number> = { erased: 0, refused: 0, failed: 0, busy: 0, postponed: 0, none: 0 };
  // The reminders a day before; they cannot fail the deletions.
  await sendDeletionReminders().catch(() => 0);
  const { data, error } = await db().from("account_deletions").select("person_id").not("confirmed_at", "is", null).lte("run_at", new Date().toISOString()).order("refused", { ascending: true, nullsFirst: true }).order("run_at", { ascending: true }).limit(50);
  if (error) throw new ServerFault(FAILED);
  for (const r of data ?? []) counts[await runAccountDeletion(r.person_id as string).catch(() => "failed" as const)]++;
  // The last emails, of this run and of earlier ones that could not be sent.
  await sendLastEmails().catch(() => 0);
  return counts;
}
