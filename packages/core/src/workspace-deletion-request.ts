// Deleting a Workspace on request (spec 0084 decision 6, ticket B10; spec 0071; GLOSSARY: Workspace Deletion Request). An
// Owner of the Workspace (from its settings), or an Installation Admin (core only for now), types the Workspace's name and
// asks. The request waits seven days, which no one shortens (the table forbids it); every Owner is emailed at once and a
// day before, with how to take the Workspace Export and how to cancel, and any Owner may cancel. The job decides
// again on the day (still requested, not the demo or a Practice Workspace, no Size paid through Ziffr Cloud) and then
// destroys the Workspace Key first and deletes the Workspace. The Installation's audit keeps its id, never its name, and
// the operator never receives an export or any content: the emails name only the Workspace to its own Owners.
// Security: the typed name is compared on the server with an attempt cap per person; ids are validated; nothing here
// reads a Metric, value or note.
import { settlePaidPlanOfWorkspace } from "./paid-plan";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deliverEmailNotice } from "./deliveries";
import { actingAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { isPracticeWorkspace } from "./practice";
import { ServerFault } from "./server-fault";
import { DEMO_WORKSPACE_ID } from "./team";
import { deleteWorkspaceWith } from "./unused-workspaces";

/** Days a deletion request waits. Never shortened, by an Owner or an Installation Admin. */
export const WORKSPACE_DELETION_WAIT_DAYS = 7;
/** Wrong names one person may type in an hour before they must wait. */
export const DELETION_NAME_TRIES_PER_HOUR = 5;
/** Requests one Installation Admin may make in an hour. */
export const ADMIN_WORKSPACE_DELETIONS_PER_HOUR = 10;
/** Minutes a started run holds the request, so two runs at once do not both delete. */
const RUN_LEASE_MINUTES = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED = "Ziffr could not do that. Try again.";
const DAY = 86_400_000;
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

/** Why a Workspace may not be deleted on request, or null. Reads no content: the Workspace's kind and whether Ziffr Cloud set its limit. */
async function whyNot(workspaceId: string): Promise<string | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return "The demo cannot be deleted.";
  if (await isPracticeWorkspace(workspaceId)) return "A Practice Workspace is deleted with Start over, not here.";
  const { data, error } = await db().from("workspace_limits").select("set_by").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new ServerFault(FAILED);
  if (data?.set_by === "cloud") return "This Workspace has a paid Size. Cancel the Size first, then ask again.";
  return null;
}

/** True when `typed` is exactly `name`: the same letters, case and accents (Unicode-normalised), ignoring spaces at the ends.
 * Local rather than the Installation's typed-name check, which is for Installation Admins only; an Owner asks here. */
export function sameTypedName(typed: unknown, name: string): boolean {
  if (typeof typed !== "string" || typed.length > 400 || !name.trim()) return false;
  return typed.trim().normalize("NFC") === name.trim().normalize("NFC");
}

/** Counts a wrong name for the person and refuses once they have typed too many in the hour. */
async function nameAttempts(personId: string, workspaceId: string, typed: unknown, name: string): Promise<void> {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count, error } = await db().from("installation_audit_events").select("id", { count: "exact", head: true }).eq("actor_id", personId.slice(0, 64)).eq("kind", "workspace.name_refused").gte("at", since);
  if (error) throw new ServerFault(FAILED);
  if ((count ?? 0) >= DELETION_NAME_TRIES_PER_HOUR) throw new Refused("Too many wrong names. Try again in an hour.");
  if (!sameTypedName(typed, name)) {
    await recordInstallationEvent(personId, "workspace.name_refused", workspaceId);
    throw new Refused("Type the Workspace's name exactly to confirm.");
  }
}

/** The Owners' words: the day, how to take the Workspace Export, how to cancel. Names only the Workspace, to its own Owners. */
const wordsFor = (name: string, runAt: string, reminder: boolean) =>
  `${reminder ? `Tomorrow, ${day(runAt)},` : `On ${day(runAt)}`} the Workspace "${name}" will be deleted with all its Metrics, values, dashboards and decks, and its key destroyed, so nothing of it can be read again. ` +
  "To keep a copy, open Workspace settings and take the Workspace Export before that day. If this is a mistake, any Owner can open Workspace settings and choose Cancel deletion; nothing is deleted then.";

