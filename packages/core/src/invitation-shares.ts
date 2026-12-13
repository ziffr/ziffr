// Pending shares of an invitation (GLOSSARY: Invitation, Share): the Metric, dashboard or deck an invitation carries, which becomes a Share only when the
// invitation is accepted (`inviteAndShare` and the accept in invitations.ts). This file reads them for the Share panel, withdraws one, and reads the
// current name of a shared thing for the invitation mail. Rows hold no content: a type, an id and a level.
import { db } from "./db";
import { openOne } from "./sealed-columns";
import { can, Forbidden, type Actor } from "./actor";
import { canSee, guestMayReceive } from "./sharing";
import type { ObjectType } from "./access";
import type { ShareRole } from "./types";

/** A Share waiting for its invitation to be accepted, as the person who may share the thing sees it. */
export type PendingShare = { id: number; email: string; role: ShareRole; invitedAs: "member" | "guest"; expiresAt: string };

const TABLE: Record<ObjectType, string> = { metric: "metrics", dashboard: "dashboards", deck: "decks" } as Record<ObjectType, string>;
const KINDS: ObjectType[] = ["metric", "dashboard", "deck"];

/** The pending shares of one Metric, dashboard or deck, only for a person who may share it: the Owners and Admins of the Workspace see every one, anyone else
 * only those of invitations they made themselves. Others get an empty list, never an error that says there is one. Open invitations only (not revoked, accepted or run out). */
export async function pendingShares(actor: Actor, type: ObjectType, id: number): Promise<PendingShare[]> {
  if (!KINDS.includes(type) || !Number.isInteger(id) || !(await canSee(actor, type, id))) throw new Forbidden();
  const admin = can(actor, "manage-members");
  if (!admin && !can(actor, "share")) return [];
  const { data, error } = await db().from("invitation_shares").select("id, role, invitations!inner(email, role, created_by, expires_at, revoked_at, accepted_at)")
    .eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).is("applied_at", null);
  if (error) throw new Error("Who is invited could not be read.");
  const now = new Date().toISOString();
  return (data ?? []).flatMap((r) => {
    const i = r.invitations as unknown as { email: string | null; role: string; created_by: string | null; expires_at: string; revoked_at: string | null; accepted_at: string | null };
    if (!i.email || i.revoked_at || i.accepted_at || i.expires_at <= now || (!admin && i.created_by !== actor.personId)) return [];
    return [{ id: r.id as number, email: i.email, role: r.role as ShareRole, invitedAs: i.role === "guest" ? "guest" as const : "member" as const, expiresAt: i.expires_at }];
  });
}

/** Takes a pending share back: the invitation stays, the person just gets nothing through it. The person who made it and the Owners and Admins may. */
export async function withdrawPendingShare(actor: Actor, id: number): Promise<void> {
  if (!Number.isInteger(id)) throw new Forbidden();
  const { data: row } = await db().from("invitation_shares").select("id, workspace_id, object_type, object_id, invitations!inner(created_by)").eq("id", id).is("applied_at", null).maybeSingle();
  const by = (row?.invitations as unknown as { created_by: string | null } | undefined)?.created_by;
  if (!row || row.workspace_id !== actor.workspaceId || !(can(actor, "manage-members") || (can(actor, "share") && by === actor.personId))) throw new Forbidden();
  // As the list does: an Admin who cannot see the thing takes nothing back from it by id (being Admin opens no Metric).
  if (!KINDS.includes(row.object_type as ObjectType) || !(await canSee(actor, row.object_type as ObjectType, row.object_id as number))) throw new Forbidden();
  const { error } = await db().from("invitation_shares").delete().eq("id", id).eq("workspace_id", actor.workspaceId).is("applied_at", null);
  if (error) throw new Error("The share could not be taken back.");
}

/** The current names of what an invitation carries, for the mail to the invited address ONLY (never a notice to anyone else; the Audit Log has the name too, but sealed): read now, so a
 * renamed thing shows its new name and a deleted one is left out. Names are as people chose them: the caller escapes them for the mail. */
