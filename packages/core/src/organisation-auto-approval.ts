// "Add people without asking" (GLOSSARY: Organisation Admin, Organisation Request; spec 0114, section "Auto-approval", ticket 7): one
// switch per Workspace, off by default, changed only by an Owner of that Workspace. Where it is on, an Organisation Admin's add request
// for a Member or Guest is approved at once and the ordinary invitation runs as the Owner who switched it on. There is no other way to
// add without asking: nobody else can set it (not an Organisation Admin, not Ziffr Cloud, not an Installation Setting), so an Admin can
// never force an add. Only the Owners' own consent opens this door, and it is logged in both logs.
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { audit, recordAudit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertOrganisationAdminScreens, organisationAdminScreensOn } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { organisationOfWorkspaceId } from "./organisations";
import { personBlockedIn } from "./user-block";

/** Most people (addresses, not requests) one Organisation Admin may have added at once in an hour; more wait for an Owner as usual. */
export const AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR = 50;
/** Most people added at once to one Workspace in an hour. */
export const AUTO_ADD_PEOPLE_PER_WORKSPACE_PER_HOUR = 100;

/** The plain words next to the switch: the people added can read everything, and an Admin could add a second address of their own. */
export const ADD_WITHOUT_ASKING_WARNING = "The people added can read everything in this Workspace. An Organisation Admin could add a second address of their own. Only switch this on if you trust everyone who administers the Organisation.";

/** Switches the setting off for the system when the Owner who switched it on can no longer stand behind it (blocked, not an Owner any
 * more), and writes the lines in both logs; also writes the Audit Log line for a switch-off the database trigger made. Never throws;
 * false when a write failed, so a caller that is about to switch on stops (the log would read "on" before "off"). */
async function settleSwitch(workspaceId: string, organisationId: string, by: string | null, mustClear: boolean): Promise<boolean> {
  try {
    if (mustClear) {
      // The flag goes up in the same update that switches off, so the line is owed from this moment even if the writes below fail.
      const { data: done } = await db().from("workspaces").update({ org_auto_add: false, org_auto_add_by: null, org_auto_add_audit_due: true })
        .eq("id", workspaceId).eq("org_auto_add", true).eq("org_auto_add_by", by as string).select("id");
      if (!done?.length) return true;
      await writeOrganisationLog({ organisationId, kind: "Adding without asking off", actorId: null, subjectPersonId: by, workspaceId, details: { by_system: true } });
    }
    // The line first, the flag cleared only once it is written: a failure leaves the flag, so the line is never lost (worst case it repeats).
    const { data: due, error } = await db().from("workspaces").select("org_auto_add_audit_due").eq("id", workspaceId).maybeSingle();
    if (error) return false;
    if (due?.org_auto_add_audit_due !== true) return true;
    if (!(await recordAudit(workspaceId, null, { kind: "org_add.off", object: { type: "workspace", id: workspaceId } }))) return false;
    const { error: clearError } = await db().from("workspaces").update({ org_auto_add_audit_due: false }).eq("id", workspaceId).eq("org_auto_add_audit_due", true);
    return !clearError;
  } catch { return false; /* the switch is already off; a missing log line never turns it back on */ }
}

/** Whether the person who switched it on still stands behind it: still an Owner of the Workspace and not blocked. Fails closed. */
async function switcherStands(workspaceId: string, by: string): Promise<boolean> {
  const { data: owner } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", by).maybeSingle();
  if (owner?.role !== "owner") return false;
  return !(await personBlockedIn(by, workspaceId).catch(() => true));
}

/** The switch as an Owner sees it: whether the Organisation screens exist, whether it is on and who switched it on. It reads as off,
 * and is cleared, when that Owner is blocked, demoted or gone. */
