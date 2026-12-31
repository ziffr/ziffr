// The Users of an Installation (spec 0066; GLOSSARY: User, Blocked User, Installation Admin): for an Installation
// Admin, who signed up, when they last signed in and whether they are blocked, with blocking, unblocking and signing
// out everywhere. Account facts only: of what a User does in a Workspace, only how many Workspaces they belong to.
// There is no way to sign in as someone else.
import { Forbidden } from "./actor";
import { db } from "./db";
import { actingAdmin, assertInstallationAdmin, recordInstallationEvent, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { endWhatBlockedPersonMade, forgetRunSecretsSeenBy } from "./user-block-ends";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlocked } from "./user-block";

/** Users one page of the list holds. */
export const USERS_PER_PAGE = 50;
/** Blocks, unblocks, sign-outs and trial extensions one Installation Admin may make in an hour. */
export const ADMIN_ACTIONS_PER_HOUR = 60;
/** The longest search the lists of the panel take. */
export const PANEL_SEARCH_MAX = 100;

/** Where a User stands: blocked, signed up but never signed in, or neither. */
export type UserStatus = "active" | "blocked" | "never_signed_in";

/** One User as the panel lists them. `userId` is the account's id, which the actions take. */
export type InstallationUser = {
  userId: string; name: string | null; email: string | null; signedUpAt: string | null; lastSignInAt: string | null;
  status: UserStatus; workspaces: number; installationAdmin: boolean; you: boolean;
  /** In how many of their Workspaces they are Owner, Admin, Member and Guest (never the demo or a Practice Workspace). */
  roles: RoleCounts;
};

/** People (or Workspaces) by Role. */
export type RoleCounts = { owner: number; admin: number; member: number; guest: number };

/** The filters the Users list takes, each a fixed word. */
export const USER_FILTERS = ["blocked", "never_signed_in", "admins"] as const;
/** One of USER_FILTERS. */
export type UserFilter = (typeof USER_FILTERS)[number];

/** The known filters among an address's `filter` words, each once; anything else is dropped, so a filter is never built
 * from what was typed. */
export function knownFilters<T extends string>(allowed: readonly T[], raw: unknown): T[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  return allowed.filter((f) => list.includes(f));
}

/** One page of a list of the panel: its rows, how many there are in all, and where this page is. */
export type PanelPage<T> = { rows: T[]; total: number; page: number; pages: number; search: string };

/** A search and a page number as they come from an address: text cut to PANEL_SEARCH_MAX, a page from 1. */
export function panelQuery(query: { search?: unknown; page?: unknown }): { search: string; page: number } {
  const search = typeof query.search === "string" ? query.search.replace(/\p{Cc}/gu, " ").trim().slice(0, PANEL_SEARCH_MAX) : "";
  const page = Number(query.page);
  return { search, page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1 };
}

/** A page of rows with their total, as the database functions answer them: each row carries `total`. */
export async function panelPage<R extends { total: number | string }, T>(
  query: { search?: unknown; page?: unknown }, perPage: number, read: (search: string, offset: number) => PromiseLike<{ data: unknown; error: unknown }>,
  rows: (found: R[]) => Promise<T[]>, unread: string,
): Promise<PanelPage<T>> {
  const { search, page } = panelQuery(query);
  const { data, error } = await read(search, (page - 1) * perPage);
  if (error) throw new Error(unread);
  const found = (data ?? []) as R[];
  // A page past the end (the list got shorter, or the address was typed) shows the first one.
  if (!found.length && page > 1) return panelPage({ search }, perPage, read, rows, unread);
  const total = found.length ? Number(found[0].total) : 0;
  return { rows: await rows(found), total, page, pages: Math.max(1, Math.ceil(total / perPage)), search };
}

type UserRow = { user_id: string; person_id: string | null; name: string | null; email: string | null; signed_up_at: string | null; last_sign_in_at: string | null; blocked: boolean; workspaces: number; total: number };

/** One page of Users, newest first, found by a part of their name or address. Installation Admins only. */
export async function installationUsers(actor: InstallationActor, query: { search?: unknown; page?: unknown; filter?: unknown } = {}): Promise<PanelPage<InstallationUser> & { filters: UserFilter[] }> {
  await assertInstallationAdmin(actor);
  const named = serverAdminAddresses();
  const filters = knownFilters(USER_FILTERS, query.filter);
  return { ...(await usersPage(actor, query, filters, named)), filters };
}

async function usersPage(actor: InstallationActor, query: { search?: unknown; page?: unknown }, filters: UserFilter[], named: string[]): Promise<PanelPage<InstallationUser>> {
  return panelPage<UserRow, InstallationUser>(
    query, USERS_PER_PAGE,
    (search, offset) => db().rpc("installation_users", { p_search: search, p_filters: filters, p_admin_emails: named.map((a) => a.toLowerCase()), p_limit: USERS_PER_PAGE, p_offset: offset }),
    async (found) => {
      const ids = found.map((u) => u.person_id).filter((x): x is string => Boolean(x));
      const { data: added, error } = ids.length ? await db().from("installation_admins").select("person_id").in("person_id", ids) : { data: [], error: null };
      if (error) throw new Error("The Installation Admins could not be read.");
      const admins = new Set((added ?? []).map((a) => a.person_id as string));
      const roles = await rolesOfPeople(ids);
      return found.map((u) => ({
        roles: (u.person_id && roles.get(u.person_id)) || noRoles(),
        userId: u.user_id, name: u.name || null, email: u.email, signedUpAt: u.signed_up_at, lastSignInAt: u.last_sign_in_at,
        status: u.blocked ? "blocked" : u.last_sign_in_at ? "active" : "never_signed_in",
        workspaces: Number(u.workspaces),
        installationAdmin: Boolean(u.person_id && admins.has(u.person_id)) || Boolean(u.email && named.includes(u.email.toLowerCase())),
        you: u.person_id === actor.personId,
      }));
    },
    "The Users could not be read.",
  );
}

