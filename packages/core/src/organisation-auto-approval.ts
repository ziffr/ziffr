// "Add people without asking" (GLOSSARY: Organisation Admin, Organisation Request; spec 0114, section "Auto-approval", ticket 7): one
// switch per Workspace, off by default, changed only by an Owner of that Workspace. Where it is on, an Organisation Admin's add request
// for a Member or Guest is approved at once and the ordinary invitation runs as the Owner who switched it on. There is no other way to
// add without asking: nobody else can set it (not an Organisation Admin, not Ziffr Cloud, not an Installation Setting), so an Admin can
// never force an add. Only the Owners' own consent opens this door, and it is logged in both logs.
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertOrganisationAdminScreens, organisationAdminScreensOn } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { organisationOfWorkspaceId } from "./organisations";

/** Most requests one Organisation Admin may have approved at once in an hour; more wait for an Owner as usual. */
export const AUTO_ADDS_PER_ADMIN_PER_HOUR = 10;
/** Most requests approved at once for one Workspace in an hour. */
export const AUTO_ADDS_PER_WORKSPACE_PER_HOUR = 30;

/** The plain words next to the switch: the people added can read everything, and an Admin could add a second address of their own. */
export const ADD_WITHOUT_ASKING_WARNING = "The people added can read everything in this Workspace. An Organisation Admin could add a second address of their own. Only switch this on if you trust everyone who administers the Organisation.";

/** The switch as an Owner sees it: whether the Organisation screens exist for this Workspace's Organisation and whether it is on. */
export async function addWithoutAskingState(actor: Actor): Promise<{ available: boolean; on: boolean }> {
  refuseInDemo(actor, "organisation-requests");
  if (actor.role !== "owner") throw new Forbidden("Only an Owner of this Workspace sees this setting.");
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(org.id))) return { available: false, on: false };
  const { data } = await db().from("workspaces").select("org_auto_add").eq("id", actor.workspaceId).maybeSingle();
  return { available: true, on: data?.org_auto_add === true };
}

/** An Owner of the Workspace switches "Organisation Admins may add people here without asking" on or off. Logged in the Workspace's
 * Audit Log and the Organisation Log, naming the Owner. An add already approved stays done; one waiting waits again. */
export async function setAddWithoutAsking(actor: Actor, on: boolean): Promise<void> {
  refuseInDemo(actor, "organisation-requests");
  if (actor.role !== "owner") throw new Forbidden("Only an Owner of this Workspace changes this setting.");
  if (typeof on !== "boolean") throw new Refused("Pick on or off.");
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  await assertOrganisationAdminScreens(org.id);
  const { data: ws } = await db().from("workspaces").select("org_auto_add, practice_for, trial_ends_at, closed_because").eq("id", actor.workspaceId).maybeSingle();
  if (!ws || ws.practice_for || ws.trial_ends_at || ws.closed_because) throw new Refused("This setting is not available for this Workspace.");
  if ((ws.org_auto_add === true) === on) return;
  // Claim the change, so two Owners clicking at once log one line each way.
  const { data: done, error } = await db().from("workspaces").update({ org_auto_add: on, org_auto_add_by: on ? actor.personId : null })
    .eq("id", actor.workspaceId).eq("org_auto_add", !on).select("id");
  if (error) throw new Error("The setting could not be changed.");
  if (!done?.length) return;
  await audit(actor, { kind: on ? "org_add.on" : "org_add.off", object: { type: "workspace", id: actor.workspaceId } });
  await writeOrganisationLog({ organisationId: org.id, kind: on ? "Adding without asking on" : "Adding without asking off", actorId: actor.personId, workspaceId: actor.workspaceId });
}

/** The Owner an at-once add runs as, or null when the switch is off, the roles are not Member or Guest, the Owner who switched it on
 * is no longer an Owner there, or the hourly limits are reached (the request then waits for an Owner as usual). Fails closed. */
export async function autoApprover(workspaceId: string, organisationId: string, role: string, requestedBy: string): Promise<Actor | null> {
  if (role !== "member" && role !== "guest") return null;
  const { data: ws } = await db().from("workspaces").select("org_auto_add, org_auto_add_by, organisation_id").eq("id", workspaceId).maybeSingle();
  // Checked against the Workspace's own Organisation: an Admin of another Organisation never reaches this.
  if (!ws || ws.org_auto_add !== true || !ws.org_auto_add_by || ws.organisation_id !== organisationId) return null;
  const { data: owner } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", ws.org_auto_add_by).maybeSingle();
  if (owner?.role !== "owner") return null;
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count: byAdmin } = await db().from("organisation_request_workspaces").select("id, organisation_requests!inner(requested_by)", { count: "exact", head: true })
    .eq("state", "approved").gte("decided_at", since).eq("organisation_requests.requested_by", requestedBy);
  if ((byAdmin ?? 0) >= AUTO_ADDS_PER_ADMIN_PER_HOUR) return null;
  const { count: inWorkspace } = await db().from("organisation_request_workspaces").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("state", "approved").gte("decided_at", since);
  if ((inWorkspace ?? 0) >= AUTO_ADDS_PER_WORKSPACE_PER_HOUR) return null;
  return { personId: ws.org_auto_add_by as string, workspaceId, role: "owner" as WorkspaceRoleName };
}
