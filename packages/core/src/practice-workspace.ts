// Making a Practice Workspace, starting it over and deleting it (spec 0063; GLOSSARY: Practice Workspace, Made-up Person):
// for every signed-in person and only their own, one each, from anywhere (a Trial Workspace too). Not on a demo-only
// Installation, never for a Guest, a Made-up Person, a Contact or a key.
// SECURITY: this widened from Installation Admins to every real person. Who may is checked here for every call: the actor
// must be a person with a sign-in, not a Guest only. Starting over and deleting run in one database step that can delete only
// the Practice Workspace made for the person asking (delete_practice_workspace); no other Workspace can be reached by it.
import { Forbidden } from "./actor";
import { db } from "./db";
import { ensureDemoSeeded } from "./demo-reset";
import { DEMO_TAKES_NO_WORKSPACES, refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { recordInstallationEvent } from "./installation-admins";
import { makeFromDemo, PRACTICE_NAME } from "./practice-copy";
import { showcaseOnly } from "./showcase-switch";
import { DEMO_WORKSPACE_ID } from "./team";
import { revokePracticeSlack } from "./slack-connection";
import { forgetWorkspaceKey } from "./workspace-keys";

/** How long a Practice Workspace may take to be made before it is taken for abandoned (its server stopped). */
export const PRACTICE_STALE_MS = 15 * 60_000;
const NOT_YOURS = "Only your own Practice Workspace can be started over or deleted.";

/** A refusal of making or starting over, in words for the person. */
export class PracticeWorkspaceRefused extends Forbidden {
  constructor(message: string) {
    super(message);
    this.name = "PracticeWorkspaceRefused";
  }
}

/** The person acting: only the id counts, and only a real person with a sign-in passes. */
export type PracticeActor = { personId: string };

/** What the settings page shows of the person's Practice Workspace. */
export type PracticeWorkspaceState = {
  /** Why none is offered here, in words, or null where it is. */
  refused: string | null;
  /** The person's own, or null. `ready` is false while it is being made. */
  workspace: { id: string; madeAt: string; ready: boolean; stale: boolean } | null;
  /** The last day the demo holds a value for, when that is more than a week ago: the copy will end there. Null else. */
  demoEndsOn: string | null;
};

/** Why this person is offered none, or null. Throws for anyone who is not a real person of this Installation: a Made-up
 * Person, a Contact, a person with no sign-in, a Guest only. */
async function refusal(actor: PracticeActor): Promise<string | null> {
  await assertRealPerson(actor);
  if (process.env.ZIFFR_DEMO_ONLY === "1") return DEMO_TAKES_NO_WORKSPACES;
  // A person whose account deletion is confirmed gets none (account erasure must not be undone by a new Workspace).
  if (await deletionConfirmed(actor.personId)) return "Your account is waiting to be deleted, so no Practice Workspace is made.";
  return null;
}

/** Whether the person has a confirmed account deletion request. */
async function deletionConfirmed(personId: string): Promise<boolean> {
  const { data, error } = await db().from("account_deletions").select("confirmed_at").eq("person_id", personId).maybeSingle();
  if (error) throw new Error("Your Practice Workspace could not be checked.");
  return !!data?.confirmed_at;
}

/** The id of the person's Practice Workspace, or null: account deletion leaves it out of "you own a Workspace". */
export async function practiceWorkspaceIdOf(personId: string): Promise<string | null> {
  return (await own(personId))?.id ?? null;
}

/** For account deletion only (the job, after the checks): deletes the person's Practice Workspace, being made or not, before
 * the person is erased. Takes no actor: the caller is the deletion run of that person. */
export async function removePracticeWorkspaceForErasure(personId: string): Promise<void> {
  const w = await own(personId);
  if (!w) return;
  await remove(personId, w.id);
  await recordInstallationEvent(personId, "practice_workspace.removed", w.id);
}

/** Throws unless the actor is a person with a sign-in who is no Guest only. A person with no Workspace yet is fine. */
async function assertRealPerson(actor: PracticeActor): Promise<void> {
  const id = String(actor?.personId ?? "").slice(0, 64);
  if (!id) throw new Forbidden(NOT_YOURS);
  const { data: person, error } = await db().from("profiles").select("auth_user_id, made_up_in").eq("id", id).maybeSingle();
  if (error) throw new Error("Your Practice Workspace could not be checked.");
  if (!person?.auth_user_id || person.made_up_in) throw new Forbidden(NOT_YOURS);
  const { data: roles, error: roleError } = await db().from("memberships").select("role").eq("user_id", id);
  if (roleError) throw new Error("Your Practice Workspace could not be checked.");
  // A Guest sees only what is shared with them and makes nothing (GLOSSARY: Workspace Role).
  if ((roles ?? []).length && (roles ?? []).every((r) => r.role === "guest")) throw new Forbidden(NOT_YOURS);
}

/** The person's own Practice Workspace as stored, or null. */
async function own(personId: string): Promise<{ id: string; createdAt: string; importingAt: string | null } | null> {
  const { data, error } = await db().from("workspaces").select("id, created_at, importing_at").eq("practice_for", personId).maybeSingle();
  if (error) throw new Error("Your Practice Workspace could not be read.");
  return data ? { id: data.id as string, createdAt: data.created_at as string, importingAt: (data.importing_at as string | null) ?? null } : null;
}

/** The demo's last day with a value, when it is old. Only the demo's dates are read. */
async function demoEnd(now: Date): Promise<string | null> {
  const { data } = await db().from("observations").select("period_start").eq("workspace_id", DEMO_WORKSPACE_ID).order("period_start", { ascending: false }).limit(1).maybeSingle();
  const last = (data?.period_start as string | undefined) ?? null;
  return last && now.getTime() - Date.parse(`${last}T00:00:00Z`) > 8 * 86_400_000 ? last : null;
}

/** Whether a Practice Workspace that is not ready has been made so long that Start over works (PRACTICE_STALE_MS). */
function isStale(importingAt: string | null, now: Date): boolean {
  return importingAt !== null && now.getTime() - Date.parse(importingAt) >= PRACTICE_STALE_MS;
}

/** The person's own Practice Workspace in three facts, for the switcher and First Steps: its id (their own), whether it is
 * ready and whether a half-made one may be started over. Nothing of anyone else's; null when they have none. */
export async function practiceWorkspaceStatus(personId: string, now = new Date()): Promise<{ id: string; ready: boolean; stale: boolean } | null> {
  const w = await own(String(personId ?? "").slice(0, 64));
  return w ? { id: w.id, ready: w.importingAt === null, stale: isStale(w.importingAt, now) } : null;
}

/** The person's Practice Workspace and whether one is offered here. The person's own only. */
export async function practiceWorkspaceState(actor: PracticeActor, now = new Date()): Promise<PracticeWorkspaceState> {
  const refused = await refusal(actor);
  const w = await own(actor.personId);
  return { refused, workspace: w ? { id: w.id, madeAt: w.createdAt, ready: w.importingAt === null, stale: isStale(w.importingAt, now) } : null, demoEndsOn: refused ? null : await demoEnd(now) };
}

/** Deletes the person's own Practice Workspace with its key and the rows made for it. Refuses any other. */
async function remove(personId: string, workspaceId: string): Promise<void> {
  // A Slack bot the Practice Workspace connected earlier is revoked at Slack first: once it is deleted its token cannot be opened.
  await revokePracticeSlack(workspaceId);
  forgetWorkspaceKey(workspaceId);
  const { data, error } = await db().rpc("delete_practice_workspace", { p_workspace: workspaceId, p_person: personId });
  forgetWorkspaceKey(workspaceId);
  if (error) throw new Error("The Practice Workspace could not be deleted.");
  if (data !== true) throw new Forbidden(NOT_YOURS);
}

/** Makes sure the demo has something to copy, before anything of the person's is touched; a server where the demo is not
 * offered may never have filled it. */
async function readySource(): Promise<void> {
  // Where only Showcases live no Practice Workspace is made (createPlace refuses), so the demo is not filled for one.
  if (showcaseOnly()) return;
  try {
    await ensureDemoSeeded();
  } catch (e) {
    console.error("The demo could not be filled for a Practice Workspace:", (e as Error).message);
    throw new PracticeWorkspaceRefused("The Practice Workspace could not be made. Try again in a minute.");
  }
}

/** Replaces nothing yet: deletes the person's own Practice Workspace if nothing was ever put into it (one made while the demo
 * was empty), so that it can be made again. The database checks and deletes in one locked step and records the removal;
 * the demo is filled first, and only for one that looks untouched. */
async function removeIfUntouched(personId: string, workspaceId: string): Promise<void> {
  const about = { p_workspace: workspaceId, p_person: personId, p_name: PRACTICE_NAME };
  const looked = await db().rpc("practice_workspace_untouched", about);
  if (looked.error) throw new Error("Your Practice Workspace could not be checked.");
  if (looked.data !== true) return;
  await readySource();
  const removed = await db().rpc("remove_untouched_practice_workspace", about);
  if (removed.error) throw new Error("Your Practice Workspace could not be deleted.");
  if (removed.data === true) forgetWorkspaceKey(workspaceId);
}

/** Makes and fills a new one, then opens it for use; a half-made one is deleted whatever goes wrong. */
async function build(personId: string): Promise<string> {
  let made: string | null = null;
  try {
    const id = await makeFromDemo(personId, (workspaceId) => (made = workspaceId));
    const { error } = await db().from("workspaces").update({ importing_at: null }).eq("id", id).eq("practice_for", personId);
    if (error) throw new Error("The Practice Workspace could not be opened for use.");
    return id;
  } catch (e) {
    // Another request made one first: the database keeps one per person.
    if (!made && (await own(personId))) throw new PracticeWorkspaceRefused("Your Practice Workspace is being made already.");
    if (made) await remove(personId, made).catch((u) => console.error("A half-made Practice Workspace could not be deleted:", (u as Error).message));
    console.error("A Practice Workspace could not be made:", (e as Error).message);
    throw new PracticeWorkspaceRefused("The Practice Workspace could not be made. Nothing of it was kept.");
  }
}

/** The person's own Practice Workspace, which must be the one whose id they confirmed (a page left open from before never deletes
 * the one made since) and not still being made. */
async function ownConfirmed(personId: string, workspaceId: string, now: Date) {
  const w = await own(personId);
  if (!w || w.id !== workspaceId) throw new Forbidden(NOT_YOURS);
  if (w.importingAt !== null && now.getTime() - Date.parse(w.importingAt) < PRACTICE_STALE_MS) throw new PracticeWorkspaceRefused("Your Practice Workspace is being made already.");
  return w;
}

/** Makes the person's Practice Workspace as a copy of the demo and returns its id. Any person with a sign-in, one each. */
export async function makePracticeWorkspace(actor: PracticeActor, now = new Date()): Promise<string> {
  const refused = await refusal(actor);
  if (refused) throw new PracticeWorkspaceRefused(refused);
  refuseNewWorkspaceInDemoOnly();
  const w = await own(actor.personId);
  if (w) {
    if (w.importingAt === null) throw new PracticeWorkspaceRefused("You have a Practice Workspace already. Open it, or start it over.");
    if (now.getTime() - Date.parse(w.importingAt) < PRACTICE_STALE_MS) throw new PracticeWorkspaceRefused("Your Practice Workspace is being made already.");
  }
  await readySource();
  if (w) await remove(actor.personId, w.id);
  const id = await build(actor.personId);
  await db().from("profiles").update({ practice_offered_at: new Date().toISOString() }).eq("id", actor.personId);
  await recordInstallationEvent(actor.personId, "practice_workspace.made", id);
  return id;
}

/** Deletes the named Practice Workspace, which must be the person's own, and makes a fresh one; returns the new id. */
export async function startOverPracticeWorkspace(actor: PracticeActor, workspaceId: string, now = new Date()): Promise<string> {
  const refused = await refusal(actor);
  if (refused) throw new PracticeWorkspaceRefused(refused);
  refuseNewWorkspaceInDemoOnly();
  const w = await ownConfirmed(actor.personId, workspaceId, now);
  await readySource();
  // Each way to oneself is switched off first, which ends its connection (a Slack token is revoked at Slack).
  await remove(actor.personId, w.id);
  await recordInstallationEvent(actor.personId, "practice_workspace.removed", w.id);
  const id = await build(actor.personId);
  await recordInstallationEvent(actor.personId, "practice_workspace.made", id);
  return id;
}

/** Deletes the person's own Practice Workspace for good, with its key and its made-up people, after they confirmed its id.
 * No new one is made by itself afterwards (the mark on the person stays); they may make one again. Never another's. */
export async function deletePracticeWorkspace(actor: PracticeActor, workspaceId: string, now = new Date()): Promise<void> {
  await assertRealPerson(actor);
  const w = await ownConfirmed(actor.personId, workspaceId, now);
  await remove(actor.personId, w.id);
  // Whatever happens next, none is made by itself again.
  await db().from("profiles").update({ practice_offered_at: new Date().toISOString() }).eq("id", actor.personId);
  await recordInstallationEvent(actor.personId, "practice_workspace.removed", w.id);
}

/** At a person's first sign-in: makes their Practice Workspace once, by itself, when the Installation is no demo and they
 * have none and none was ever offered. Never throws and never waits for anyone: the caller runs it in the background. The
 * mark is claimed in one conditional update, so two sign-ins at once make one; a failed attempt gives the mark back. */
export async function offerPracticeWorkspaceAtSignIn(actor: PracticeActor): Promise<void> {
  const id = String(actor?.personId ?? "").slice(0, 64);
  try {
    if (!id || process.env.ZIFFR_DEMO_ONLY === "1") return;
    await assertRealPerson({ personId: id });
    // One made while the demo was empty (a server with ZIFFR_DEMO=0 before the demo was filled for this): replaced.
    const empty = await own(id);
    if (empty && empty.importingAt === null) await removeIfUntouched(id, empty.id);
    const { data: claimed, error } = await db().from("profiles").update({ practice_offered_at: new Date().toISOString() }).eq("id", id).is("practice_offered_at", null).select("id");
    if (error || !claimed?.length) return;
    try {
      if (await own(id)) return;
      await makePracticeWorkspace({ personId: id });
    } catch (e) {
      await db().from("profiles").update({ practice_offered_at: null }).eq("id", id);
      throw e;
    }
  } catch (e) {
    console.error("A Practice Workspace was not made at sign-in:", (e as Error).message);
  }
}

/** Tables whose rows connected a Practice Workspace to a chat app; a Practice Workspace has none any more (spec 0129). */
const CHAT_TABLES = ["slack_install_states", "slack_links", "slack_link_codes", "telegram_workspaces", "telegram_links", "telegram_link_codes", "teams_connections", "teams_links", "teams_link_codes", "whatsapp_links", "whatsapp_link_codes", "whatsapp_opt_outs", "practice_ways"] as const;

/** One-off, for Practice Workspaces made before the Inbox: revokes a Slack install at Slack, then clears every chat link, code,
 * connection and "send here" switch of every Practice Workspace. Safe to run again. Returns how many Practice Workspaces it went through. */
export async function closeChatWaysOfPracticeWorkspaces(): Promise<number> {
  const { data } = await db().from("workspaces").select("id").not("practice_for", "is", null).is("showcase_id", null);
  for (const w of data ?? []) {
    const id = w.id as string;
    await revokePracticeSlack(id);
    for (const table of CHAT_TABLES) {
      const { error } = await db().from(table).delete().eq("workspace_id", id);
      if (error) throw new Error(`${table} of a Practice Workspace could not be cleared.`);
    }
  }
  return (data ?? []).length;
}
