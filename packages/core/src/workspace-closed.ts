// Whether a Workspace is closed by an Installation Admin (GLOSSARY: Closed Workspace). Only a question, with no
// dependencies of its own, so trials.ts, the Webhook rules and sign-in can all ask it. It answers a Workspace id with a
// yes or no and, for the members' own notice, the words of whom to ask; nothing a Workspace holds.
import { db } from "./db";

/** What members are told, the one sentence, with whom to ask. */
export const closedWords = (contact: string): string => `This Workspace is closed. Ask ${contact}.`;

/** Why a Delivery stays in the Outbox while its Workspace is closed. */
export const CLOSED_HOLDS_BACK = "Kept in the Outbox: this Workspace is closed.";

/** Whether the Workspace is closed. Throws when that cannot be read: what asks it fails closed, nothing acts on a guess. */
export async function workspaceClosed(workspaceId: string): Promise<boolean> {
  const { data, error } = await db().from("workspaces").select("closed_by_admin_at").eq("id", String(workspaceId)).maybeSingle();
  if (error) throw new Error("Ziffr could not check whether this Workspace is open. Try again in a moment.");
  return Boolean(data?.closed_by_admin_at);
}

/** The Workspaces of one person that are closed, with the words to show: the person's own memberships only, so a
 * member reads nothing but the name of a Workspace they belong to and whom to ask. */
export async function closedWorkspacesOf(personId: string): Promise<{ id: string; name: string; contact: string; role: string }[]> {
  const { data, error } = await db().from("memberships").select("role, workspaces!inner(id, name, closed_by_admin_at, closed_contact)").eq("user_id", String(personId).slice(0, 64)).not("workspaces.closed_by_admin_at", "is", null);
  if (error) throw new Error("Ziffr could not read your Workspaces. Try again in a moment.");
  return (data ?? []).map((m) => {
    const w = m.workspaces as unknown as { id: string; name: string; closed_contact: string | null };
    return { id: w.id, name: w.name, contact: w.closed_contact ?? "the Installation Admin", role: m.role as string };
  });
}
