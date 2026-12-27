// Deleting a Workspace on request (spec 0084 decision 6, ticket B10; spec 0071; GLOSSARY: Workspace Deletion Request). An
// Owner of the Workspace (from its settings), or an Installation Admin (core only for now), types the Workspace's name and
// asks. The request waits seven days, which the table forbids to shorten; any Owner may instead delete at once
// (deleteWorkspaceNow; an Installation Admin never), and the other Owners are then told. For a request, every Owner is
// emailed at once and a day before, with how to take the Workspace Export and how to cancel, and any Owner may cancel. The job decides
// again on the day (still requested, not the demo or a Practice Workspace, no plan paid through Ziffr Cloud, and, for a
// person's request, not the last Workspace of an Organisation with a running plan) and then
// destroys the Workspace Key first and deletes the Workspace. The Installation's audit keeps its id, never its name, and
// the operator never receives an export or any content: the emails name only the Workspace to its own Owners.
// Security: the typed name is compared on the server with an attempt cap per person; ids are validated; nothing here
// reads a Metric, value or note.
import { mailName } from "./mail-links";
import { settlePaidPlanOfWorkspace, planDayStillComing } from "./paid-plan";
import { ziffrEmailHtml } from "./branded-email";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deliverEmailNotice } from "./deliveries";
import { actingAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { isPracticeWorkspace, isShowcaseWorkspace } from "./practice";
import { ServerFault } from "./server-fault";
import { DEMO_WORKSPACE_ID } from "./team";
import { deleteWorkspaceWith } from "./unused-workspaces";

/** Days a deletion request waits. The request itself is never shortened; an Owner who will not wait uses Delete now. */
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

/** The refusal for the last Workspace of an Organisation with a running plan. It holds until the plan has ended, or until
 * Ziffr Cloud says the plan is going to end. */
export const LAST_PAID_WORKSPACE =
  "This is the last Workspace of a running plan. The Billing Owner cancels the plan first, under Settings, Plan and billing. You can delete the Workspace as soon as the plan is cancelled.";

/** Whether deleting would leave a running plan without a Workspace; the database decides, as it does again when deleting. */
async function holdsPaidPlan(workspaceId: string, waitingLeaves: boolean): Promise<boolean> {
  const { data, error } = await db().rpc("workspace_holds_paid_plan", { p_workspace: workspaceId, p_waiting_leaves: waitingLeaves });
  if (error) throw new ServerFault(FAILED);
  return data === true;
}

/** Why a Workspace may not be deleted on request, or null. Reads no content: the Workspace's kind and its plan. `person` is
 * false for an Installation Admin's request, which a plan on the Organisation does not stop; `asking` counts Workspaces
 * already waiting as gone. */
async function whyNot(workspaceId: string, { person = true, asking = false } = {}): Promise<string | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return "The demo cannot be deleted.";
  if (await isPracticeWorkspace(workspaceId)) return "A Nordwind Workspace is deleted with Start over, not here.";
  // A Showcase is removed by its Runner (`pnpm showcase teardown`), never by a visitor acting as a made-up Owner.
  if (await isShowcaseWorkspace(workspaceId)) return "A Showcase Workspace is removed with the Showcase command, not here.";
  const { data, error } = await db().from("workspace_limits").select("set_by").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new ServerFault(FAILED);
  if (data?.set_by === "cloud") return "This Workspace has a paid plan. Cancel the plan first, then ask again.";
  if (person && (await holdsPaidPlan(workspaceId, asking))) return LAST_PAID_WORKSPACE;
  return null;
}

