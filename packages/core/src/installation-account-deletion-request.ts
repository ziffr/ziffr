// An Installation Admin asks to delete a person's account (spec 0084 ticket B11; spec 0071; GLOSSARY: Deleted person,
// Installation Admin). It is the person's own request on the same rules and the same job (account-deletion.ts): seven days
// that nothing shortens, the person emailed at once and the day before, Keep my account cancels it, and the job decides
// again on the day. There is no second deletion path here: this only writes the request row the person's own confirmation
// writes, with a flag that an Installation Admin made it. Account facts only; no Workspace's content is read.
// Security: only an Installation Admin (the page's list or the server's); refused for any Installation Admin and for
// yourself; the address typed must be the person's own; fails closed when the person cannot be told or the audit line cannot
// be written (the request is then taken back).
import { createHash, randomBytes } from "node:crypto";
import { DELETION_WAIT_DAYS, planFor, runAccountDeletion } from "./account-deletion";
import { mailDeletionConfirmed } from "./account-deletion-mail";
import { Refused } from "./actor";
import { ServerFault } from "./server-fault";
import { personBlocked } from "./user-block";
import { db } from "./db";
import { actingAdmin, recordInstallationEvent, recordInstallationEventStrict, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { mailOn, type MailTransport } from "./mail";
import { splitOwned, tellOthers, whyBlockedCoOwned, whyWorkspacesStay, workspaceFacts, type DeletionMode } from "./account-and-workspaces-deletion";

/** The longest reason an Installation Admin may record. */
export const DELETION_REASON_MAX = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED = "That did not work. Try again.";

/** Requests one Installation Admin may make in an hour: the typed address stops a slip, this stops a flood. */
export const ACCOUNT_DELETION_REQUESTS_PER_HOUR = 10;

/** Asks to delete a User's account (by their sign-in id), after the admin typed the User's address. The day is always seven
 * days away, never sooner; the person is emailed and may choose Keep my account. Refused for any Installation Admin, for
 * yourself, for a person who owns a Workspace (they hand it over or delete it first), and when the person cannot be told by
 * email. Audited by id. */
export async function requestUserAccountDeletion(actor: InstallationActor, userId: unknown, typedAddress: unknown, transport?: MailTransport, options: { mode?: unknown; reason?: unknown; workspacesChecked?: unknown; immediately?: unknown; confirmedWorkspaceIds?: unknown } = {}): Promise<{ runAt: string; mode: DeletionMode; workspaces: number; immediately: boolean }> {
  await actingAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Refused("There is no such User any more.");
  const { data: person, error } = await db().from("profiles").select("id, email, contact_workspace, made_up_in").eq("auth_user_id", userId).maybeSingle();
  if (error) throw new Error(FAILED);
  if (!person || person.contact_workspace || person.made_up_in) throw new Refused("There is no such User any more.");
  const personId = String(person.id);
  if (personId === actor.personId) throw new Refused("Delete your own account from your account page.");
  const address = String(person.email ?? "");
  if (!address) throw new Refused("This person has no email address, so they cannot be told. Nothing was requested.");
  if (serverAdminAddresses().includes(address.toLowerCase())) throw new Refused("The server names this person an Installation Admin. Change the server's settings first.");
  const { data: isAdmin, error: adminUnread } = await db().from("installation_admins").select("person_id").eq("person_id", personId).maybeSingle();
  if (adminUnread) throw new Error(FAILED);
  if (isAdmin) throw new Refused("This person is an Installation Admin. Remove them as Installation Admin first.");
  if (typeof typedAddress !== "string" || typedAddress.length > 320 || typedAddress.trim().toLowerCase() !== address.toLowerCase()) throw new Refused("Type the User's email address exactly to confirm.");
  // "Delete now" skips the seven days (an abuse or legal case): the person gets no chance to Keep my account, so no email
  // is needed and a blocked person is fine. It always needs a reason and the ticked box, and is audited as its own kind.
  const immediately = options.immediately === true;
  // A blocked person cannot sign in to press Keep my account, so nothing is requested for them (unblock first).
  if (!immediately && await personBlocked(personId)) throw new Refused("This person is blocked and cannot sign in to keep their account. Unblock them first. Nothing was requested.");
  const mode: DeletionMode = options.mode === "account_and_workspaces" ? "account_and_workspaces" : "account_only";
  // The reason of "Delete account and its Workspaces" is recorded with the request (words only, never read by the job).
  const reason = typeof options.reason === "string" ? options.reason.trim() : "";
  if (mode === "account_and_workspaces" || immediately) {
    if (reason.length < 3 || reason.length > DELETION_REASON_MAX) throw new Refused(`Say why, in 3 to ${DELETION_REASON_MAX} letters. It is kept with the request while it runs.`);
    if (options.workspacesChecked !== true) throw new Refused(immediately ? "Tick the box to confirm that this is deleted at once and cannot be undone." : "Tick the box to confirm that these Workspaces are deleted too.");
  }
  const plan = await planFor(personId);
  // Not even with the Workspaces: what is left of the Organisation still needs an Admin.
  if (plan.onlyAdminOf.length) throw new Refused(`This person is the only Organisation Admin of ${plan.onlyAdminOf.map((o) => `"${o.name}"`).join(", ")}, which still has Workspaces. Another Admin is named first. ${await personBlocked(personId) ? "Name one under Organisations they administer on this page" : "They name one themselves, on Your profile or Download my data. If they cannot sign in, block them, then name one on this page"}; nothing was requested.`);
  const split = mode === "account_and_workspaces" ? await splitOwned(personId) : { sole: [], coOwned: [], blockedCoOwned: [] };
  // "Delete account and its Workspaces" accepts exactly the refusal for owning Workspaces; every other block stays.
  const onlyOwns = mode === "account_and_workspaces" && plan.owned.length > 0 && !!plan.blocked?.startsWith("You own a Workspace");
  if (plan.owned.length && !onlyOwns) throw new Refused(`This person owns ${plan.owned.map((w) => `"${w.name}"`).join(", ")}. They hand it over to another Owner or delete it first; until then no deletion can be requested.`);
  if (plan.blocked && !onlyOwns) throw new Refused("This person cannot be deleted now.");
  // Deleting now is irreversible, so the Workspaces the admin saw and ticked must be exactly the ones that go (reload if not).
  if (immediately) {
    const confirmed = Array.isArray(options.confirmedWorkspaceIds) ? options.confirmedWorkspaceIds.map(String).sort() : [];
    const current = split.sole.map((w) => w.workspaceId).sort();
    if (confirmed.length !== current.length || confirmed.some((id, i) => id !== current[i])) throw new Refused("The Workspaces this person owns changed since you opened the page. Reload it, check the list and try again. Nothing was deleted.");
  }
  const blockedCo = whyBlockedCoOwned(split.blockedCoOwned);
  if (blockedCo) throw new Refused(`${blockedCo} Nothing was requested.`);
  const stays = await whyWorkspacesStay(split.sole);
  if (stays) throw new Refused(`${stays} Nothing was requested and nothing about billing was changed.`);
  if (!immediately && !(await mailOn())) throw new Refused("Email is not set up here, so the person cannot be told. Nothing was requested.");
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count, error: counted } = await db().from("installation_audit_events").select("id", { count: "exact", head: true }).eq("actor_id", actor.personId.slice(0, 64)).eq("kind", "user.deletion_requested").gte("at", since);
  if (counted) throw new Error(FAILED);
  if ((count ?? 0) >= ACCOUNT_DELETION_REQUESTS_PER_HOUR) throw new Refused(`At most ${ACCOUNT_DELETION_REQUESTS_PER_HOUR} requests an hour. Try again later.`);

  const now = new Date();
  // Even "Delete now" starts with the usual day: the audit lines are written first, and only then is it made due (below).
  const runAt = new Date(now.getTime() + DELETION_WAIT_DAYS * 86_400_000).toISOString();
  // No code is ever emailed for this request: the row holds the hash of random bytes nobody knows, and a code that has ended.
  const request = { path: "later", confirmed_at: now.toISOString(), run_at: runAt, run_started_at: null, refused: null, reminder_sent_at: null, requested_by_admin: true, mode, plan_workspace_ids: split.sole.map((w) => w.workspaceId), reason: mode === "account_and_workspaces" || immediately ? reason : null, run_done: {} };
  const noCode = { code_hash: createHash("sha256").update(randomBytes(32)).digest("hex"), code_expires_at: new Date(now.getTime() - 1000).toISOString(), tries: 0 };
  const waiting = () => new Refused("This person's account is already waiting to be deleted.");
  const { data: existing, error: read } = await db().from("account_deletions").select("confirmed_at").eq("person_id", personId).maybeSingle();
  if (read) throw new Error(FAILED);
  if (existing?.confirmed_at) throw waiting();
  if (!existing) {
    // Two requests at once hit the primary key: the second is refused as waiting.
    const { error: ins } = await db().from("account_deletions").insert({ person_id: personId, asked_at: now.toISOString(), codes_sent: 0, codes_since: now.toISOString(), ...noCode, ...request });
    if (ins) throw ins.code === "23505" ? waiting() : new Error(FAILED);
  } else {
    // Only a row still not confirmed: a confirmation of their own that lands in between wins, and this is refused.
    const { data: taken, error: upd } = await db().from("account_deletions").update({ ...noCode, ...request }).eq("person_id", personId).is("confirmed_at", null).select("person_id");
    if (upd) throw new Error(FAILED);
    if (!taken?.length) throw waiting();
  }
  // Taking the request back: only the one made here (the same confirmation time, still an Installation Admin's), never a
  // person's own confirmation or a run that has started.
  // A roll-back that fails, or finds nothing to roll back, leaves the request possibly standing: that is audited and thrown.
  const takeBack = async () => {
    const { data, error: rolled } = await db().from("account_deletions").update({ confirmed_at: null, path: null, run_at: null, requested_by_admin: false, mode: "account_only", plan_workspace_ids: [], reason: null }).eq("person_id", personId).eq("confirmed_at", now.toISOString()).eq("requested_by_admin", true).is("run_started_at", null).select("person_id");
    if (rolled || !data?.length) {
      await recordInstallationEvent(actor.personId, "user.deletion_take_back_failed", personId);
      throw new ServerFault("Ziffr could not take the deletion request back; it may still stand. Check this person's account.");
    }
  };
  try {
    await recordInstallationEventStrict(actor.personId, "user.deletion_requested", personId);
    if (immediately) await recordInstallationEventStrict(actor.personId, "user.deletion_requested_now", personId);
    // The mode and counts only: never a Workspace name, a reason text or content.
    if (mode === "account_and_workspaces") {
      await recordInstallationEventStrict(actor.personId, "user.deletion_requested_with_workspaces", `${personId}:${split.sole.length}:${split.coOwned.length}`);
      // Only the reason's length, never its words or a hash of them: the audit is permanent and outlives the person's erasure.
      // The words stay on the request itself (account_deletions.reason), which is cleared when it ends.
      await recordInstallationEventStrict(actor.personId, "user.deletion_reason", `${personId}:${reason.length}`);
    }
  } catch {
    await takeBack();
    throw new Refused("Ziffr could not record the request, so nothing was requested.");
  }
  if (immediately) {
    // The audit lines are written; only now is the request made due, for the same confirmation and no run started.
    const { data: due, error: dueError } = await db().from("account_deletions").update({ run_at: now.toISOString() }).eq("person_id", personId).eq("confirmed_at", now.toISOString()).eq("requested_by_admin", true).is("run_started_at", null).select("person_id");
    if (dueError || !due?.length) { await takeBack(); throw new Refused(FAILED); }
    // At once: the same job step the day brings, run now. A refusal (a plan, an Owner) or a failure is said plainly; a
    // failed run stays and the job retries it. Members of Workspaces that go are not told beforehand (there is no wait).
    const ran = await runAccountDeletion(personId);
    if (ran !== "erased") throw new Refused(ran === "failed" || ran === "busy" ? "The deletion started but did not finish. It stays and the job tries again within minutes." : "The deletion was stopped: this person still owns a Workspace that cannot be deleted, or is the only Installation Admin. Nothing was erased.");
    return { runAt, mode, workspaces: split.sole.length, immediately: true };
  }
  if (!(await mailDeletionConfirmed(personId, runAt, "later", transport, true))) {
    await takeBack();
    await recordInstallationEvent(actor.personId, "user.deletion_request_withdrawn", personId);
    throw new Refused("The person could not be told by email, so nothing was requested.");
  }
  // Everyone else in the closing Workspaces is told at once; a person who cannot be told never stops the request.
  if (split.sole.length) await tellOthers(personId, split.sole, { runAt }, transport);
  return { runAt, mode, workspaces: split.sole.length, immediately: false };
}

/** What the confirmation page says before "Delete account and its Workspaces": per Workspace only this person owns, counts
 * (never a name of a Metric, a value or a note), and the Workspaces they only leave. For Installation Admins only. */
export async function accountDeletionFacts(actor: InstallationActor, userId: unknown) {
  await actingAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Refused("There is no such User any more.");
  const { data: person, error } = await db().from("profiles").select("id, name, email, contact_workspace, made_up_in").eq("auth_user_id", userId).maybeSingle();
  if (error) throw new Error(FAILED);
  if (!person || person.contact_workspace || person.made_up_in) throw new Refused("There is no such User any more.");
  const split = await splitOwned(String(person.id));
  return { name: (person.name as string | null) ?? null, email: (person.email as string | null) ?? null, delete: await workspaceFacts(split.sole), leave: split.coOwned.map((w) => w.name), stays: await whyWorkspacesStay(split.sole) };
}
