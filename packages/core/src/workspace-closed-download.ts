// What the Owners and Admins of a Closed Workspace may still do (GLOSSARY: Closed Workspace; spec 0084 decision 4):
// download it. A closed Workspace opens for nobody, so there is no Actor the usual way; this makes one from the person's
// own membership, only while the Workspace is closed, and only for the download functions, which check the role again.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlocked, personBlockedIn } from "./user-block";

/** The Actor for downloading a closed Workspace, or Forbidden: only its Owners and Admins, who are not blocked, and not while
 * an import is still filling it (the file would be incomplete). One that is being deleted may still be downloaded. */
export async function closedWorkspaceActor(personId: string, workspaceId: unknown): Promise<Actor> {
  const ws = String(workspaceId).slice(0, 64);
  const no = () => new Forbidden("Only Owners and Admins of a closed Workspace can download it here.");
  if (ws === DEMO_WORKSPACE_ID) throw no();
  const { data, error } = await db().from("memberships").select("role, workspaces!inner(closed_by_admin_at)").eq("workspace_id", ws).eq("user_id", personId).not("workspaces.closed_by_admin_at", "is", null).is("workspaces.importing_at", null).maybeSingle();
  // Fails closed: an unreadable membership or block is a refusal.
  if (error || (data?.role !== "owner" && data?.role !== "admin")) throw no();
  if ((await personBlocked(personId)) || (await personBlockedIn(personId, ws))) throw no();
  return { personId, workspaceId: ws, role: data.role };
}
