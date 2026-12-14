// The upgrade box at the foot of the menu (GLOSSARY: Billing Owner, Trial Workspace, Workspace Limit, plan): whether
// this person is offered to buy a plan here, and the two numbers the box shows. Only the one person who may buy is told
// anything: the same condition as "Change plan" in the Workspace's settings. Hosted Ziffr only; self-hosted answers null.
import type { Actor } from "./actor";
import { billingOwnerOf } from "./billing-owner";
import { handoverOffered } from "./cloud-api";
import { db } from "./db";
import { isPracticeOrShowcase } from "./practice";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { trialEndsAt } from "./trials";
import { limitOf, metricCount } from "./workspace-limits";

/** What the box says: a trial with its days left (`used` is the share of it gone, 0 to 1), or the Metrics held of the
 * Installation's default Workspace Limit. Nothing else about the Workspace goes to the browser. */
export type UpgradeOffer = { kind: "trial"; daysLeft: number; used: number } | { kind: "free"; metrics: number; limit: number };

/** The upgrade box for this person here, or null: not hosted, not the Billing Owner signed in as themselves, the demo,
 * a Practice Workspace, a paying Organisation, a Workspace with a plan (its own or its Organisation's) or any limit but the
 * default.
 * It runs on every page, so everyone who is not an Owner on hosted Ziffr is answered without reading the database. */
export async function upgradeOffer(actor: Actor, env: Record<string, string | undefined> = process.env): Promise<UpgradeOffer | null> {
  if (actor.key || !handoverOffered(actor, env)) return null;
  const id = actor.workspaceId;
  if ((await billingOwnerOf(id)) !== actor.personId) return null;
  const [own, workspace, practice] = await Promise.all([
    db().from("workspace_limits").select("workspace_id").eq("workspace_id", id).maybeSingle(),
    db().from("workspaces").select("organisation_id, closed_because, organisations(workspace_metrics_limit)").eq("id", id).maybeSingle(),
    isPracticeOrShowcase(id),
  ]);
  if (own.error || workspace.error) throw new Error("The Workspace could not be read.");
  const w = workspace.data as unknown as { organisation_id: string; closed_because: string | null; organisations: { workspace_metrics_limit: number | null } | null } | null;
  // A limit of its own is a bought plan (even while a trial's date is still there) or an Installation Admin's choice.
  if (!w || practice || own.data || w.closed_because === "cancelled" || w.organisations?.workspace_metrics_limit != null) return null;
  const [pool, paying] = await Promise.all([
    db().from("organisation_pools").select("organisation_id").eq("organisation_id", w.organisation_id).maybeSingle(),
    // A paid plan or a plan Ziffr Cloud pushed, also one that names no Metric limit. The Installation's allowances of an
    // Organisation that is not paying do not count: those are exactly who the box is for.
    db().rpc("organisation_is_paying", { p_organisation: w.organisation_id }),
  ]);
  if (pool.error || paying.error) throw new Error("The Workspace could not be read.");
  if (pool.data || paying.data) return null;
  const ends = await trialEndsAt(id);
  if (ends) {
    const { days } = await trialLimitsInEffect();
    const daysLeft = Math.max(0, Math.ceil((ends.getTime() - Date.now()) / 86_400_000));
    return { kind: "trial", daysLeft, used: days > 0 ? Math.min(1, Math.max(0, 1 - daysLeft / days)) : 1 };
  }
  const limit = await limitOf(id);
  return limit?.metrics != null ? { kind: "free", metrics: await metricCount(id), limit: limit.metrics } : null;
}
