// Deleting a person's account by an Installation Admin (GLOSSARY: User, Installation Admin, Deleted person; spec 0071): the
// admin's way to the same erasure a person asks for themself (erase-person.ts), with the person's address typed to confirm.
// What is built on main is the erasure itself, which refuses while the person is a member of a Workspace; the hand-over of
// a person's places by an admin is not (spec 0071 tickets 2 to 4), so this refuses then and names what to do. Account facts
// only: no Workspace's content is read, only the name of a Workspace to say where the person is its only Owner.
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { actingAdmin, auditWords, recordInstallationEvent, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { DEMO_WORKSPACE_ID } from "./team";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Account deletions one Installation Admin may make in an hour: a typed address stops a slip, this stops a flood. */
export const ACCOUNT_DELETIONS_PER_HOUR = 10;

/** Deletes the account of a User (by their sign-in id), after the admin typed the User's address to confirm. Refused for
 * yourself (use your own account page), for a blocked-out Installation Admin, and while the person belongs to a Workspace:
 * where they are the only Owner, the words say to transfer ownership first or close the Workspace. Audited. */
export async function deleteUserAccount(actor: InstallationActor, userId: unknown, typedAddress: unknown): Promise<void> {
  const me = await actingAdmin(actor, { fresh: true });
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Refused("There is no such User any more.");
  const { data: person, error } = await db().from("profiles").select("id, email, contact_workspace").eq("auth_user_id", userId).maybeSingle();
  if (error) throw new Error("That did not work. Try again.");
  if (!person || person.contact_workspace) throw new Refused("There is no such User any more.");
  if (person.id === actor.personId) throw new Refused("Delete your own account from your account page.");
  const address = String(person.email ?? "");
  if (serverAdminAddresses().includes(address.toLowerCase())) throw new Refused("The server names this person an Installation Admin. Change the server's settings first.");
  // An Installation Admin's account is never deleted here (user guide 18), by the server's list or the page's: the check is
  // this one, not the hidden button. They are made an ordinary User first, by removing them as Installation Admin.
  const { data: isAdmin, error: adminUnread } = await db().from("installation_admins").select("person_id").eq("person_id", String(person.id)).maybeSingle();
  if (adminUnread) throw new Error("That did not work. Try again.");
  if (isAdmin) throw new Refused("This person is an Installation Admin. Remove them as Installation Admin first.");
  // The address typed must be the account's own, so the wrong row is never deleted by a slip.
  if (typeof typedAddress !== "string" || !address || typedAddress.trim().toLowerCase() !== address.toLowerCase()) throw new Refused("Type the User's email address exactly to confirm.");
  // Where they belong: the Workspaces' names only, to say what is in the way.
  const { data: places, error: unread } = await db().from("memberships").select("role, workspace_id, workspaces!inner(name)").eq("user_id", String(person.id)).neq("workspace_id", DEMO_WORKSPACE_ID);
  if (unread) throw new Error("That did not work. Try again.");
  const owned = [];
  for (const p of places ?? []) {
    if (p.role !== "owner") continue;
    const { count: owners } = await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("workspace_id", p.workspace_id as string).eq("role", "owner");
    if ((owners ?? 0) <= 1) owned.push((p.workspaces as unknown as { name: string }).name);
  }
  if (owned.length) throw new Refused(`This person is the only Owner of ${owned.map((n) => `"${n}"`).join(", ")}. Transfer ownership first, or close the Workspace.`);
  if (places?.length) throw new Refused("This person still belongs to a Workspace. An Owner or Admin there removes them first, which hands their work over; or close the Workspace.");
  // The hourly limit and the audit row are one step under the Admin's lock, so two calls at once cannot both pass the limit,
  // and the row is there before anything is erased; how it ended is a second row.
  const { data: reserved, error: reserveError } = await db().rpc("installation_reserve_user_deletion", { p_actor: actor.personId, p_actor_name: auditWords(me.name), p_actor_on_server: me.onServer, p_limit: ACCOUNT_DELETIONS_PER_HOUR });
  if (reserveError) throw new Error("That did not work. Try again.");
  if (reserved === "limit") throw new Refused(`At most ${ACCOUNT_DELETIONS_PER_HOUR} accounts an hour. Try again later.`);
  if (reserved === "forbidden") throw new Forbidden();
  if (reserved !== "ok") throw new Error("That did not work. Try again.");
  // The audit is add-only: how it ended is a second row.
  try {
    // The erasure itself refuses the only Installation Admin of an Installation other people use.
    await erasePerson({ personId: String(person.id) });
  } catch (e) {
    await recordInstallationEvent(actor.personId, "user.delete_failed", null);
    throw e;
  }
  await recordInstallationEvent(actor.personId, "user.deleted", null);
}
