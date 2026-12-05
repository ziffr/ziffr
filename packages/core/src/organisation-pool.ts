// The Metric pool of an Organisation (GLOSSARY: Organisation, Workspace Limit, Metric; spec 0086 step 3, ticket #1962): the Metrics
// all an Organisation's Workspaces may hold together, set only by Ziffr Cloud. The check and the counter live in the database
// (migration organisation_pool, trigger metrics_within_pool), in the same transaction as the Metric they count; this module
// is the Cloud API's side (set, read) and the words of the refusal. It reads and gives no Workspace content: numbers only.
import type { CloudCaller } from "./cloud-api";
import { db } from "./db";
import { knownOrganisation, NO_LIMIT, refuseImplicitOrganisation } from "./feature-access";
import { recordServiceEvent } from "./installation-admins";
import { POOL_MAX } from "./workspace-limits";

/** What Ziffr Cloud set for an Organisation, as it reads it back: `set` is false (and the numbers null) while it never set a pool. */
export type CloudOrganisationPool = { organisation: string; set: boolean; metrics: number | null; used: number | null };

/** Ziffr Cloud sets or replaces an Organisation's pool. The implicit Organisation is a conflict (409), one this Installation does not
 * hold is CloudNotFound; -1 takes the pool away; a number that is not a whole number from 0 to POOL_MAX is refused, nothing saved. Lowering it below what is
 * used keeps every Metric and refuses new ones. */
export async function setCloudOrganisationPool(caller: CloudCaller, organisationId: string, metrics: number): Promise<CloudOrganisationPool> {
  // -1 is no limit (spec 0087): the pool is taken away and the Workspaces follow their own limits again.
  if (!Number.isInteger(metrics) || metrics < NO_LIMIT || metrics > POOL_MAX) throw new Error(`metrics is a whole number from 0 to ${POOL_MAX.toLocaleString("en-US")}, or -1 for no limit.`);
  await refuseImplicitOrganisation(organisationId, "This Organisation cannot hold a pool.");
  const id = await knownOrganisation(organisationId);
  // Set by the route, not by the resolver: a later grant replaces it, and a grant going away leaves it (migration metric_limit_grants).
  const { error } = await db().rpc("organisation_pool_apply", { p_organisation: id, p_metrics: metrics === NO_LIMIT ? null : metrics, p_granted: false });
  if (error) throw new Error("The pool could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "organisation_pool.set", id);
  return getCloudOrganisationPool(caller, id);
}

/** What Ziffr Cloud set for an Organisation; CloudNotFound for one this Installation does not hold. */
export async function getCloudOrganisationPool(_caller: CloudCaller, organisationId: string): Promise<CloudOrganisationPool> {
  const id = await knownOrganisation(organisationId);
  const { data, error } = await db().from("organisation_pools").select("metrics, used").eq("organisation_id", id).maybeSingle();
  if (error) throw new Error("The pool could not be read.");
  return { organisation: id, set: !!data, metrics: (data?.metrics as number | undefined) ?? null, used: (data?.used as number | undefined) ?? null };
}
