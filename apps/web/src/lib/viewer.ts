import "server-only";
// Who is looking, and in which Workspace (GLOSSARY: Workspace, Workspace Role, Demo Mode). Signed in: the person
// behind the session, in the workspace they chose among their memberships. In Demo Mode: the "view as" cookie, in
// the demo workspace, as one of its made-up people (ADR 0005).
import type { Stage } from "@ziffr/core/stage";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor, WorkspaceRoleName } from "@ziffr/core/actor";
import { practiceWorkspaceStatus } from "@ziffr/core/practice-workspace";
import { touchWorkspace } from "@ziffr/core/unused-workspaces";
import { closedWorkspacesOf } from "@ziffr/core/workspace-closed";
import { membershipOf } from "@ziffr/core/workspace-row";
import "./request-memo";
import { db } from "./db";
import { isDemo, personFor, sessionUser, showcaseVisit } from "./auth";

export const VIEWER_COOKIE = "ziffr-viewer";
/** Which of their workspaces a signed-in person is looking at. */
export const WORKSPACE_COOKIE = "ziffr-workspace";

/** The demo workspace that holds the prototype's data (see the workspaces migration). */
export const DEMO_WORKSPACE_ID = "d3e00000-0000-4000-8000-000000000001";

/** The person looking. Outside Demo Mode, someone without a session is sent to sign in. Once per request. */
export const viewerId = cache(async (): Promise<string> => {
  if (await isDemo()) {
    // Only ever one of the demo's own people, whatever the cookie says: a demo visit never acts as a real person.
    const wanted = (await cookies()).get(VIEWER_COOKIE)?.value ?? "sara";
    const { data } = await db.from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("user_id", wanted).maybeSingle();
    return data ? wanted : "sara";
  }
  // A Showcase visit: the one made-up person of the session, never anyone else.
  const visit = await showcaseVisit();
  if (visit) return visit.personId;
  const user = await sessionUser();
  if (!user) redirect("/login");
  return personFor(user);
});

/** The workspaces the person belongs to, with their role in each. Read once per request and person (React cache: it
 * lives for one render only and is keyed by the person, so it never reaches another request or person). */
export const myWorkspaces = cache(async (personId: string) => {
  // The demo is visited, never joined: it is not one of anyone's own workspaces.
  // A Workspace still being filled by an import (spec 0040) is nobody's yet: its Owner reaches it when the job is done.
  // A Workspace an Installation Admin closed is none of theirs either, for as long as it is closed: nobody signs in to it.
  const { data } = await db.from("memberships").select("role, workspaces!inner(id, name, organisation_id, importing_at, closed_by_admin_at, practice_for, stage)").eq("user_id", personId).neq("workspace_id", DEMO_WORKSPACE_ID).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).order("created_at");
  // An Organisation Block (spec 0114) takes the Organisation's Workspaces out of this list: nothing else in the app can then open one.
  const { data: paused, error: pausedError } = await db.rpc("organisation_blocks_of", { p_person: personId });
  if (pausedError) throw new Error("Ziffr could not check this account. Try again in a moment."); // fail closed: an unread block never means "not blocked"
  const pausedBy = new Set(((paused ?? []) as { organisation_id: string }[]).map((o) => o.organisation_id));
  return (data ?? []).filter((m) => !pausedBy.has((m.workspaces as unknown as { organisation_id: string }).organisation_id))
    .map((m) => { const w = m.workspaces as unknown as { id: string; name: string; practice_for: string | null; stage: Stage | null }; return { ...w, practice: w.practice_for !== null, role: m.role as WorkspaceRoleName }; });
});

/** The person's own Practice Workspace: its id, whether it is ready and whether a half-made one may be started over; null when
 * they have none. Once per request: the shell, First Steps and the profile page may all ask. Their own, never another's. */
export const myPracticeStatus = cache((personId: string) => practiceWorkspaceStatus(personId));

/** Whether the person's own Practice Workspace is still being made, for the Workspace switcher; never in the demo or a Showcase visit. */
export async function practiceBeingMade(person: string | null | undefined, demo: boolean, visit: unknown): Promise<boolean> {
  if (!person || demo || visit) return false;
  return myPracticeStatus(person).then((p) => p !== null && !p.ready).catch(() => false);
}

/** The workspaces that are not the person's Practice Workspace: what "has a Workspace" means for First Steps and the default
 * choice. Someone with only a Practice Workspace still has to make their first real one. */
export async function myRealWorkspaces(personId: string) {
  return (await myWorkspaces(personId)).filter((w) => !w.practice);
}

/** The workspace being looked at: the one chosen, if the person belongs to it, else their first. Someone with no
 * workspace yet is sent to create one. Once per request. */
export const currentWorkspaceId = cache(async (): Promise<string> => {
  if (await isDemo()) return DEMO_WORKSPACE_ID;
  const mine = await myWorkspaces(await viewerId());
  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  // A Practice Workspace is never the default: it is opened by choice (the switcher, or its own button), so a person who has
  // only that one is still sent to make a first Workspace of their own.
  const real = mine.filter((w) => !w.practice);
  if (!real.length && !mine.some((w) => w.id === chosen && w.practice)) {
    // Someone whose Workspaces are all closed is told so, with whom to ask, not sent to make a new one.
    const person = await viewerId();
    if ((await closedWorkspacesOf(person)).length) redirect("/closed");
    // Someone paused by an Organisation is told so, with whom to ask (spec 0114).
    const { data: paused, error: pausedError } = await db.rpc("organisation_blocks_of", { p_person: person });
    if (pausedError) throw new Error("Ziffr could not check this account. Try again in a moment.");
    if ((paused ?? []).length) redirect("/paused");
    redirect("/welcome");
  }
  return (mine.find((w) => w.id === chosen) ?? real[0]).id;
});

/** The signed-in person acting in one of their workspaces named in a form (the consent screen, spec 0023), never
 * during a demo visit; refuses a workspace they do not belong to. */
export async function actorIn(workspaceId: string): Promise<Actor> {
  if (await isDemo()) throw new Error("Leave the demo first: assistants connect only to your own workspaces.");
  const personId = await viewerId();
  const mine = await myWorkspaces(personId);
  const w = mine.find((x) => x.id === String(workspaceId));
  if (!w) throw new Error("Pick one of your workspaces.");
  return { personId, workspaceId: w.id, role: w.role };
}

/** The person looking when there is one with a Workspace, else null: for a page that opens without signing in (the form
 * link), so it never sends anyone to sign in. */
// uncached: a thin wrapper over the cached currentActor
export async function optionalActor(): Promise<Actor | null> {
  if (!(await isDemo())) {
    if (await showcaseVisit()) return currentActor();
    const user = await sessionUser();
    if (!user || !(await myRealWorkspaces(await personFor(user))).length) return null;
  }
  return currentActor();
}

/** The person, workspace and Workspace Role together; refuses someone who is not a member of the workspace. Once per
 * request: the shell and the page both ask, and each ask was a read of the membership (React cache, one render only). */
export const currentActor = cache(async (): Promise<Actor> => {
  const [personId, workspaceId] = await Promise.all([viewerId(), currentWorkspaceId()]);
  const data = await membershipOf(workspaceId, personId);
  if (!data) throw new Error("Not a member of this workspace.");
  // A signed-in person's page or action is use of the Workspace (spec 0029); the demo's visitors are nobody.
  if (!(await isDemo())) await touchWorkspace(workspaceId);
  return { personId, workspaceId, role: data.role as WorkspaceRoleName };
});
