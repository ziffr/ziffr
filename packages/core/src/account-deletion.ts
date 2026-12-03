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
import { isInstallationAdmin, serverAdminAddresses } from "./installation-admins";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { ServerFault } from "./server-fault";

/** Days a deletion waits when a Workspace is shared; the account works and can be kept meanwhile. */
export const DELETION_WAIT_DAYS = 7;
/** Minutes the emailed code works. */
export const DELETION_CODE_MINUTES = 30;
/** Wrong codes that end a request. */
export const DELETION_CODE_TRIES = 5;
/** Seconds before another code may be asked for. */
const CODE_GAP_SECONDS = 60;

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
};

function personOnly(actor: Actor): string {
  // Only the person themself, signed in: never a key, never someone else's id.
  if (!actor?.personId || actor.key) throw new Forbidden("Only you can delete your account.");
  return actor.personId;
}

/** The only Installation Admin of an Installation other people use is refused: they name another first. */
async function onlyAdminOthersUse(actor: Actor, personId: string): Promise<boolean> {
  if (!(await isInstallationAdmin(actor))) return false;
  const { data: me } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  const mine = ((me?.email as string | null) ?? "").toLowerCase();
  if (serverAdminAddresses().some((a) => a !== mine)) return false;
  const { count: admins } = await db().from("installation_admins").select("person_id", { count: "exact", head: true }).neq("person_id", personId);
  if ((admins ?? 0) > 0) return false;
  const { count: others } = await db().from("profiles").select("id", { count: "exact", head: true }).neq("id", personId).not("auth_user_id", "is", null).is("made_up_in", null);
  return (others ?? 0) > 0;
}

/** What deleting the acting person's account would do: which way it goes, and what happens to each Workspace. Reads only
 * their own Memberships and the Workspace names they already see. Refused in the demo. */
