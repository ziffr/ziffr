// Workspace Allowance (spec 0087 ticket 1B, D2 and D9; GLOSSARY: Workspace Allowance, Organisation, Workspace Limit): the most
// Workspaces an Organisation (on a self-hosted Installation: the Installation) may hold. One helper, `assertWorkspaceRoom`, is
// called at every place a counted Workspace comes into being (createWorkspace, the Workspace import, a Trial Workspace becoming
// ordinary); the database guard (trigger workspaces_within_allowance, ZF449) is the second line. Reopening a cancelled Workspace
// counts but is never refused, and invitations and ownership hand-over create no Workspace, so neither is checked.
// What it never does: remove, lock or hide a Workspace. Over the allowance only adding one waits. Nothing here returns anything
// but numbers: no Workspace content, no names. While the allowance is "no limit" (every Organisation until spec 0087 ticket 8)
// nothing is ever refused.
import { Refused } from "./actor";
import { db } from "./db";
import { freeAllowance } from "./free-allowances";
import { eachOrganisationOnSize, organisationFeatureAccess, resolveFeature, withoutCloud } from "./feature-access";
import { cloudEnabled } from "./cloud-api";
import { installationIsHosted } from "./organisations";

/** The database's code for a Workspace refused by the Workspace Allowance (trigger workspaces_within_allowance). */
export const WORKSPACE_ALLOWANCE_CODE = "ZF449";

/** The plain words for a Workspace refused by the allowance; the same in the app and the API. Numbers only. */
export const workspaceAllowanceRefusal = (count: number, allowance: number): string =>
  `This Ziffr may hold ${allowance.toLocaleString("en-US")} Workspace${allowance === 1 ? "" : "s"} and has ${count.toLocaleString("en-US")}. Nothing is removed; you can add a Workspace again when it holds fewer than ${allowance.toLocaleString("en-US")} or has a larger allowance.`;

/** Thrown when an Organisation holds its Workspace Allowance: a Refused with the words above, which every screen already shows. */
export class WorkspaceAllowanceReached extends Refused {
  constructor(public count: number, public allowance: number) {
    super(workspaceAllowanceRefusal(count, allowance));
    this.name = "WorkspaceAllowanceReached";
  }
}

/** The allowance an Organisation has now, resolved from what Ziffr Cloud pushed for it, else the Installation's allowance
 * for an Organisation that is not paying (or no limit): null is no limit. */
export async function resolveWorkspaceAllowance(organisationId: string, now = new Date()): Promise<number | null> {
  const a = cloudEnabled()
    ? ((await organisationFeatureAccess(organisationId, "workspaces", now)) ?? resolveFeature("workspaces", { size: null, override: null }, now))
    : withoutCloud("workspaces", now);
  // Nothing granted: the Installation's number for an Organisation that is not paying, if it set one (free-allowances.ts).
  if (a.source === "default") return (await freeAllowance(organisationId, "ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE")) ?? (a.value as number | null);
  return typeof a.value === "number" ? a.value : null;
}

/** Resolves the allowance again and stores the copy the database guard reads; returns it. Called on a Cloud push, when the guard
 * refuses, and before every check, so a stale low stored value never refuses what the License or the push allows. */
export async function refreshWorkspaceAllowance(organisationId: string): Promise<number | null> {
  const allowance = await resolveWorkspaceAllowance(organisationId);
  const { error } = await db().from("organisations").update({ workspace_allowance: allowance }).eq("id", organisationId);
  if (error) throw new Error("The Workspace Allowance could not be saved.");
  return allowance;
}

/** Refuses (WorkspaceAllowanceReached) when one more counted Workspace would exceed the Organisation's allowance. Never reads or
 * returns anything but numbers. Call it before a counted Workspace is made; never before reading, removing or handing over. */
export async function assertWorkspaceRoom(organisationId: string): Promise<void> {
  const allowance = await refreshWorkspaceAllowance(organisationId);
  if (allowance === null) return;
  const { data, error } = await db().rpc("organisation_workspace_count", { p_org: organisationId });
  if (error || typeof data !== "number") throw new Error("The Workspaces could not be counted.");
  if (data + 1 > allowance) throw new WorkspaceAllowanceReached(data, allowance);
}

/** Runs one write that makes a counted Workspace (a PostgREST or rpc call returning `{ error }`) behind the room check and the
 * database guard. If the guard refuses, the allowance is resolved again and the write retried once; a second refusal is the
 * plain words. Other errors are returned as they came. */
export async function withWorkspaceRoom<R extends { error: { code?: string } | null }>(organisationId: string, write: () => PromiseLike<R>): Promise<R> {
  await assertWorkspaceRoom(organisationId);
  let r = await write();
  if (r.error?.code !== WORKSPACE_ALLOWANCE_CODE) return r;
  await assertWorkspaceRoom(organisationId);
  r = await write();
  if (r.error?.code === WORKSPACE_ALLOWANCE_CODE) {
    const { data } = await db().rpc("organisation_workspace_count", { p_org: organisationId });
    throw new WorkspaceAllowanceReached(typeof data === "number" ? data : 0, (await resolveWorkspaceAllowance(organisationId)) ?? 0);
  }
  return r;
}

/** The Organisation a new Workspace made by a person lands in, when it is known before the insert: the implicit one on a
 * self-hosted Installation. On a hosted one, the earliest Organisation the person administers, else null: the insert makes a new one that holds nothing yet (no check). */
export async function organisationOfNewWorkspace(personId?: string): Promise<string | null> {
  if (await installationIsHosted()) {
    if (!personId) return null;
    // A person who administers an Organisation keeps their new Workspaces in it: Workspaces never move between
    // Organisations, so it is chosen at creation (#2103). Admins only (spec 0086): an Owner by hand-over or invitation, a
    // Member or a Guest never lands a Workspace in someone else's Organisation. Null makes a new one.
    const { data, error } = await db().rpc("organisation_to_join", { p_person: personId });
    if (error) throw new Error("The Organisation could not be read.");
    return typeof data === "string" ? data : null;
  }
  const { data, error } = await db().from("organisations").select("id").eq("implicit", true).order("created_at").order("id").limit(1).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  return (data?.id as string | undefined) ?? null;
}

/** Every Organisation's stored allowance again, after a plan changed (the Organisations on it get new numbers). */
export async function refreshWorkspaceAllowanceForSize(size: string): Promise<void> {
  await eachOrganisationOnSize(size, async (id) => { await refreshWorkspaceAllowance(id); });
}