/** Why a Workspace may not be deleted for its Owner's sake (demo, Practice, Showcase, a paid plan of its own or the running plan of its Organisation when it is that plan's last Workspace), or null. For the account-and-Workspaces request, which never touches billing. */
export const whyWorkspaceStays = (workspaceId: string): Promise<string | null> => whyNot(workspaceId);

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
  `${reminder ? `Tomorrow, ${day(runAt)},` : `On ${day(runAt)}`} the Workspace "${mailName(name)}" will be deleted with all its Metrics, values, dashboards and decks, and its key destroyed, so nothing of it can be read again. ` +
  "To keep a copy, open Workspace settings and take the Workspace Export before that day. If this is a mistake, any Owner can open Workspace settings and choose Cancel deletion; nothing is deleted then. An Owner can also choose Delete now there and delete it before that day.";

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
      `An Installation Admin cancelled the request to delete the Workspace "${mailName(name)}". The Workspace stays and nothing was deleted. If you still want it deleted, an Owner can ask again in Workspace settings.`)) > 0;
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
  const refusal = await whyNot(actor.workspaceId, { asking: true });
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
  const refusal = await whyNot(workspaceId, { person: false });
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

/** The addresses of the Workspace's Owners other than `except`: read before it is deleted, since its memberships go with it. */
async function otherOwnerAddresses(workspaceId: string, except: string): Promise<string[]> {
  const { data: owners, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").neq("user_id", except);
  if (error) throw new ServerFault(FAILED);
  if (!owners.length) return [];
  const { data: people, error: e2 } = await db().from("profiles").select("email").in("id", owners.map((o) => o.user_id as string));
  if (e2) throw new ServerFault(FAILED);
  return people.map((p) => p.email as string | null).filter((a): a is string => !!a);
}

/** Tells the other Owners their Workspace is gone. A plain email, not a Delivery: a Delivery belongs to its Workspace, so
 * none can be written once that is deleted. Names only the Workspace, to people who were its Owners. Never throws. */
async function mailDeletedNow(addresses: string[], name: string, transport?: MailTransport): Promise<void> {
  if (!addresses.length || !(await mailOn().catch(() => false))) return;
  const text = [
    `An Owner of the Workspace "${mailName(name)}" has just deleted it, with all its Metrics, values, dashboards and decks. Its key is destroyed, so nothing of it can be read again.`,
    "Your Ziffr account stays, and there is nothing you need to do.",
  ].join("\n\n");
  const html = ziffrEmailHtml({ text, preheader: text.slice(0, 120), sentBy: "Sent by Ziffr because you were an Owner of this Workspace." });
  for (const to of addresses) {
    try {
      await sendMail({ to, subject: "Your Ziffr Workspace was deleted", text, html }, null, transport);
    } catch {
      console.error("Workspace deletion: an Owner could not be told"); // never the error text: it may hold the address
    }
  }
}

/** An Owner deletes the Workspace at once, typing its name (the page also asks once more). Refused as a request is; the key
 * is destroyed first, members keep their accounts, a waiting request goes with it, and the other Owners are emailed once it
 * is gone. Never a key, and no Installation Admin path: their deletions keep the seven days. */
export async function deleteWorkspaceNow(actor: Actor, typedName: unknown, transport?: MailTransport): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner can delete the Workspace.");
  const refusal = await whyNot(actor.workspaceId);
  if (refusal) throw new Refused(refusal);
  const { data: ws, error } = await db().from("workspaces").select("name").eq("id", actor.workspaceId).single();
  if (error) throw new ServerFault(FAILED);
  const name = String(ws.name ?? "");
  await nameAttempts(actor.personId, actor.workspaceId, typedName, name);
  const others = await otherOwnerAddresses(actor.workspaceId, actor.personId);
  // The database decides again under the Workspace's lock: still an Owner, and no paid plan appeared.
  const done = await deleteWorkspaceWith(actor.workspaceId, () => db().rpc("delete_workspace_now", { p_workspace: actor.workspaceId, p_person: actor.personId }), true);
  if (!done) {
    // Gone already (the job or another Owner was first): what was asked has happened, and whoever did it told the Owners.
    const { data: still, error: unread } = await db().from("workspaces").select("id").eq("id", actor.workspaceId).maybeSingle();
    if (!still && !unread) return;
    throw new Refused((await whyNot(actor.workspaceId)) ?? "The Workspace was not deleted. Reload the page and try again.");
  }
  await mailDeletedNow(others, name, transport);
}

/** Tells every Owner a waiting deletion ended because the plan is running. Names only the Workspace, to its own Owners;
 * never throws. */