export async function planAccountDeletion(actor: Actor): Promise<AccountDeletionPlan> {
  refuseInDemo(actor);
  const personId = personOnly(actor);
  const { data: mine, error } = await db().from("memberships").select("workspace_id, role, workspaces(name)").eq("user_id", personId);
  if (error) throw new ServerFault(FAILED);
  const ids = (mine ?? []).map((m) => m.workspace_id as string);
  const sharedIn = new Set<string>();
  if (ids.length) {
    const { data: others, error: e2 } = await db().from("memberships").select("workspace_id").in("workspace_id", ids).neq("user_id", personId).in("role", ["owner", "admin", "member"]);
    if (e2) throw new ServerFault(FAILED);
    for (const o of others ?? []) sharedIn.add(o.workspace_id as string);
  }
  const rows: PlannedWorkspace[] = (mine ?? []).map((m) => {
    const w = m.workspaces as unknown as { name: string } | { name: string }[] | null;
    const role = m.role as PlannedWorkspace["role"];
    // Shared only when the person is themself an Owner, Admin or Member there and someone else is too.
    return { workspaceId: m.workspace_id as string, name: (Array.isArray(w) ? w[0]?.name : w?.name) ?? "A workspace", role, shared: role !== "guest" && sharedIn.has(m.workspace_id as string) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const owned = rows.filter((r) => r.role === "owner");
  const base = { waitDays: DELETION_WAIT_DAYS, owned, leaving: rows.filter((r) => r.role !== "owner") };
  if (await onlyAdminOthersUse(actor, personId)) return { ...base, path: null, blocked: "You are the only Installation Admin and other people use this Installation. Add another Installation Admin first." };
  if (owned.length) return { ...base, path: null, blocked: "You own a Workspace. Make someone else its Owner or delete it first." };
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
  const { data: last } = await db().from("account_deletions").select("asked_at, confirmed_at").eq("person_id", personId).maybeSingle();
  if (last?.confirmed_at) throw new Refused("Your account is already waiting to be deleted. Keep it first if you changed your mind.");
  if (last && Date.now() - new Date(last.asked_at as string).getTime() < CODE_GAP_SECONDS * 1000) throw new Refused("A code was just sent. Wait a minute before asking for another.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await db().from("account_deletions").upsert({
    person_id: personId, asked_at: new Date().toISOString(), code_hash: codeHash(personId, code),
    code_expires_at: new Date(Date.now() + DELETION_CODE_MINUTES * 60_000).toISOString(), tries: 0,
    path: null, confirmed_at: null, run_at: null,
  });
  if (error) throw new ServerFault(FAILED);
  try {
    await sendMail({ to: address, subject: "Your code to delete your Ziffr account", text: `Your code is ${code}. It works for ${DELETION_CODE_MINUTES} minutes.\n\nType it where you asked to delete your account. If this was not you, ignore this email: nothing is deleted without the code.` }, null, transport);
  } catch {
    await db().from("account_deletions").delete().eq("person_id", personId).is("confirmed_at", null);
    throw new Refused("The code could not be sent. Try again later.");
  }
}

/** Confirms with the emailed code. The core decides the way again: "now" deletes as soon as the job runs, "later" seven
 * days from today. Returns the way and the day. A wrong code spends a try; too many end the request. */
export async function confirmAccountDeletion(actor: Actor, typed: string): Promise<{ path: "now" | "later"; runAt: string }> {
  const personId = personOnly(actor);
  const plan = await planAccountDeletion(actor);
  if (plan.blocked || !plan.path) throw new Refused(plan.blocked ?? FAILED);
  const { data: row } = await db().from("account_deletions").select("code_hash, code_expires_at, tries, confirmed_at").eq("person_id", personId).maybeSingle();
  if (!row || row.confirmed_at) throw new Refused("Ask for a code first.");
  if (row.tries >= DELETION_CODE_TRIES || new Date(row.code_expires_at as string).getTime() < Date.now()) {
    await db().from("account_deletions").delete().eq("person_id", personId).is("confirmed_at", null);
    throw new Refused("That code has ended. Ask for a new one.");
  }
  // Spend the try first, on the value read, so two guesses at once cannot both count as one.
  const { data: spent, error } = await db().from("account_deletions").update({ tries: row.tries + 1 }).eq("person_id", personId).eq("tries", row.tries).is("confirmed_at", null).select("person_id");
  if (error) throw new ServerFault(FAILED);
  if (!spent?.length) throw new Refused("Try again.");
  const given = Buffer.from(codeHash(personId, String(typed ?? "").replace(/\D/g, "").slice(0, 6)));
  const real = Buffer.from(row.code_hash as string);
  if (given.length !== real.length || !timingSafeEqual(given, real)) throw new Refused("That code is not right.");
  const runAt = new Date(Date.now() + (plan.path === "later" ? DELETION_WAIT_DAYS * 86_400_000 : 0)).toISOString();
  const { data: done, error: e2 } = await db().from("account_deletions").update({ path: plan.path, confirmed_at: new Date().toISOString(), run_at: runAt }).eq("person_id", personId).is("confirmed_at", null).select("person_id");
  if (e2 || !done?.length) throw new ServerFault(FAILED);
  return { path: plan.path, runAt };
}

/** The day the acting person's account will be deleted, or null when nothing waits. Only their own. */
export async function myAccountDeletion(actor: Actor): Promise<{ runAt: string; path: "now" | "later" } | null> {
  if (!actor?.personId || actor.key) return null;
  const { data } = await db().from("account_deletions").select("run_at, path").eq("person_id", actor.personId).not("confirmed_at", "is", null).maybeSingle();
  return data ? { runAt: data.run_at as string, path: data.path as "now" | "later" } : null;
}

/** Keeps the account: ends a waiting deletion. Needs only the signed-in session. Nothing to keep is not an error. */
export async function keepMyAccount(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  const personId = personOnly(actor);
  const { error } = await db().from("account_deletions").delete().eq("person_id", personId);
  if (error) throw new ServerFault(FAILED);
}