/** Emails every Owner of the Workspace. A failure for one never keeps the others from being told. Returns how many were told. */
async function emailOwners(workspaceId: string, subject: string, text: string): Promise<number> {
  const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
  let told = 0;
  for (const o of owners ?? []) {
    try {
      if ((await deliverEmailNotice(workspaceId, { recipientId: o.user_id as string, subject, text, link: "/settings/workspace" })) !== null) told++;
    } catch {
      console.error("Workspace deletion: an Owner could not be told");
    }
  }
  return told;
}

async function tellOwners(workspaceId: string, name: string, runAt: string, reminder: boolean): Promise<void> {
  await emailOwners(workspaceId, reminder ? "Your Ziffr Workspace will be deleted tomorrow" : "Your Ziffr Workspace will be deleted", wordsFor(name, runAt, reminder));
}

/** Tells every Owner an Installation Admin cancelled the request to delete the Workspace: it stays and nothing was deleted.
 * Names only the Workspace, to its own Owners, and not the admin. True when at least one Owner was told; never throws. */
export async function tellOwnersCancelledByAdmin(workspaceId: string, name: string): Promise<boolean> {
  try {
    return (await emailOwners(workspaceId, "Your Ziffr Workspace will not be deleted",
      `An Installation Admin cancelled the request to delete the Workspace "${name}". The Workspace stays and nothing was deleted. If you still want it deleted, an Owner can ask again in Workspace settings.`)) > 0;
  } catch {
    console.error("Workspace deletion: the cancellation email was not sent");
    return false;
  }
}

async function start(workspaceId: string, by: string, byAdmin: boolean, name: string): Promise<{ runAt: string }> {
  const { data, error } = await db().from("workspace_deletions").insert({ workspace_id: workspaceId, requested_by: by, by_installation_admin: byAdmin }).select("run_at").single();
  if (error) {
    if (error.code === "23505") throw new Refused("This Workspace is already waiting to be deleted.");
    throw new ServerFault(FAILED);
  }
  const runAt = data.run_at as string;
  await recordInstallationEvent(by, byAdmin ? "workspace.deletion_requested_admin" : "workspace.deletion_requested", workspaceId);
  await tellOwners(workspaceId, name, runAt, false);
  return { runAt };
}

/** An Owner asks to delete the Workspace, typing its name. The Workspace Export is offered first on the page. Never a key. */
export async function requestWorkspaceDeletion(actor: Actor, typedName: unknown): Promise<{ runAt: string }> {
  refuseInDemo(actor);
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner can delete the Workspace.");
  const refusal = await whyNot(actor.workspaceId);
  if (refusal) throw new Refused(refusal);
  const { data: ws, error } = await db().from("workspaces").select("name").eq("id", actor.workspaceId).single();
  if (error) throw new ServerFault(FAILED);
  const name = String(ws.name ?? "");
  await nameAttempts(actor.personId, actor.workspaceId, typedName, name);
  return start(actor.workspaceId, actor.personId, false, name);
}

/** An Installation Admin asks to delete a Workspace, typing its name (the operator screen comes with the fresh check).
 * The operator gets no export and no content: only that the request was made and the day. */
export async function requestWorkspaceDeletionAsAdmin(actor: InstallationActor, workspaceId: unknown, typedName: unknown): Promise<{ runAt: string }> {
  await actingAdmin(actor, { fresh: true });
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId)) throw new Refused("There is no such Workspace any more.");
  const refusal = await whyNot(workspaceId);
  if (refusal) throw new Refused(refusal);
  const { data: ws, error } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  if (error) throw new ServerFault(FAILED);
  if (!ws) throw new Refused("There is no such Workspace any more.");
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await db().from("installation_audit_events").select("id", { count: "exact", head: true }).eq("actor_id", actor.personId.slice(0, 64)).eq("kind", "workspace.deletion_requested_admin").gte("at", since);
  if ((count ?? 0) >= ADMIN_WORKSPACE_DELETIONS_PER_HOUR) throw new Refused(`At most ${ADMIN_WORKSPACE_DELETIONS_PER_HOUR} deletions an hour. Try again later.`);
  await nameAttempts(actor.personId, workspaceId, typedName, String(ws.name ?? ""));
  return start(workspaceId, actor.personId, true, String(ws.name ?? ""));
}