export async function tellOwnersKeptForPlan(workspaceId: string, name: string): Promise<void> {
  try {
    await emailOwners(workspaceId, "Your Ziffr Workspace will not be deleted",
      `The Workspace "${mailName(name)}" is the last one of a running plan, so it was not deleted and the request to delete it has ended. To delete it, the Billing Owner cancels the plan first, under Settings, Plan and billing; as soon as it is cancelled, an Owner can ask again in Workspace settings.`);
  } catch {
    console.error("Workspace deletion: the Owners could not be told it stays");
  }
}

/** Whether this Workspace is held by a running plan, so the settings page says so instead of offering deletion. Owners and
 * Admins only; false for anyone else, so it tells nobody more than their Plan and billing page does. */
export async function workspaceDeletionHeldByPlan(actor: Actor): Promise<boolean> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return false;
  return holdsPaidPlan(actor.workspaceId, true);
}

/** The day the plan ends, when deleting this Workspace now would give up what is left of it: the last Workspace of a plan
 * that Ziffr Cloud said is going to end. Owners and Admins only; null for anyone else. */
export async function workspaceDeletionLosesPlanUntil(actor: Actor, now = new Date()): Promise<string | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return null;
  const { data: w, error } = await db().from("workspaces").select("organisations(plan_scheduled_on, plan_scheduled_size)").eq("id", actor.workspaceId).maybeSingle();
  if (error) throw new ServerFault("The plan could not be read.");
  const o = (w as unknown as { organisations: { plan_scheduled_on: string | null; plan_scheduled_size: string | null } | null } | null)?.organisations;
  if (!o?.plan_scheduled_on || o.plan_scheduled_size !== null || !planDayStillComing(o.plan_scheduled_on, now)) return null;
  const last = await db().rpc("workspace_last_of_plan", { p_workspace: actor.workspaceId, p_waiting_leaves: true });
  if (last.error) throw new ServerFault("The plan could not be read.");
  return last.data === true ? o.plan_scheduled_on : null;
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

/** After a due request ended without deleting: audited by id and, where a plan keeps the Workspace, its Owners are told. */
async function ended(workspaceId: string, forPlan: boolean): Promise<void> {
  await db().from("installation_audit_events").insert({ actor_id: null, actor_name: "Ziffr", kind: "workspace.deletion_refused", subject: workspaceId });
  if (!forPlan) return;
  // A trial the plan left alone while its deletion waited becomes an ordinary Workspace now.
  await settlePaidPlanOfWorkspace(workspaceId);
  const { data: ws } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  await tellOwnersKeptForPlan(workspaceId, String(ws?.name ?? "your Workspace"));
}

/** Runs one due request: decides again (the database also does, under the Workspace's lock), then deletes with the key
 * destroyed first. A request the Workspace can no longer take (a paid plan appeared) ends and is audited by id. */
export async function runWorkspaceDeletion(workspaceId: string): Promise<WorkspaceDeletionRun> {
  const now = Date.now();
  const lapsed = new Date(now - RUN_LEASE_MINUTES * 60_000).toISOString();
  const { data: claimed, error } = await db().from("workspace_deletions").update({ run_started_at: new Date(now).toISOString() })
    .eq("workspace_id", workspaceId).lte("run_at", new Date(now).toISOString()).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("workspace_id, by_installation_admin");
  if (error) throw new ServerFault(FAILED);
  if (!claimed?.length) return (await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle()).data ? "busy" : "none";
  try {
    const why = await whyNot(workspaceId, { person: !claimed[0].by_installation_admin });
    if (why) {
      await db().from("workspace_deletions").delete().eq("workspace_id", workspaceId);
      await ended(workspaceId, why === LAST_PAID_WORKSPACE);
      return "refused";
    }
    // The database decides again under the Workspace's lock; a plan bought in between ends the request there.
    let outcome: unknown;
    const done = await deleteWorkspaceWith(workspaceId, async () => {
      const r = await db().rpc("delete_requested_workspace_outcome", { p_workspace: workspaceId });
      outcome = r.data;
      return { data: r.data === "deleted", error: r.error };
    }, true);
    if (outcome === "kept_for_plan") await ended(workspaceId, true);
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
