// Metric limits through the resolver against the real database (spec 0087 ticket 1b; GLOSSARY: Workspace Limit, Metric Pool, plan,
// Organisation): a pushed workspace_metrics or metric_pool becomes the stored copy the triggers read, -1 beats a plan that sets a limit,
// a grant replaces the limit Ziffr Cloud set on a Workspace and a limit set by hand can only lower it, a pool from the resolver goes
// away with its grant but one from the pool route stays, a stale stored limit never refuses what is allowed now, and with nothing
// pushed nothing is stored. Limits are set the way production sets them, through a Cloud push, never by writing the stored copy
// (the core resolves again before it enforces), except in the one test of a stale copy.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation, setCloudFeatureSize } from "./feature-access";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { setCloudOrganisationPool } from "./organisation-pool";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { limitOf } from "./workspace-limits";

const caller = { keyId: "test" } as never;
const cleanups: (() => Promise<void>)[] = [];
let unhost: () => Promise<void>;
beforeEach(async () => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); unhost = await hostedInstallation(); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  await unhost();
  delete process.env.ZIFFR_CLOUD_KEY;
});
const quiet = (): MetricEffects => ({ ...metricEffects, promptSubmitter: vi.fn(async () => {}) });

async function setup() {
  const w = await workspace("Limit grants"); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const org = await organisationIdOf(w.id);
  cleanups.push(async () => {
    await db().from("feature_access_organisations").delete().eq("organisation_id", org);
    await db().from("organisation_pools").delete().eq("organisation_id", org);
    await db().from("workspace_limits").delete().eq("workspace_id", w.id);
  });
  return { w, owner, org };
}
const push = (org: string, overrides: { key: string; value: number }[], size: string | null = null) =>
  setCloudFeatureOrganisation(caller, org, { size, overrides: overrides.map((o) => ({ ...o, reason: "Test", endsAt: null })) });
const storedLimit = async (org: string) => (await db().from("organisations").select("workspace_metrics_limit, workspace_metrics_label").eq("id", org).single()).data as { workspace_metrics_limit: number | null; workspace_metrics_label: string | null };
const poolRow = async (org: string) => (await db().from("organisation_pools").select("metrics, granted").eq("organisation_id", org).maybeSingle()).data as { metrics: number; granted: boolean } | null;

describe("the Workspace Limit from a push", () => {
  it("stores nothing and refuses nothing while nothing is pushed", async () => {
    const { w, owner, org } = await setup();
    expect(await storedLimit(org)).toEqual({ workspace_metrics_limit: null, workspace_metrics_label: null });
    expect(await limitOf(w.id)).toBeNull();
    for (let i = 0; i < 3; i++) await createMetric(w.actor(owner), { name: `M${i}` }, quiet());
  });

  it("becomes the limit the trigger reads, and refuses a new Metric beyond its room in the limit's words", async () => {
    const { w, owner, org } = await setup();
    await push(org, [{ key: "workspace_metrics", value: 1 }]);
    expect(await limitOf(w.id)).toEqual({ metrics: 1, label: null });
    await createMetric(w.actor(owner), { name: "One" }, quiet());
    await createMetric(w.actor(owner), { name: "Two (in the grace)" }, quiet());
    await expect(createMetric(w.actor(owner), { name: "Three" }, quiet())).rejects.toThrow(/This Workspace holds 2 Metrics/);
  });

  it("is beaten by a pushed -1 over a plan that sets a limit", async () => {
    const { w, org } = await setup();
    const size = `plan ${randomUUID().slice(0, 8)}`;
    await setCloudFeatureSize(caller, { size, values: { workspace_metrics: 1 } });
    cleanups.push(async () => { await db().from("feature_access_sizes").delete().eq("size", size); });
    await push(org, [], size);
    expect(await limitOf(w.id)).toEqual({ metrics: 1, label: size });
    await push(org, [{ key: "workspace_metrics", value: -1 }], size);
    expect(await limitOf(w.id)).toBeNull();
    expect(await storedLimit(org)).toEqual({ workspace_metrics_limit: null, workspace_metrics_label: null });
    await push(org, [{ key: "workspace_metrics", value: 0 }], size);
    expect((await limitOf(w.id))?.metrics).toBe(0);
  });

  it("is rewritten when the plan it comes from changes", async () => {
    const { w, org } = await setup();
    const size = `plan ${randomUUID().slice(0, 8)}`;
    cleanups.push(async () => { await db().from("feature_access_sizes").delete().eq("size", size); });
    await setCloudFeatureSize(caller, { size, values: { workspace_metrics: 4 } });
    await push(org, [], size);
    await setCloudFeatureSize(caller, { size, values: { workspace_metrics: 9 } });
    expect(await limitOf(w.id)).toEqual({ metrics: 9, label: size });
  });

  it("replaces a limit Ziffr Cloud set on the Workspace, and a limit set by hand can only lower it", async () => {
    const { w, org } = await setup();
    const own = (metrics: number, set_by: string) => db().from("workspace_limits").upsert({ workspace_id: w.id, metrics, label: null, set_by, set_by_person: null }).throwOnError();
    await own(5, "cloud");
    await push(org, [{ key: "workspace_metrics", value: 10 }]);
    expect(await limitOf(w.id)).toEqual({ metrics: 10, label: null });
    await own(5, "installation_admin");
    expect(await limitOf(w.id)).toEqual({ metrics: 5, label: null });
    await push(org, [{ key: "workspace_metrics", value: 3 }]);
    expect(await limitOf(w.id)).toEqual({ metrics: 3, label: null });
    // Taking the grant away leaves the hand-set limit as it was.
    await push(org, []);
    expect(await limitOf(w.id)).toEqual({ metrics: 5, label: null });
  });

  it("never refuses with a stale stored copy: it is resolved again before a Metric is made", async () => {
    const { w, owner, org } = await setup();
    await db().from("organisations").update({ workspace_metrics_limit: 0 }).eq("id", org).throwOnError();
    await createMetric(w.actor(owner), { name: "Allowed" }, quiet());
    expect((await storedLimit(org)).workspace_metrics_limit).toBeNull();
  });
});

describe("the Metric Pool from a push", () => {
  it("is stored as a pool, replaces one the route set, and goes away with its grant", async () => {
    const { org } = await setup();
    await setCloudOrganisationPool(caller, org, 50);
    expect(await poolRow(org)).toEqual({ metrics: 50, granted: false });
    // A push that names no pool leaves the route's pool alone.
    await push(org, []);
    expect(await poolRow(org)).toEqual({ metrics: 50, granted: false });
    await push(org, [{ key: "metric_pool", value: 7 }]);
    expect(await poolRow(org)).toEqual({ metrics: 7, granted: true });
    await push(org, [{ key: "metric_pool", value: 7 }, { key: "workspace_metrics", value: 2 }]);
    expect(await poolRow(org)).toEqual({ metrics: 7, granted: true });
    await push(org, [{ key: "metric_pool", value: -1 }]);
    expect(await poolRow(org)).toBeNull();
  });

  it("is taken away by -1 on the pool route, and the Workspaces follow their own limit again", async () => {
    const { w, org } = await setup();
    await push(org, [{ key: "workspace_metrics", value: 4 }]);
    await setCloudOrganisationPool(caller, org, 1);
    expect(await limitOf(w.id)).toBeNull();
    const after = await setCloudOrganisationPool(caller, org, -1);
    expect(after).toMatchObject({ set: false, metrics: null });
    expect(await limitOf(w.id)).toEqual({ metrics: 4, label: null });
    await expect(setCloudOrganisationPool(caller, org, -2)).rejects.toThrow();
  });
});
