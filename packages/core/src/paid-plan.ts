// The paid plan of an Organisation (#2133; GLOSSARY: Organisation, Trial Workspace). Ziffr Cloud says whether it is paid;
// while it is, none of its Workspaces is a Trial Workspace. Only a flag and Workspace ids pass through here: no content.
import { db } from "./db";
import { track } from "./analytics";

/** Whether Ziffr Cloud said this Organisation has a paid plan. A failed read throws: it never reads as "start a trial". */
export async function organisationHasPaidPlan(organisationId: string): Promise<boolean> {
  const { data, error } = await db().from("organisations").select("paid_plan").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The plan could not be read.");
  return data?.paid_plan === true;
}

/** Stores whether the plan is paid (undefined keeps what is stored) and, while it is, ends the Organisation's trials in one
 * database step, safe to repeat. The caller has established the right to do this (Ziffr Cloud, or settling what it said). */
export async function applyPaidPlan(organisationId: string, paid?: boolean): Promise<void> {
  // The database step ends deletion requests that would leave the plan without a Workspace; their Owners are told after.
  const waiting = await db().from("workspace_deletions").select("workspace_id, workspaces!inner(name, organisation_id)")
    .eq("workspaces.organisation_id", organisationId).eq("by_installation_admin", false);
  if (waiting.error) throw new Error("The plan could not be saved.");
  const { data, error } = await db().rpc("organisation_paid_plan_set", { p_organisation: organisationId, p_paid: paid ?? null });
  if (error) throw new Error("The plan could not be saved.");
  for (const workspaceId of (data ?? []) as string[]) track({ personId: null, workspaceId }, "trial_ended", { outcome: "converted" });
  for (const w of waiting.data) {
    const id = w.workspace_id as string;
    const still = await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", id).maybeSingle();
    if (still.data || still.error) continue;
    const { name } = w.workspaces as unknown as { name: string };
    await (await import("./workspace-deletion-request")).tellOwnersKeptForPlan(id, name);
  }
}

/** applyPaidPlan for the Organisation of a Workspace, after something may have held its conversion back (a deletion request
 * was withdrawn, or the plan became paid while the trial was being made). Never fails the caller: Ziffr Cloud's next push
 * settles it too. */
export async function settlePaidPlanOfWorkspace(workspaceId: string): Promise<void> {
  try {
    const { data, error } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
    if (error) throw new Error("The Workspace could not be read.");
    const id = data?.organisation_id as string | undefined;
    if (id && (await organisationHasPaidPlan(id))) await applyPaidPlan(id);
  } catch (e) {
    console.error("The paid plan could not be settled:", (e as Error).message);
  }
}
