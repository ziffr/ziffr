// "Add people without asking" (GLOSSARY: Organisation Admin, Organisation Request; spec 0114, section "Auto-approval", ticket 7): one
// switch per Workspace, off by default, changed only by an Owner of that Workspace. Where it is on, an Organisation Admin's add request
// for a Member or Guest is approved at once and the ordinary invitation runs as the Owner who switched it on. There is no other way to
// add without asking: nobody else can set it (not an Organisation Admin, not Ziffr Cloud, not an Installation Setting), so an Admin can
// never force an add. Only the Owners' own consent opens this door, and it is logged in both logs.
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { sealedAuditRow, sealedAuditRowIn } from "./audit-log";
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
    // The owed line is written once and the flag cleared in one transaction under a lock (settle_add_without_asking_line): two settlers
    // cannot both write it, and it can never land after a later "on" line. A failure leaves the flag, so the line is never lost.
    // A "no" means another caller wrote it, or a newer line is there already: look again, once, with a fresh id.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data: due, error } = await db().from("workspaces").select("org_auto_add_audit_due").eq("id", workspaceId).maybeSingle();
      if (error) return false;
      if (due?.org_auto_add_audit_due !== true) return true;
      const event = await sealedAuditRowIn(workspaceId, null, { kind: "org_add.off", object: { type: "workspace", id: workspaceId } });
      const { data: written, error: settleError } = await db().rpc("settle_add_without_asking_line", { p_workspace: workspaceId, p_event: event });
      if (settleError) return false;
      if (written === true) return true;
    }
    return false;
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
  const { data: ws } = await db().from("workspaces").select("practice_for, trial_ends_at, closed_because").eq("id", actor.workspaceId).maybeSingle();
  if (!ws || ws.practice_for || ws.trial_ends_at || ws.closed_because) throw new Refused("This setting is not available for this Workspace.");
  if (actor.checkOnly) return;
  // One database function, under a row lock on the Workspace: it re-checks that this person is an Owner and not blocked, writes the
  // "off" line a system switch-off still owes (once, before anything else), switches, and writes the "on" or "off" line and the
  // Organisation Log line, all in one transaction. Two Owners at once get exact lines; nobody gets a repeated "off" after "on".
  let result = null as string | null;
  // 'retry' means a newer org_add line exists (ids are reserved before the lock): try once more with fresh ids, then say so plainly.
  for (let attempt = 0; attempt < 2; attempt++) {
    result = null;
    try {
      // The owed line's id is taken first, so it also sorts before the new line.
      const settle = await sealedAuditRowIn(actor.workspaceId, null, { kind: "org_add.off", object: { type: "workspace", id: actor.workspaceId } });
      const event = await sealedAuditRow(actor, { kind: on ? "org_add.on" : "org_add.off", object: { type: "workspace", id: actor.workspaceId } });
      const { data, error } = await db().rpc("switch_add_without_asking", { p_workspace: actor.workspaceId, p_org: org.id, p_person: actor.personId, p_on: on, p_settle_event: settle, p_event: event });
      if (!error && typeof data === "string") result = data;
    } catch { /* the setting is unchanged; the person is asked to try again below */ }
    if (result !== "retry") break;
  }
  if (result === "not_owner") throw new Forbidden("Only an Owner of this Workspace changes this setting.");
  if (result === "unavailable") throw new Refused("This setting is not available for this Workspace.");
  if (result !== "changed" && result !== "unchanged") throw new Error("The setting could not be changed. Try again.");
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
