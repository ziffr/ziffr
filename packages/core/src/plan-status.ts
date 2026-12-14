// What the "Activating your plan" page reads and says (GLOSSARY: plan, Feature Access, Organisation). The page opens after
// a person paid or started a trial with Ziffr Cloud. It grants nothing: it only reads whether Ziffr Cloud has pushed a plan
// for the person's Organisation, and words what to tell them. Nothing in the address it was opened with is trusted.
import { Forbidden, type Actor } from "./actor";
import { billingOwnerOf } from "./billing-owner";
import { cloudEnabled } from "./cloud-api";
import { db } from "./db";
import { resolveGuestAllowance } from "./guest-allowance";
import { resolvePeopleAllowance } from "./people-allowance";
import { managingWorkspaceName, planDayStillComing, planManagedElsewhere } from "./paid-plan";
import { isPracticeOrShowcase } from "./practice";
import { DEMO_WORKSPACE_ID } from "./team";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { limitOf } from "./workspace-limits";
import { organisationFeatureAccess, payerOf, type PlanPaymentProblem, type PlanScheduled } from "./feature-access";
import type { PlanStatus } from "./activating-words";

export type { PlanStatus } from "./activating-words";

/** The plan of the Organisation of the Actor's Workspace. Members, Admins and Owners may read it; a Guest may not. Reads the plan's
 * name and one date, never a price, a payment or another Workspace's content. */
export async function organisationPlanStatus(actor: Actor, now = new Date()): Promise<PlanStatus> {
  if (actor.role === "guest") throw new Forbidden();
  return planStatusOf((await payerOf(actor)).id, now);
}

/** The same for an Organisation by id. Internal: no Actor, the caller (the Actor's Workspace or the Organisation Plan page's core function) decides who may ask. */
export async function planStatusOf(organisationId: string, now = new Date()): Promise<PlanStatus> {
  // Null while the Organisation may hold no plan, or Ziffr Cloud never pushed one for it.
  if (!(await organisationFeatureAccess(organisationId, "release_lists", now))) return { active: false, size: null, endsAt: null };
  const [row, over] = await Promise.all([
    db().from("feature_access_organisations").select("size").eq("organisation_id", organisationId).maybeSingle(),
    db().from("feature_access_organisation_overrides").select("ends_at").eq("organisation_id", organisationId),
  ]);
  if (row.error || over.error) throw new Error("The plan could not be read.");
  const size = (row.data?.size as string | null | undefined) ?? null;
  const ends = (over.data ?? []).map((o) => o.ends_at as string | null).filter((e): e is string => e !== null);
  const endsAt = ends.length ? ends.reduce((a, b) => (new Date(a) > new Date(b) ? a : b)) : null;
  // A plan whose every date has passed is not active; the daily sweep of Ziffr Cloud clears it later.
  const lapsed = endsAt !== null && new Date(endsAt).getTime() <= now.getTime();
  return { active: size !== null && !lapsed, size, endsAt: lapsed ? null : endsAt };
}

/** A bought plan as the Plan and billing page shows it: its name, a coming change, a payment that did not go through, the Metrics all Workspaces share (and
 * how many of them are used, for the Billing Owner only), and the most Workspaces, people and Guests (null: no limit). */
export type BoughtPlan = {
  name: string;
  scheduled: PlanScheduled | null;
  paymentProblem: PlanPaymentProblem | null;
  pool: { metrics: number; used: number | null } | null;
  workspaces: number | null;
  people: number | null;
  guests: number | null;
};

/** The plan of the Organisation of the Actor's Workspace, or null where it has none, so the page says what it said before.
 * Owners and Admins only. Numbers and plan names, never a price or anything naming another Workspace; the count across
 * Workspaces goes to the Billing Owner alone. */
export async function organisationBoughtPlan(actor: Actor, now = new Date()): Promise<BoughtPlan | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
  if (!cloudEnabled() || actor.workspaceId === DEMO_WORKSPACE_ID || (await isPracticeOrShowcase(actor.workspaceId))) return null;
  const id = (await payerOf(actor)).id;
  const mayCount = (await billingOwnerOf(actor.workspaceId)) === actor.personId;
  return boughtPlanOf(id, mayCount, now);
}

/** The bought plan of an Organisation by id, or null where it has none. `mayCount`: whether the count across Workspaces is shown. Internal: no Actor. */
export async function boughtPlanOf(id: string, mayCount: boolean, now = new Date()): Promise<BoughtPlan | null> {
  const status = await planStatusOf(id, now);
  const [org, pool] = await Promise.all([
    db().from("organisations").select("implicit, paid_plan, plan_scheduled_on, plan_scheduled_size, plan_scheduled_interval, plan_payment_ends_on").eq("id", id).maybeSingle(),
    db().from("organisation_pools").select("metrics, used").eq("organisation_id", id).maybeSingle(),
  ]);
  if (org.error || pool.error) throw new Error("The plan could not be read.");
  if (!org.data || org.data.implicit || (org.data.paid_plan !== true && !status.active)) return null;
  const on = org.data.plan_scheduled_on as string | null;
  const payBy = org.data.plan_payment_ends_on as string | null;
  const interval = org.data.plan_scheduled_interval as "month" | "year" | null;
  const [workspaces, people, guests] = await Promise.all([resolveWorkspaceAllowance(id, now), resolvePeopleAllowance(id, now), resolveGuestAllowance(id, now)]);
  return {
    name: status.size ?? "Paid plan",
    // A day that has passed is no longer coming.
    scheduled: on && planDayStillComing(on, now) ? { size: (org.data.plan_scheduled_size as string | null) ?? null, on, ...(interval ? { interval } : {}) } : null,
    paymentProblem: payBy && planDayStillComing(payBy, now) ? { endsOn: payBy } : null,
    pool: pool.data ? { metrics: pool.data.metrics as number, used: mayCount ? (pool.data.used as number) : null } : null,
    workspaces, people, guests,
  };
}

/** The other Workspace this Workspace's plan is managed in, as Plan and billing names it: its name only to a person who
 * is in it. Null where it is managed here, by anyone's rule as before. Owners and Admins only. */
export async function planManagedIn(actor: Actor): Promise<string | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
  if (!cloudEnabled() || actor.workspaceId === DEMO_WORKSPACE_ID || (await isPracticeOrShowcase(actor.workspaceId))) return null;
  const elsewhere = await planManagedElsewhere(actor.workspaceId);
  return elsewhere ? managingWorkspaceName(elsewhere, actor.personId) : null;
}

/** Whether the menu offers Plan and billing to this person: an Owner or Admin where there is a billing service (Ziffr
 * Cloud) or a limit on the Workspace's Metrics. Without both there is nothing to see there. */
export async function planInMenu(actor: Actor): Promise<boolean> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) return false;
  if (cloudEnabled() || (await limitOf(actor.workspaceId))) return true;
  const pooled = await db().from("organisation_pools").select("organisation_id").eq("organisation_id", (await payerOf(actor)).id).maybeSingle();
  if (pooled.error) throw new Error("The plan could not be read.");
  return !!pooled.data;
}
