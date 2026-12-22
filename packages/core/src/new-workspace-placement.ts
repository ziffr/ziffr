// Where a new Workspace goes, said before it is made (GLOSSARY: Organisation, Organisation Admin, Workspace, Workspace Allowance;
// spec 0086, #2105). Hosted Installations only: a self-hosted one has one implicit Organisation and nothing to say. Words and
// numbers about the person's own Organisations only (names, Workspace counts, the allowance): never a Metric, value or the
// name of a Workspace. Also the server's check of a chosen Organisation: the browser's choice is never trusted.
import { Refused } from "./actor";
import { db } from "./db";
import { defaultOrganisationName, installationIsHosted, organisationsAdministeredBy } from "./organisations";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { trialSettingsInEffect } from "./trials";
import { organisationHasPaidPlan } from "./paid-plan";
import { DEMO_WORKSPACE_ID } from "./team";
import { switcherOrganisationLabels, type WorkspaceOrganisationRow } from "./switcher-organisation-labels";

/** The Organisations the person administers, without the implicit one (the demo's and the unowned Workspaces' home: nobody
 * places a new Workspace there). */
async function administeredChoosable(personId: string): Promise<{ id: string; name: string }[]> {
  const mine = await organisationsAdministeredBy({ personId });
  if (!mine.length) return [];
  const { data, error } = await db().from("organisations").select("id").in("id", mine.map((o) => o.id)).eq("implicit", false);
  if (error) throw new Error("The Organisations could not be read.");
  const ok = new Set((data ?? []).map((r) => r.id as string));
  return mine.filter((o) => ok.has(o.id));
}

/** The Workspaces of an Organisation that count as real: every one but the demo and Practice Workspaces, Trial Workspaces
 * included. Only a count, used to leave out an empty Organisation; never sent to the browser. */
async function shownWorkspaceCount(organisationId: string): Promise<number> {
  const { count, error } = await db().from("workspaces").select("id", { count: "exact", head: true })
    .eq("organisation_id", organisationId).neq("id", DEMO_WORKSPACE_ID).is("practice_for", null);
  if (error || count === null) throw new Error("The Workspaces could not be counted.");
  return count;
}

/** What the New-Workspace step tells this person: nothing (self-hosted), a new Organisation starts, it joins the one they
 * administer, they pick one of several that have room (oldest first, `preselected` is the oldest; an Organisation with only a Practice Workspace is left out when another has room; names only, no counts), or their plan is full. */
export type NewWorkspacePlacement =
  | { kind: "none" }
  | { kind: "new"; name: string }
  | { kind: "one"; organisation: { id: string; name: string } }
  | { kind: "pick"; organisations: { id: string; name: string }[]; preselected: string }
  | { kind: "full"; allowance: number };

/** The plain words when a chosen Organisation is not one the person administers; the same in the app and the API. */
export const NOT_YOUR_ORGANISATION = "You can only add a Workspace to an Organisation you administer.";

/** Tells which case applies to this person, from the Organisations they administer (never those they are only a member of). */
export async function newWorkspacePlacement(personId: string): Promise<NewWorkspacePlacement> {
  if (!(await installationIsHosted())) return { kind: "none" };
  const mine = await administeredChoosable(personId);
  if (!mine.length) {
    // The name the new Organisation will get (the database names it the same way): the person's own display name only.
    const { data } = await db().from("profiles").select("name, email").eq("id", personId).maybeSingle();
    return { kind: "new", name: defaultOrganisationName(data?.name as string | null | undefined, data?.email as string | null | undefined) };
  }
  // A trial's Workspaces are not counted against the Workspace Allowance, so a trial is never full. A paid plan has no trials.
  const trials = await trialSettingsInEffect();
  const rows = await Promise.all(mine.map(async (o) => {
    const { data, error } = await db().rpc("organisation_workspace_count", { p_org: o.id });
    if (error || typeof data !== "number") throw new Error("The Workspaces could not be counted.");
    return { ...o, workspaces: data, shown: await shownWorkspaceCount(o.id), allowance: trials && !(await organisationHasPaidPlan(o.id)) ? null : await resolveWorkspaceAllowance(o.id) };
  }));
  const withRoom = rows.filter((r) => r.allowance === null || r.workspaces < r.allowance);
  if (!withRoom.length) return { kind: "full", allowance: rows[0].allowance ?? 0 };
  // An Organisation that holds only a Practice Workspace (nothing real yet) is noise when the person has another choice.
  const used = withRoom.filter((r) => r.shown > 0);
  const open = used.length ? used : withRoom;
  if (open.length === 1) return { kind: "one", organisation: { id: open[0].id, name: open[0].name } };
  return { kind: "pick", organisations: open.map((o) => ({ id: o.id, name: o.name })), preselected: open[0].id };
}

/** The chosen Organisation if the person administers it on a hosted Installation, else Refused with plain words. Nothing is
 * made or read beyond the roster of the person's own Organisations. */
export async function checkChosenOrganisation(personId: string, organisationId: string): Promise<string> {
  if (typeof organisationId !== "string" || organisationId.length > 64) throw new Refused(NOT_YOUR_ORGANISATION);
  if (!(await installationIsHosted())) throw new Refused(NOT_YOUR_ORGANISATION);
  const mine = await administeredChoosable(personId);
  if (!mine.some((o) => o.id === organisationId)) throw new Refused(NOT_YOUR_ORGANISATION);
  return organisationId;
}

/** For the Workspace switcher: the Organisation name of each of the person's Workspaces, but only when they are in more than one
 * Organisation that holds a real Workspace (else null: the switcher shows no name). A Practice Workspace and its personal
 * Organisation never count and get no name. A Guest's Workspace is left out, as a Guest may not read it. */
export async function organisationNamesOfWorkspaces(workspaces: { id: string; role: string; practice?: boolean }[]): Promise<Map<string, string> | null> {
  const ids = workspaces.filter((w) => w.role !== "guest" && !w.practice).map((w) => w.id);
  if (ids.length < 2 || !(await installationIsHosted())) return null;
  const { data, error } = await db().from("workspaces").select("id, organisations(id, name, implicit)").in("id", ids);
  if (error) return null;
  // Hosted only (checked above): the implicit Organisation's name is not given out, its Workspaces have no entry (#2116).
  // A self-hosted Installation returns before this point and shows no Organisation names in the switcher.
  return switcherOrganisationLabels((data ?? []).map((w) => ({
    id: (w as { id: string }).id,
    organisation: (w as unknown as { organisations: WorkspaceOrganisationRow["organisation"] }).organisations,
  })));
}
