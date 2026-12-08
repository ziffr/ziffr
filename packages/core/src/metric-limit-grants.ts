// Metric limits through the resolver (spec 0087 ticket 1b, D9; GLOSSARY: Workspace Limit, Metric Pool, Organisation, plan, Feature Access):
// the two Feature Access keys `workspace_metrics` (the Workspace Limit every Workspace of an Organisation gets) and `metric_pool` (what
// all of its Workspaces may hold together) are resolved here and stored on the Organisation, which is the copy the database's Metric
// triggers read (workspace_limit_of, metrics_within_pool). The triggers, the grace and the words are those of specs 0029 and 0086,
// unchanged. A grant replaces the limit Ziffr Cloud set on a Workspace; a limit set by hand may only lower it (see the migration).
// Numbers only: nothing here reads or returns Workspace content. While every key is "no limit" (until spec 0087 ticket 8) nothing is stored.
import { db } from "./db";
import { cloudEnabled } from "./cloud-api";
import { eachOrganisationOnSize, organisationFeatureAccess, resolveFeature, withoutCloud, type FeatureAccess } from "./feature-access";
import { LIMIT_MAX, POOL_MAX } from "./workspace-limits";

/** What the resolver gives an Organisation for the two keys: null is no limit; `label` is the plan's name when the Workspace Limit
 * comes from a plan, so the refusal can say "its Team plan". */
export type MetricLimitGrants = { workspaceMetrics: number | null; label: string | null; pool: number | null };

// A number above what a limit or pool may be set to is "no limit", as the limit forms already say (LIMIT_MAX).
const asLimit = (a: FeatureAccess, max: number): number | null => (typeof a.value === "number" && a.value <= max ? a.value : null);

/** Resolves both keys for one Organisation from what Ziffr Cloud pushed for it (or no limit). */
export async function resolveMetricLimitGrants(organisationId: string, now = new Date()): Promise<MetricLimitGrants> {
  const read = async (key: "workspace_metrics" | "metric_pool"): Promise<FeatureAccess> =>
    cloudEnabled() ? ((await organisationFeatureAccess(organisationId, key, now)) ?? resolveFeature(key, { size: null, override: null }, now)) : withoutCloud(key, now);
  const [wm, pool] = await Promise.all([read("workspace_metrics"), read("metric_pool")]);
  let label: string | null = null;
  if (wm.source === "size" && typeof wm.value === "number") {
    const r = await db().from("feature_access_organisations").select("size").eq("organisation_id", organisationId).maybeSingle();
    if (r.error) throw new Error("Feature access could not be read.");
    const size = (r.data?.size as string | null | undefined) ?? null;
    label = size && size.length <= 30 ? size : null;
  }
  return { workspaceMetrics: asLimit(wm, LIMIT_MAX), label, pool: asLimit(pool, POOL_MAX) };
}

/** Resolves both keys again and stores the copy the triggers read, only where it changed; returns what is stored. Called on a Cloud
 * push, and before a Metric is made or brought back, so a limit that ended (an override's end date) never refuses what is allowed now. */
export async function refreshMetricLimits(organisationId: string): Promise<MetricLimitGrants> {
  // A push that lands between resolving and writing would be overwritten by the older numbers: after the write the grants are resolved
  // again and, if they changed, written once more (a later push resolves after its own commit, so the newest value always lands last).
  const first = await resolveMetricLimitGrants(organisationId);
  const wrote = await storeMetricLimits(organisationId, first);
  const again = await resolveMetricLimitGrants(organisationId);
  if (again.workspaceMetrics === first.workspaceMetrics && again.pool === first.pool && again.label === first.label) return wrote;
  return storeMetricLimits(organisationId, again);
}

/** Writes the grants to the Organisation where they differ from what is stored; returns them. */
async function storeMetricLimits(organisationId: string, grants: MetricLimitGrants): Promise<MetricLimitGrants> {
  const [org, pool] = await Promise.all([
    db().from("organisations").select("workspace_metrics_limit, workspace_metrics_label").eq("id", organisationId).maybeSingle(),
    db().from("organisation_pools").select("metrics, granted").eq("organisation_id", organisationId).maybeSingle(),
  ]);
  if (org.error || pool.error) throw new Error("The limits could not be read.");
  if (!org.data) return grants;
  const label = grants.workspaceMetrics === null ? null : grants.label;
  if (org.data.workspace_metrics_limit !== grants.workspaceMetrics || (org.data.workspace_metrics_label ?? null) !== label) {
    const { error } = await db().rpc("organisation_workspace_metrics_set", { p_organisation: organisationId, p_metrics: grants.workspaceMetrics, p_label: label });
    if (error) throw new Error("The Workspace Limit could not be saved.");
  }
  // A pool the resolver gave replaces one the pool route set; with no granted pool nothing is taken from one the route set.
  const row = pool.data as { metrics: number; granted: boolean } | null;
  if (grants.pool !== null ? !row || row.metrics !== grants.pool || !row.granted : !!row?.granted) {
    const { error } = await db().rpc("organisation_pool_apply", { p_organisation: organisationId, p_metrics: grants.pool, p_granted: true });
    if (error) throw new Error("The Metric Pool could not be saved.");
  }
  return grants;
}

/** refreshMetricLimits for the Organisation of a Workspace. The demo's Organisation (implicit) holds no plan, so it is left alone. */
export async function refreshMetricLimitsOfWorkspace(workspaceId: string): Promise<void> {
  const w = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  if (w.error) throw new Error("The Workspace could not be read.");
  if (w.data?.organisation_id) await refreshMetricLimits(w.data.organisation_id as string);
}

/** Every Organisation on a plan, again, after the plan changed (their grants have new numbers). */
export async function refreshMetricLimitsForSize(size: string): Promise<void> {
  await eachOrganisationOnSize(size, async (id) => { await refreshMetricLimits(id); });
}