export async function pendingShareNames(invitationId: number, workspaceId: string): Promise<string[]> {
  const { data } = await db().from("invitation_shares").select("object_type, object_id").eq("invitation_id", invitationId).eq("workspace_id", workspaceId).is("applied_at", null).order("id");
  const names: string[] = [];
  for (const r of data ?? []) {
    const table = TABLE[r.object_type as ObjectType];
    if (!table) continue;
    const { data: obj } = await db().from(table).select("id, name").eq("id", r.object_id).eq("workspace_id", workspaceId).maybeSingle();
    const opened = r.object_type === "metric" ? await openOne("metrics", workspaceId, obj) : obj;
    if (typeof opened?.name === "string" && opened.name.trim()) names.push(opened.name);
  }
  return names;
}

/** The shares an accepted invitation made, to be recorded: type, id and current name (for the Audit Log, which seals the name like every other name in it, as for a direct Share). */
export async function appliedShares(invitationId: number, workspaceId: string): Promise<{ type: ObjectType; id: number; name: string; role: ShareRole }[]> {
  const { data } = await db().from("invitation_shares").select("object_type, object_id, role").eq("invitation_id", invitationId).eq("workspace_id", workspaceId).not("applied_at", "is", null).order("id");
  const out: { type: ObjectType; id: number; name: string; role: ShareRole }[] = [];
  for (const r of data ?? []) {
    const table = TABLE[r.object_type as ObjectType];
    if (!table) continue;
    const { data: obj } = await db().from(table).select("id, name").eq("id", r.object_id).eq("workspace_id", workspaceId).maybeSingle();
    const opened = r.object_type === "metric" ? await openOne("metrics", workspaceId, obj) : obj;
    if (typeof opened?.name === "string") out.push({ type: r.object_type as ObjectType, id: r.object_id as number, name: opened.name, role: r.role as ShareRole });
  }
  return out;
}

/** The ids of the pending shares an accept may apply: all of them for a Member, and for a Guest only what a Guest may still receive (checked now, fail closed). */
export async function applicableShareIds(invitationId: number, workspaceId: string, asGuest: boolean): Promise<number[]> {
  const { data } = await db().from("invitation_shares").select("id, object_type, object_id").eq("invitation_id", invitationId).eq("workspace_id", workspaceId).is("applied_at", null);
  const ids: number[] = [];
  for (const r of data ?? []) if (!asGuest || (await guestMayReceive(workspaceId, r.object_type as ObjectType, r.object_id as number))) ids.push(r.id as number);
  return ids;
}

/** After an accept made a Guest's shares: re-checks each against what a Guest may receive NOW and removes the Share of any that no longer passes (the database function
 * checks ownership, membership and "view only", not the members-only rule of Offered numbers, which could have changed since `applicableShareIds`). Fail closed: a thing that
 * cannot be read or checked loses its Share. Returns how many were taken away, for the caller's log (a number, never a name). */
export async function recheckGuestShares(invitationId: number, workspaceId: string, personId: string, wasMember = true): Promise<number> {
  const { data, error: readError } = await db().from("invitation_shares").select("object_type, object_id").eq("invitation_id", invitationId).eq("workspace_id", workspaceId).not("applied_at", "is", null);
  if (readError) {
    // Fail closed: what was applied cannot be read, so for a person who joined with this invitation every Share they hold is taken back (they hold only what it gave);
    // for one who was already a member nothing can be told apart, so the error stands.
    if (wasMember) throw new Error("The shares of an invitation could not be re-checked.");
    const { error } = await db().from("shares").delete().eq("workspace_id", workspaceId).eq("user_id", personId);
    if (error) throw new Error("The shares of an invitation could not be taken back.");
    return -1;
  }
  let removed = 0;
  for (const r of data ?? []) {
    if (await guestMayReceive(workspaceId, r.object_type as ObjectType, r.object_id as number)) continue;
    const { error } = await db().from("shares").delete().eq("workspace_id", workspaceId).eq("object_type", r.object_type).eq("object_id", r.object_id).eq("user_id", personId);
    if (error) throw new Error("A share could not be taken back.");
    removed++;
  }
  return removed;
}

/** Housekeeping: drops the pending shares of this Workspace whose invitation has run out, so they do not wait for the next invite-and-share to be cleaned. Rows hold no content. */
export async function dropExpiredPendingShares(workspaceId: string): Promise<void> {
  const { data } = await db().from("invitations").select("id").eq("workspace_id", workspaceId).lte("expires_at", new Date().toISOString()).limit(500);
  const ids = (data ?? []).map((i) => i.id as number);
  if (ids.length) await db().from("invitation_shares").delete().eq("workspace_id", workspaceId).in("invitation_id", ids).is("applied_at", null);
}
