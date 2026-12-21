// The chat connection a Practice Workspace borrows (spec 0063; GLOSSARY: Practice Workspace, Connection). A person who
// already connected Slack or WhatsApp in a real Workspace of theirs does not connect it a second time for their Practice
// Workspace: one Slack team belongs to one Installation or Organisation, and a WhatsApp number to one connection. The
// Practice Workspace uses that Workspace's connection, its home, and links only the person's own account to it, by a code.
// SECURITY: borrowing gives no reach into the home Workspace (nothing of it is read or listed), and it holds only while
// the person is still an Owner or Admin of the home and the home is an ordinary Workspace. The home is checked afresh
// every time; nothing here is trusted from a browser or a message.
import { db } from "./db";
import { personBlockedIn } from "./user-block";
import { isShowcaseWorkspace, practiceFor, wayOpen } from "./practice";

/** The ways whose connection a Practice Workspace borrows from a real Workspace of its person. */
export type HomedWay = "slack" | "teams" | "whatsapp";

/** Whether this Workspace is an ordinary one where the person is an Owner or Admin, so it may serve as a home. */
async function mayBeHome(homeId: string, personId: string): Promise<boolean> {
  if ((await practiceFor(homeId)) !== null || (await isShowcaseWorkspace(homeId))) return false;
  // Not a closed or importing Workspace, and not one the person is blocked in (an Organisation Block, spec 0114).
  // Nor one whose trial ended or that was closed for a cancelled plan. Fails closed where any of it cannot be read.
  const { data: home, error } = await db().from("workspaces").select("importing_at, closed_by_admin_at, trial_ends_at, trial_closed_at, closed_because").eq("id", homeId).maybeSingle();
  if (error || !home) return false;
  if (home.importing_at || home.closed_by_admin_at || home.trial_closed_at || home.closed_because) return false;
  if (home.trial_ends_at && new Date(String(home.trial_ends_at)) <= new Date()) return false;
  if (await personBlockedIn(personId, homeId).catch(() => true)) return false;
  const { data } = await db().from("memberships").select("role").eq("workspace_id", homeId).eq("user_id", personId).maybeSingle();
  return data?.role === "owner" || data?.role === "admin";
}

/** The Workspace whose connection a Practice Workspace borrows for a way, or null where it has none (an ordinary
 * Workspace, a way not switched on, a home the person has no role in any more). */
export async function practiceHome(workspaceId: string, way: HomedWay): Promise<string | null> {
  const madeFor = await practiceFor(workspaceId);
  if (!madeFor || !(await wayOpen(workspaceId, way))) return null;
  const { data, error } = await db().from("practice_ways").select("home_workspace_id").eq("workspace_id", workspaceId).eq("way", way).maybeSingle();
  if (error) throw new Error("The home of the way could not be read.");
  const home = (data?.home_workspace_id as string | null) ?? null;
  return home && (await mayBeHome(home, madeFor)) ? home : null;
}

/** The Practice Workspaces that borrow the connection the given Workspaces use, with their way open now: where a message
 * that came in on that connection may also go. Ids only. */
export async function practicesUsing(way: HomedWay, homeIds: string[]): Promise<string[]> {
  if (!homeIds.length) return [];
  const { data, error } = await db().from("practice_ways").select("workspace_id").eq("way", way).in("home_workspace_id", homeIds);
  if (error) throw new Error("The Practice Workspaces could not be read.");
  const out: string[] = [];
  for (const r of data ?? []) if (await practiceHome(r.workspace_id as string, way)) out.push(r.workspace_id as string);
  return out;
}

/** The ordinary Workspaces of the person where they are an Owner or Admin, in the order they joined: where a connection
 * may be borrowed from. Ids only. */
export async function homesOf(personId: string): Promise<string[]> {
  const { data, error } = await db().from("memberships").select("workspace_id").eq("user_id", personId).in("role", ["owner", "admin"]).order("created_at");
  if (error) throw new Error("The Workspaces could not be read.");
  const out: string[] = [];
  for (const m of data ?? []) if (await mayBeHome(m.workspace_id as string, personId)) out.push(m.workspace_id as string);
  return out;
}
