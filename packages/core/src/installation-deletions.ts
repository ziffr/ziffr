// The Deletions page of the admin app (spec 0084 ticket B16; spec 0071; GLOSSARY: Workspace Deletion Request, Deleted person,
// Installation Admin): the requests that wait seven days, for people's accounts and for Workspaces, with the day, who asked and
// whether the job has started, and a way to cancel one. Account facts and a Workspace's name only: no email text, no code,
// no content. Cancelling is the same step the person or an Owner has (the request row is cleared in one update that checks the
// job holds no lease), with an audit line by id.
// Security: Installation Admin only (the page's list or the server's); ids are validated; a run that has started cannot be cancelled.
import { settlePaidPlanOfWorkspace } from "./paid-plan";
import { Refused } from "./actor";
import { mailDeletionCancelledByAdmin } from "./account-deletion-mail";
import type { MailTransport } from "./mail";
import { db } from "./db";
import { actingAdmin, recordInstallationEventStrict, type InstallationActor } from "./installation-admins";
import { ServerFault } from "./server-fault";
import { storedPlan, tellOthers } from "./account-and-workspaces-deletion";
import { tellOwnersCancelledByAdmin } from "./workspace-deletion-request";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED = "That did not work. Try again.";
/** Rows shown at most; the waiting requests are few, the cap only keeps a page bounded. */
export const DELETIONS_SHOWN = 200;
/** Minutes a started run holds a request (as account-deletion.ts and workspace-deletion-request.ts). */
const RUN_LEASE_MINUTES = 10;

/** One waiting request as the page shows it: of a person's account or of a Workspace. */
export type WaitingDeletion = {
  /** For a person: which of the two choices was made, and how many Workspaces go with the account (a count, never a name). */
  mode?: "account_only" | "account_and_workspaces";
  workspaces?: number;
  kind: "person" | "workspace";
  /** The person's id or the Workspace's id, which cancel takes. */
  id: string;
  /** Their name (or address) or the Workspace's name. */
  label: string;
  /** The day it is carried out, an ISO time. */
  runAt: string;
  askedBy: "themselves" | "an Installation Admin" | "an Owner";
  status: "waiting" | "running";
};

const running = (startedAt: unknown) => !!startedAt && Date.now() - new Date(String(startedAt)).getTime() < RUN_LEASE_MINUTES * 60_000;

/** The requests waiting to be carried out, soonest first. */
export async function waitingDeletions(actor: InstallationActor): Promise<WaitingDeletion[]> {
  await actingAdmin(actor);
  const [people, spaces] = await Promise.all([
    db().from("account_deletions").select("person_id, run_at, run_started_at, requested_by_admin, mode, plan_workspace_ids, profiles!inner(name, email)").not("confirmed_at", "is", null).order("run_at").limit(DELETIONS_SHOWN),
    db().from("workspace_deletions").select("workspace_id, run_at, run_started_at, by_installation_admin, workspaces!inner(name)").order("run_at").limit(DELETIONS_SHOWN),
  ]);
  if (people.error || spaces.error) throw new ServerFault(FAILED);
  const rows: WaitingDeletion[] = [
    ...(people.data ?? []).map((r) => {
      const p = r.profiles as unknown as { name: string | null; email: string | null };
      return { kind: "person" as const, id: String(r.person_id), label: p.name || p.email || "A person", runAt: String(r.run_at), askedBy: r.requested_by_admin ? "an Installation Admin" as const : "themselves" as const, status: running(r.run_started_at) ? "running" as const : "waiting" as const, mode: r.mode === "account_and_workspaces" ? "account_and_workspaces" as const : "account_only" as const, workspaces: r.mode === "account_and_workspaces" ? ((r.plan_workspace_ids as string[] | null) ?? []).length : 0 };
    }),
    ...(spaces.data ?? []).map((r) => {
      const w = r.workspaces as unknown as { name: string | null };
      return { kind: "workspace" as const, id: String(r.workspace_id), label: w.name || "A Workspace", runAt: String(r.run_at), askedBy: r.by_installation_admin ? "an Installation Admin" as const : "an Owner" as const, status: running(r.run_started_at) ? "running" as const : "waiting" as const };
    }),
  ];
  return rows.sort((a, b) => a.runAt.localeCompare(b.runAt)).slice(0, DELETIONS_SHOWN);
}

