// What the "Activating your plan" page reads and says (GLOSSARY: plan, Feature Access, Organisation). The page opens after
// a person paid or started a trial with Ziffr Cloud. It grants nothing: it only reads whether Ziffr Cloud has pushed a plan
// for the person's Organisation, and words what to tell them. Nothing in the address it was opened with is trusted.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { organisationFeatureAccess, payerOf } from "./feature-access";
import type { PlanStatus } from "./activating-words";

export type { PlanStatus } from "./activating-words";

/** The plan of the Organisation of the Actor's Workspace. Members, Admins and Owners may read it; a Guest may not. Reads the plan's
 * name and one date, never a price, a payment or another Workspace's content. */
export async function organisationPlanStatus(actor: Actor, now = new Date()): Promise<PlanStatus> {
  if (actor.role === "guest") throw new Forbidden();
  const organisation = await payerOf(actor);
  // Null while the Organisation may hold no plan, or Ziffr Cloud never pushed one for it.
  if (!(await organisationFeatureAccess(organisation.id, "release_lists", now))) return { active: false, size: null, endsAt: null };
  const [row, over] = await Promise.all([
    db().from("feature_access_organisations").select("size").eq("organisation_id", organisation.id).maybeSingle(),
    db().from("feature_access_organisation_overrides").select("ends_at").eq("organisation_id", organisation.id),
  ]);
  if (row.error || over.error) throw new Error("The plan could not be read.");
  const size = (row.data?.size as string | null | undefined) ?? null;
  const ends = (over.data ?? []).map((o) => o.ends_at as string | null).filter((e): e is string => e !== null);
  const endsAt = ends.length ? ends.reduce((a, b) => (new Date(a) > new Date(b) ? a : b)) : null;
  // A plan whose every date has passed is not active; the daily sweep of Ziffr Cloud clears it later.
  const lapsed = endsAt !== null && new Date(endsAt).getTime() <= now.getTime();
  return { active: size !== null && !lapsed, size, endsAt: lapsed ? null : endsAt };
}