export async function addWithoutAskingState(actor: Actor): Promise<{ available: boolean; on: boolean; by: string | null }> {
  refuseInDemo(actor, "organisation-requests");
  if (actor.role !== "owner") throw new Forbidden("Only an Owner of this Workspace sees this setting.");
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(org.id))) return { available: false, on: false, by: null };
  const { data } = await db().from("workspaces").select("org_auto_add, org_auto_add_by").eq("id", actor.workspaceId).maybeSingle();
  await settleSwitch(actor.workspaceId, org.id, null, false);
  if (data?.org_auto_add !== true || !data.org_auto_add_by) return { available: true, on: false, by: null };
  if (!(await switcherStands(actor.workspaceId, data.org_auto_add_by))) {
    await settleSwitch(actor.workspaceId, org.id, data.org_auto_add_by, true);
    return { available: true, on: false, by: null };
  }
  const { data: who } = await db().from("profiles").select("name").eq("id", data.org_auto_add_by).maybeSingle();
  return { available: true, on: true, by: (who?.name as string | null) || "An Owner" };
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
  // A switch-off the system made earlier still owes its Audit Log line: write it before this change, so it is recorded exactly once.
  // If that failed, stop: switching on now could log "on" before the earlier "off".
  if (on && !(await settleSwitch(actor.workspaceId, org.id, null, false))) throw new Error("The setting could not be changed. Try again.");
  if ((ws.org_auto_add === true) === on) return;
  // Claim the change, so two Owners clicking at once log one line each way. Switching on never clears the flag of a system "off" that
  // was set meanwhile (it only matches while no line is owed); if that blocks it, settle the line and try once more.
  for (let attempt = 0; ; attempt++) {
    let q = db().from("workspaces").update({ org_auto_add: on, org_auto_add_by: on ? actor.personId : null })
      .eq("id", actor.workspaceId).eq("org_auto_add", !on);
    if (on) q = q.eq("org_auto_add_audit_due", false);
    const { data: done, error } = await q.select("id");
    if (error) throw new Error("The setting could not be changed.");
    if (done?.length) break;
    if (!on || attempt > 0) return;
    if (!(await settleSwitch(actor.workspaceId, org.id, null, false))) throw new Error("The setting could not be changed. Try again.");
  }
  await audit(actor, { kind: on ? "org_add.on" : "org_add.off", object: { type: "workspace", id: actor.workspaceId } });
  await writeOrganisationLog({ organisationId: org.id, kind: on ? "Adding without asking on" : "Adding without asking off", actorId: actor.personId, workspaceId: actor.workspaceId });
}

/** Tries to approve one waiting add request row at once, by the Owners' switch: on success the row is claimed as approved (nobody else can
 * answer it) and the Owner the invitations run as comes back. Null (fail closed, the request waits as usual) when the switch is off, the
 * roles are not Member or Guest, the Owner who switched it on is blocked, demoted or gone (the switch is then cleared), or the hourly
 * limits of people are reached. The check and the claim are one database step under a lock, so parallel requests cannot pass the limit. */
export async function claimAutoApproval(workspaceId: string, organisationId: string, role: string, requestedBy: string, rowId: number): Promise<Actor | null> {
  if (role !== "member" && role !== "guest") return null;
  const { data: ws } = await db().from("workspaces").select("org_auto_add, org_auto_add_by, organisation_id").eq("id", workspaceId).maybeSingle();
  // Checked against the Workspace's own Organisation: an Admin of another Organisation never reaches this.
  if (!ws || ws.org_auto_add !== true || !ws.org_auto_add_by || ws.organisation_id !== organisationId) return null;
  const by = ws.org_auto_add_by as string;
  if (!(await switcherStands(workspaceId, by))) {
    await settleSwitch(workspaceId, organisationId, by, true);
    return null;
  }
  const { data, error } = await db().rpc("claim_org_auto_add", {
    p_row: rowId, p_workspace: workspaceId, p_org: organisationId, p_owner: by, p_admin: requestedBy,
    p_per_admin: AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR, p_per_workspace: AUTO_ADD_PEOPLE_PER_WORKSPACE_PER_HOUR,
  });
  if (error || data !== true) return null;
  return { personId: by, workspaceId, role: "owner" as WorkspaceRoleName };
}