/** Cancels one waiting request, by an Installation Admin. Nothing deleted yet is left as it was; a request the job has
 * started cannot be cancelled. Audited by id. A request already gone is refused plainly. A person's request also sends the
 * person an email that it was cancelled; a Workspace request emails the Workspace's Owners the same way (as its request and
 * reminder notices do). `emailed` says whether it went (a failed email never undoes the cancel). */
export async function cancelWaitingDeletion(actor: InstallationActor, kind: unknown, id: unknown, transport?: MailTransport): Promise<{ emailed: boolean | null }> {
  await actingAdmin(actor, { fresh: true });
  if (kind !== "person" && kind !== "workspace") throw new Refused("There is no such request any more.");
  if (typeof id !== "string" || id.length > 64 || !UUID.test(id)) throw new Refused("There is no such request any more.");
  const lapsed = new Date(Date.now() - RUN_LEASE_MINUTES * 60_000).toISOString();
  let cancelled: boolean;
  let workspaceName = "";
  let closing: Awaited<ReturnType<typeof storedPlan>> = [];
  let deletedSoFar = false;
  if (kind === "person") {
    // The Workspaces closing with the account, read before the request goes, so their people can be told it was cancelled.
    closing = await storedPlan(id).catch(() => []);
    // What a started run already did (a lapsed lease can be cancelled): tells the members truthfully if a Workspace is gone.
    const before = (await db().from("account_deletions").select("run_done").eq("person_id", id).maybeSingle()).data?.run_done as { deleted?: number } | null | undefined;
    deletedSoFar = Number(before?.deleted ?? 0) > 0;
    // The person's row stays (it holds the day's count of codes); only the confirmation and the code end.
    const { data, error } = await db().from("account_deletions").update({ confirmed_at: null, path: null, run_at: null, run_started_at: null, refused: null, requested_by_admin: false, mode: "account_only", plan_workspace_ids: [], reason: null, run_done: {}, code_expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("person_id", id).not("confirmed_at", "is", null).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("person_id");
    if (error) throw new ServerFault(FAILED);
    cancelled = !!data?.length;
    if (cancelled && closing.length) await tellOthers(id, closing, { cancelled: true, deletedSoFar });
  } else {
    // The name is read before the request goes, for the Owners' email; the Workspace itself stays.
    workspaceName = String((await db().from("workspaces").select("name").eq("id", id).maybeSingle()).data?.name ?? "your Workspace");
    const { data, error } = await db().from("workspace_deletions").delete().eq("workspace_id", id).or(`run_started_at.is.null,run_started_at.lt.${lapsed}`).select("workspace_id");
    if (error) throw new ServerFault(FAILED);
    cancelled = !!data?.length;
    // A paid plan left this trial alone while its deletion waited (#2133).
    if (cancelled) await settlePaidPlanOfWorkspace(id);
  }
  if (!cancelled) throw new Refused("That request is gone or the job has already started it, so it cannot be cancelled.");
  await recordInstallationEventStrict(actor.personId, kind === "person" ? "account_deletion.admin_cancelled" : "workspace.deletion_cancelled_admin", id).catch(() => { throw new ServerFault("The request was cancelled but the audit line could not be written."); });
  // Best effort: a failed email never undoes the cancel (the web action says so).
  return { emailed: kind === "person" ? await mailDeletionCancelledByAdmin(id, transport) : await tellOwnersCancelledByAdmin(id, workspaceName) };
}