/** The day this Workspace will be deleted, for its Owners and Admins; null for anyone else or when nothing waits. */
export async function workspaceDeletionNotice(actor: Actor): Promise<{ runAt: string } | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return null;
  const { data } = await db().from("workspace_deletions").select("run_at").eq("workspace_id", actor.workspaceId).maybeSingle();
  return data ? { runAt: data.run_at as string } : null;
}

/** Cancels a waiting deletion: any Owner (an Admin sees the day, not the button). Nothing to cancel is not an error. */
export async function cancelWorkspaceDeletion(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only Owners cancel a deletion.");
  // Whatever the run state: the database step locks the request row, so a cancel at the same time either wins or waits.
  const { data, error } = await db().from("workspace_deletions").delete().eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new ServerFault(FAILED);
  if (data?.length) {
    await recordInstallationEvent(actor.personId, "workspace.deletion_cancelled", actor.workspaceId);
    // A paid plan left this trial alone while its deletion waited (#2133).
    await settlePaidPlanOfWorkspace(actor.workspaceId);
    return;
  }
  // Nothing removed: either nothing waited, or a run got there first and the Workspace is gone.
  const { data: still } = await db().from("workspaces").select("id").eq("id", actor.workspaceId).maybeSingle();
  if (!still) throw new Refused("It is already being deleted.");
}

/** Reminds every Owner a day before. The claim is made in the update itself, so two runs never send two. */
export async function sendWorkspaceDeletionReminders(): Promise<number> {
  const now = Date.now();
  const { data, error } = await db().from("workspace_deletions").update({ reminder_sent_at: new Date(now).toISOString() })
    .is("reminder_sent_at", null).is("run_started_at", null).gt("run_at", new Date(now).toISOString()).lte("run_at", new Date(now + DAY).toISOString()).select("workspace_id, run_at");
  if (error) return 0;
  for (const r of data ?? []) {
    const { data: ws } = await db().from("workspaces").select("name").eq("id", r.workspace_id as string).maybeSingle();
    await tellOwners(r.workspace_id as string, String(ws?.name ?? "your Workspace"), r.run_at as string, true);
  }
  return data?.length ?? 0;
}

/** What one run did for one Workspace. */
export type WorkspaceDeletionRun = "deleted" | "refused" | "failed" | "busy" | "none";

/** Runs one due request: decides again (the database also does, under the Workspace's lock), then deletes with the key
 * destroyed first. A request the Workspace can no longer take (a paid Size appeared) ends and is audited by id. */
export async function runWorkspaceDeletion(workspaceId: string): Promise<WorkspaceDeletionRun> {
  const now = Date.now();
  const lapsed = new Date(now - RUN_LEASE_MINUTES * 60_000).toISOString();
  const { data: claimed, error } = await db().from("workspace_deletions").update({ run_started_at: new Date(now).toISOString() })
    .eq("workspace_id", workspaceId).lte("run_at", new Date(now).toISOString()).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("workspace_id");
  if (error) throw new ServerFault(FAILED);
  if (!claimed?.length) return (await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle()).data ? "busy" : "none";
  try {
    const why = await whyNot(workspaceId);
    if (why) {
      await db().from("workspace_deletions").delete().eq("workspace_id", workspaceId);
      await db().from("installation_audit_events").insert({ actor_id: null, actor_name: "Ziffr", kind: "workspace.deletion_refused", subject: workspaceId });
      return "refused";
    }
    const done = await deleteWorkspaceWith(workspaceId, () => db().rpc("delete_requested_workspace", { p_workspace: workspaceId }), true);
    return done ? "deleted" : "refused";
  } catch {
    await db().from("workspace_deletions").update({ run_started_at: null }).eq("workspace_id", workspaceId);
    return "failed";
  }
}

/** The job: reminders, then every request whose day has come. Answers only counts. */
export async function runDueWorkspaceDeletions(): Promise<Record<WorkspaceDeletionRun, number>> {
  const counts: Record<WorkspaceDeletionRun, number> = { deleted: 0, refused: 0, failed: 0, busy: 0, none: 0 };
  await sendWorkspaceDeletionReminders().catch(() => 0);
  const { data, error } = await db().from("workspace_deletions").select("workspace_id").lte("run_at", new Date().toISOString()).order("run_at", { ascending: true }).limit(50);
  if (error) throw new ServerFault(FAILED);
  for (const r of data ?? []) counts[await runWorkspaceDeletion(r.workspace_id as string).catch(() => "failed" as const)]++;
  return counts;
}
