// The paid plan of an Organisation (#2133; GLOSSARY: Organisation, Trial Workspace). Ziffr Cloud says whether it is paid;
// while it is, none of its Workspaces is a Trial Workspace. Only a flag and Workspace ids pass through here: no content.
import { db } from "./db";
import { track } from "./analytics";

/** Whether a day Ziffr Cloud named for a plan is still to come: it lasts through the end of that day in UTC, as in the
 * database (20270531090000). */
export const planDayStillComing = (on: string, now: Date): boolean => new Date(on).toISOString().slice(0, 10) >= now.toISOString().slice(0, 10);

/** Whether Ziffr Cloud said this Organisation has a paid plan. A failed read throws: it never reads as "start a trial". */
export async function organisationHasPaidPlan(organisationId: string): Promise<boolean> {
  const { data, error } = await db().from("organisations").select("paid_plan").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The plan could not be read.");
  return data?.paid_plan === true;
}

/** Where the running paid plan of a Workspace's Organisation is managed, when that is ANOTHER Workspace of it: its id,
 * else null (none named, it is gone or not the Organisation's, or no plan runs). A failed read throws: it never reads as
 * "anyone may change the plan". Says nothing about who is asking: callers decide what of it a person sees. */
export async function planManagedElsewhere(workspaceId: string): Promise<string | null> {
  const here = await db().from("workspaces").select("organisation_id, organisations(plan_managed_by)").eq("id", workspaceId).maybeSingle();
  if (here.error) throw new Error("The plan could not be read.");
  const w = here.data as unknown as { organisation_id: string; organisations: { plan_managed_by: string | null } | null } | null;
  const managed = w?.organisations?.plan_managed_by ?? null;
  if (!w || !managed || managed === workspaceId) return null;
  const [there, paying] = await Promise.all([
    db().from("workspaces").select("id").eq("id", managed).eq("organisation_id", w.organisation_id)
      // A Workspace nobody can enter manages nothing, or the plan could not be cancelled at all.
      .is("closed_by_admin_at", null).is("importing_at", null).maybeSingle(),
    db().rpc("organisation_is_paying", { p_organisation: w.organisation_id }),
  ]);
  if (there.error || paying.error) throw new Error("The plan could not be read.");
  return there.data && paying.data === true ? managed : null;
}

/** The name of a Workspace for a person who is in it, else words that name nothing. */
export async function managingWorkspaceName(workspaceId: string, personId: string): Promise<string> {
  const m = await db().from("memberships").select("workspaces(name)").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (m.error) throw new Error("The Workspace could not be read.");
  const name = (m.data as unknown as { workspaces: { name: string } | null } | null)?.workspaces?.name;
  return name ?? "another Workspace of your Organisation";
}

/** Stores whether the plan is paid (undefined keeps what is stored) and, while it is, ends the Organisation's trials in one
 * database step, safe to repeat. The caller has established the right to do this (Ziffr Cloud, or settling what it said). */
export async function applyPaidPlan(organisationId: string, paid?: boolean): Promise<void> {
  const { data, error } = await db().rpc("organisation_plan_settle", { p_organisation: organisationId, p_paid: paid ?? null });
  if (error) throw new Error("The plan could not be saved.");
  const done = data as { converted: string[]; ended: string[] };
  for (const workspaceId of done.converted) track({ personId: null, workspaceId }, "trial_ended", { outcome: "converted" });
  // The database step ended requests that would have left the plan without a Workspace; their Owners are told. The plan
  // is saved by now, so nothing here may fail the call.
  for (const id of done.ended) {
    try {
      const w = await db().from("workspaces").select("name").eq("id", id).maybeSingle();
      await (await import("./workspace-deletion-request")).tellOwnersKeptForPlan(id, String(w.data?.name ?? "your Workspace"));
    } catch {
      console.error("Workspace deletion: the Owners could not be told it stays");
    }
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
