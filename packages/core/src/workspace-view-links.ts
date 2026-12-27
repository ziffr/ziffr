// Every live View Link of a Workspace, for Connections → Going out (spec 0095, ticket 3; GLOSSARY: View Link, Workspace
// Role): Owners and Admins see that a link exists and can revoke it. Their Role shows them nothing more of what it shows:
// the dashboard's or deck's name only where they may see that object (Shares, Groups), the link's own name only where
// they made it or own the object, as on the Content page. Never the address, its hash, an object id or a number.
// Only a signed-in person: Access Keys, Members, Guests and the demo are refused.
// Kept apart from `revokeViewLink` on purpose: that one also serves the API and the deletion of a Metric, and neither
// may gain the right given here.
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { lockedKitThings } from "./kit-lock";
import { getBoardShares } from "./access";
import { objectRoles } from "./visibility";
import { refuseInDemo } from "./demo";
import { audit } from "./audit-log";
import { ServerFault } from "./server-fault";

/** The most links read, so one Workspace cannot make one request unbounded. */
const READ_MAX = 5000;
const UNREAD = "The View Links could not be read. Try again.";

/** One live View Link. `name` and `label` are null where the person may not see them. */
export type WorkspaceViewLink = {
  id: number; kind: "dashboard" | "deck"; name: string | null; label: string | null;
  maker: string; createdAt: string; expiresAt: string; mayRevoke: boolean;
  /** A locked Starter Kit holds what it points at: the link shows nothing. */
  locked?: boolean;
};

type Link = { id: number; object_type: "dashboard" | "deck"; object_id: number; created_by: string; label: string | null; expires_at: string; created_at: string; dashboard_snapshots: { deleted_at: string | null } | null };
type Item = { id: number; name: string; owner_id: string; workspace_id: string };

function assertManager(actor: Actor) {
  refuseInDemo(actor);
  if (actor.key || !actor.personId || !actor.workspaceId || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
}

/** A failed read is a fault, never an empty answer: an empty list would read as "nothing goes out". */
function rowsOf<T>(r: { data: unknown; error: unknown }): T[] {
  if (r.error) throw new ServerFault(UNREAD);
  return (r.data ?? []) as T[];
}

/** Which of these people are Owners of the Workspace. */
async function ownersAmong(workspaceId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  return new Set(rowsOf<{ user_id: string }>(await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").in("user_id", ids)).map((m) => m.user_id));
}

/** The live View Links of the Workspace, newest first, for an Owner or Admin. */
export async function listWorkspaceViewLinks(actor: Actor): Promise<WorkspaceViewLink[]> {
  assertManager(actor);
  const ws = actor.workspaceId;
  const me = actor.personId;
  const today = new Date().toISOString().slice(0, 10);
  const links = rowsOf<Link>(await db().from("view_links").select("id, object_type, object_id, created_by, label, expires_at, created_at, dashboard_snapshots(deleted_at)").eq("workspace_id", ws).is("revoked_at", null).gte("expires_at", today).order("id", { ascending: false }).limit(READ_MAX))
    // A link to a deleted Snapshot no longer opens anything.
    .filter((l) => !l.dashboard_snapshots?.deleted_at);
  if (!links.length) return [];
  const [shares, kitLocked] = await Promise.all([getBoardShares(ws), lockedKitThings(ws)]);
  const objects = new Map<string, Item>();
  const seen = new Set<string>();
  for (const type of ["dashboard", "deck"] as const) {
    const ids = [...new Set(links.filter((l) => l.object_type === type).map((l) => l.object_id))];
    if (!ids.length) continue;
    const rows = rowsOf<Item>(await db().from(type === "dashboard" ? "dashboards" : "decks").select("id, name, owner_id, workspace_id").eq("workspace_id", ws).in("id", ids));
    const roles = objectRoles(ws, me, type, rows, shares);
    for (const o of rows) {
      objects.set(`${type}:${o.id}`, o);
      if (roles.has(o.id)) seen.add(`${type}:${o.id}`);
    }
  }
  // Whose link it is to protect: the owner of what it shows, or its maker once that is gone.
  const holderOf = (l: Link) => objects.get(`${l.object_type}:${l.object_id}`)?.owner_id ?? l.created_by;
  const owners = actor.role === "admin" ? await ownersAmong(ws, [...new Set(links.map(holderOf))]) : new Set<string>();
  const people = new Map(rowsOf<{ id: string; name: string }>(await db().from("profiles").select("id, name").in("id", [...new Set(links.map((l) => l.created_by))])).map((p) => [p.id, p.name]));
  return links.map((l) => {
    const key = `${l.object_type}:${l.object_id}`;
    const object = objects.get(key);
    return {
      id: l.id,
      kind: l.object_type,
      name: object && seen.has(key) ? object.name : null,
      label: l.created_by === me || object?.owner_id === me ? l.label || null : null,
      maker: people.get(l.created_by) || "A former member",
      createdAt: l.created_at,
      expiresAt: l.expires_at,
      mayRevoke: holderOf(l) === me || actor.role === "owner" || !owners.has(holderOf(l)),
      ...(kitLocked[l.object_type].has(l.object_id) ? { locked: true } : {}),
    };
  });
}

/** Revokes any View Link of the Workspace, for an Owner or Admin; one on an Owner's dashboard or deck only for an Owner. */
export async function revokeWorkspaceViewLink(actor: Actor, linkId: number): Promise<void> {
  assertManager(actor);
  if (!Number.isInteger(linkId) || linkId < 1 || linkId >= 2 ** 31) throw new Forbidden();
  const ws = actor.workspaceId;
  const [l] = rowsOf<{ object_type: "dashboard" | "deck"; object_id: number; created_by: string }>(await db().from("view_links").select("object_type, object_id, created_by").eq("id", linkId).eq("workspace_id", ws));
  if (!l) throw new Forbidden();
  const [object] = rowsOf<{ name: string; owner_id: string }>(await db().from(l.object_type === "dashboard" ? "dashboards" : "decks").select("name, owner_id").eq("id", l.object_id).eq("workspace_id", ws));
  const holder = object?.owner_id ?? l.created_by;
  if (actor.role === "admin" && holder !== actor.personId && (await ownersAmong(ws, [holder])).size) throw new Refused("Only an Owner can revoke a link on an Owner's dashboard or deck.");
  const revoked = rowsOf<{ id: number }>(await db().from("view_links").update({ revoked_at: new Date().toISOString() }).eq("id", linkId).eq("workspace_id", ws).is("revoked_at", null).select("id"));
  if (!revoked.length) return;
  // The same line as any other revocation; nothing of it is sent back to the person revoking.
  await audit(actor, { kind: "view_link.revoked", object: { type: l.object_type, id: l.object_id, name: object?.name ?? null }, details: { link_id: linkId } });
}
