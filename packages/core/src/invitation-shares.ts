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

/** The Shares that now STAND from what an accept made, to be recorded: type, id, current name (for the Audit Log, which seals the name like every other name in it, as for a direct Share) and
 * the level the person holds. Read from the Shares themselves, so one that was taken back or never made is not logged. */
export async function grantedShares(workspaceId: string, personId: string, made: MadeShare[]): Promise<{ type: ObjectType; id: number; name: string; role: ShareRole; fromRole: ShareRole | null }[]> {
  const out: { type: ObjectType; id: number; name: string; role: ShareRole; fromRole: ShareRole | null }[] = [];
  for (const r of made) {
    const table = TABLE[r.type];
    if (!table) continue;
    const { data: share } = await db().from("shares").select("role").eq("workspace_id", workspaceId).eq("object_type", r.type).eq("object_id", r.id).eq("user_id", personId).maybeSingle();
    if (!share) continue;
    const { data: obj } = await db().from(table).select("id, name").eq("id", r.id).eq("workspace_id", workspaceId).maybeSingle();
    const opened = r.type === "metric" ? await openOne("metrics", workspaceId, obj) : obj;
    if (typeof opened?.name === "string") out.push({ type: r.type, id: r.id, name: opened.name, role: share.role as ShareRole, fromRole: r.from_role === "viewer" ? "viewer" : null });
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

/** A Share an accept made or raised; `from_role` is set only when it raised a viewer to editor (older database answers have none). */
export type MadeShare = { type: ObjectType; id: number; from_role?: "viewer" };

/** What accepting an email invitation did, as the database function answers from inside its own transaction: the role the person holds, whether this
 * accept made them a member, and the Shares it created (never one they already had). */
export type Accepted = { result: "gone" | "full" } | { result: "ok"; role: string; joined: boolean; made: MadeShare[] };

/** Makes the Shares an accepted invitation carries for a Guest, only those the Guest rule allows NOW (checked here, fail closed: a thing that cannot be checked gets no Share). The database
 * accept makes none for a Guest; `apply_invitation_shares` makes the checked ones in one step, so a Share a Guest may not have never exists, and a crash before this ran only delays
 * them (opening the invitation again finishes: `acceptInvitation`). Returns what was made (never a Share the person had). Throws only when the database step fails, and then nothing was made. */
export async function finishGuestShares(workspaceId: string, personId: string, invitationId: number): Promise<MadeShare[]> {
  const { data: rows } = await db().from("invitation_shares").select("id").eq("invitation_id", invitationId).eq("workspace_id", workspaceId).is("applied_at", null);
  const ids = await applicableShareIds(invitationId, workspaceId, true);
  if (!rows?.length) return [];
  const { data, error } = await db().rpc("apply_invitation_shares", { p_invitation: invitationId, p_person: personId, p_apply: ids });
  if (error || !Array.isArray(data)) throw new Error("A share could not be made.");
  return data as MadeShare[];
}

/** Housekeeping: drops the pending shares of this Workspace whose invitation has run out, so they do not wait for the next invite-and-share to be cleaned. Rows hold no content. */
export async function dropExpiredPendingShares(workspaceId: string): Promise<void> {
  const { data } = await db().from("invitations").select("id").eq("workspace_id", workspaceId).lte("expires_at", new Date().toISOString()).limit(500);
  const ids = (data ?? []).map((i) => i.id as number);
  if (ids.length) await db().from("invitation_shares").delete().eq("workspace_id", workspaceId).in("invitation_id", ids).is("applied_at", null);
}