/** No one in any Role. */
export const noRoles = (): RoleCounts => ({ owner: 0, admin: 0, member: 0, guest: 0 });

/** For each person, in how many Workspaces they hold each Role. The demo and Practice Workspaces are left out, as the
 * list's own count leaves them out. Counts only. */
export async function rolesOfPeople(personIds: string[]): Promise<Map<string, RoleCounts>> {
  const out = new Map<string, RoleCounts>();
  if (!personIds.length) return out;
  const { data, error } = await db().from("memberships").select("user_id, role, workspaces!inner(practice_for)").in("user_id", personIds).is("workspaces.practice_for", null).neq("workspace_id", DEMO_WORKSPACE_ID);
  if (error) throw new Error("The Roles could not be read.");
  for (const m of data ?? []) {
    const c = out.get(m.user_id as string) ?? noRoles();
    if (m.role in c) c[m.role as keyof RoleCounts] += 1;
    out.set(m.user_id as string, c);
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The words for each way the database refuses an action on a User. */
const REFUSED: Record<string, string> = {
  limit: `At most ${ADMIN_ACTIONS_PER_HOUR} such actions an hour. Try again later.`,
  gone: "There is no such User any more.",
  self: "You cannot block yourself.",
  admin: "An Installation Admin cannot be blocked. Remove them from the Installation Admins first.",
};

async function userAction(actor: InstallationActor, userId: string, action: "block" | "unblock" | "sign_out"): Promise<void> {
  const me = await actingAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Error(REFUSED.gone);
  // Decided and done in one database step under a lock, with its line in the Installation's audit: the database checks
  // again that the actor is still an Installation Admin and that the User is none.
  const { data, error } = await db().rpc("installation_user_action", {
    p_actor: actor.personId, p_actor_on_server: me.onServer, p_actor_name: me.name, p_user: userId, p_action: action,
    p_server_admins: serverAdminAddresses(), p_limit: ADMIN_ACTIONS_PER_HOUR,
  });
  if (error) throw new Error("That did not work. Try again.");
  if (data === "forbidden") throw new Forbidden("Only Installation Admins may do this.");
  if (action === "block" && (data === "ok" || data === "unchanged")) {
    // What they made ends for good. Run again for an account blocked already, so a run that failed halfway is finished by
    // blocking once more (it ends nothing twice).
    await sweepOf(actor, userId);
  }
  if (data === "unchanged") throw new Error(action === "block" ? "This User is blocked already." : "This User is not blocked.");
  if (data !== "ok") throw new Error(REFUSED[String(data)] ?? "That did not work. Try again.");
}

/** Ends what the account's person made, and says so in the Installation's audit. A lookup that fails is an error, so a
 * sweep that did not run is never reported as done (the block itself stays in force). */
async function sweepOf(actor: InstallationActor, userId: string): Promise<void> {
  const { data: person, error } = await db().from("profiles").select("id").eq("auth_user_id", userId).is("contact_workspace", null).maybeSingle();
  if (error) throw new Error("Their account is blocked, but Ziffr could not end everything they made. Block them again to finish.");
  if (!person) return;
  await resetRunSecrets(actor, userId, person.id as string);
  const ended = await endWhatBlockedPersonMade(person.id as string);
  if (ended) await recordInstallationEvent(actor.personId, "user.items_ended", userId);
}

/** Once per block, so that ending access again does not clear a secret made since: the Installation's audit says whether
 * it ran. One that failed wrote no line, and runs again. */
async function resetRunSecrets(actor: InstallationActor, userId: string, personId: string): Promise<void> {
  const { data, error } = await db().from("installation_audit_events").select("kind").eq("subject", userId).in("kind", ["user.blocked", "user.run_secrets_reset"]).order("id", { ascending: false }).limit(1);
  if (error) throw new Error("Their account is blocked, but Ziffr could not end everything they made. Block them again to finish.");
  if (data?.[0]?.kind === "user.run_secrets_reset") return;
  await forgetRunSecretsSeenBy(personId);
  await recordInstallationEvent(actor.personId, "user.run_secrets_reset", userId);
}

/** For a User blocked already: ends what they made once more, to finish a sweep that failed halfway. Nothing is ended twice,
 * and it never blocks anyone: a User who is not blocked is refused. */
export async function endBlockedAccessAgain(actor: InstallationActor, userId: string): Promise<void> {
  await actingAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Error(REFUSED.gone);
  const { data: person, error } = await db().from("profiles").select("id").eq("auth_user_id", userId).is("contact_workspace", null).maybeSingle();
  if (error) throw new Error("That did not work. Try again.");
  if (!person || !(await personBlocked(person.id as string))) throw new Error("This User is not blocked.");
  await sweepOf(actor, userId);
}

/** Blocks a User: no sign-in, signed out everywhere at once, and nothing acts as them until they are unblocked. Never
 * yourself, never an Installation Admin. */
export async function blockUser(actor: InstallationActor, userId: string): Promise<void> {
  await userAction(actor, userId, "block");
}

/** Lifts a block: the User may sign in again, and their keys and links work again. */
export async function unblockUser(actor: InstallationActor, userId: string): Promise<void> {
  await userAction(actor, userId, "unblock");
}

/** Ends every session of a User, so each of their browsers and apps must sign in again. Keys and connected assistants
 * are not sessions and keep working. */
export async function signOutUser(actor: InstallationActor, userId: string): Promise<void> {
  await userAction(actor, userId, "sign_out");
}
