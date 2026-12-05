// The Metric pool of an Organisation against the real database (spec 0086 step 3, ticket #1962; GLOSSARY: Organisation, Workspace Limit):
// every Workspace of the Organisation draws from it until it is out, two Workspaces making the last Metric at once cannot both
// succeed, the refusal names the pool, lowering it below the usage keeps what exists and refuses what is new, giving a Metric back
// frees a slot, a Workspace without a pool keeps the Workspace Limit, the demo, Practice and Trial Workspaces stay out, and the counter never drifts.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { archiveMetric, restoreMetric } from "./archived-metrics";
import { CloudNotFound, CloudConflict } from "./cloud-api";
import type { Actor } from "./actor";
import { db } from "./db";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { getCloudOrganisationPool, setCloudOrganisationPool } from "./organisation-pool";
import { DEMO_WORKSPACE_ID } from "./team";
import { hostedInstallation, implicitOrganisationId, organisationIdOf, workspace } from "./test/db-fixtures";
import { LimitReached, PoolReached } from "./workspace-limits";

const caller = { keyId: "test" } as never;
const cleanups: (() => Promise<void>)[] = [];
let unhost: () => Promise<void>;
beforeEach(async () => { unhost = await hostedInstallation(); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  await unhost();
});
const quiet = (): MetricEffects => ({ ...metricEffects, promptSubmitter: vi.fn(async () => {}) });

/** A Workspace of the same Organisation as `first`, with an Owner. */
async function sibling(orgId: string) {
  const id = randomUUID(); const pid = `t-${randomUUID()}`;
  await db().from("workspaces").insert({ id, name: "Sibling", organisation_id: orgId });
  await db().from("profiles").insert({ id: pid, name: "Sibling owner", role: "", color: "#000" });
  await db().from("memberships").insert({ workspace_id: id, user_id: pid, role: "owner" });
  cleanups.push(async () => {
    await db().from("metrics").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
    await db().from("profiles").delete().eq("id", pid);
  });
  return { id, owner: pid, actor: { personId: pid, workspaceId: id, role: "owner" as const } };
}
async function twoWorkspaces() {
  const a = await workspace("Pool A"); cleanups.push(a.cleanup);
  const owner = await a.person("owner");
  const org = await organisationIdOf(a.id);
  const b = await sibling(org);
  return { a, owner, org, b, make: (actor: Actor, name = "M") => createMetric(actor, { name }, quiet()) };
}
const pool = async (org: string) => (await db().from("organisation_pools").select("metrics, used").eq("organisation_id", org).single()).data as { metrics: number; used: number };
const drift = async (org: string) => (await db().rpc("organisation_pool_drift", { p_organisation: org })).data as number;

describe("the Metric pool", () => {
  it("is drawn on by every Workspace of the Organisation, with no allocation", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 5);
    // One Workspace may take all but one of them; the other still has the rest.
    for (let i = 0; i < 4; i++) await make(a.actor(owner));
    await make(b.actor);
    await expect(make(a.actor(owner))).rejects.toBeInstanceOf(PoolReached);
    await expect(make(b.actor)).rejects.toBeInstanceOf(PoolReached);
    expect(await pool(org)).toEqual({ metrics: 5, used: 5 });
  });

  it("lets only one of two Workspaces make the last Metric at once", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 1);
    for (let round = 0; round < 5; round++) {
      const results = await Promise.allSettled([make(a.actor(owner), `A${round}`), make(b.actor, `B${round}`)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(refused.reason).toBeInstanceOf(PoolReached);
      expect(await pool(org)).toEqual({ metrics: 1, used: 1 });
      await db().from("metrics").delete().in("workspace_id", [a.id, b.id]);
      expect(await pool(org)).toEqual({ metrics: 1, used: 0 });
    }
    expect(await drift(org)).toBe(0);
  });

  it("refuses a bulk insert that does not fit, all of it", async () => {
    const { a, owner, org } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 2);
    const row = (n: number) => ({ slug: `bulk-${n}-${randomUUID().slice(0, 6)}`, name: `Bulk ${n}`, workspace_id: a.id, owner_id: owner, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher" });
    const { error } = await db().from("metrics").insert([row(1), row(2), row(3)]);
    expect(error?.code).toBe("ZF447");
    expect(await pool(org)).toEqual({ metrics: 2, used: 0 });
    expect((await db().from("metrics").insert([row(1), row(2)])).error).toBeNull();
    expect(await pool(org)).toEqual({ metrics: 2, used: 2 });
  });

  it("names the pool in plain words and nothing of other Workspaces", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 1);
    await make(a.actor(owner), "Secret sibling Metric");
    const e = await make(b.actor).catch((x) => x as PoolReached);
    expect(e).toBeInstanceOf(PoolReached);
    expect(e).toBeInstanceOf(LimitReached);
    expect((e as PoolReached).message).toBe("Your Organisation has used all 1 Metric.");
    expect((e as PoolReached).message).not.toContain("Secret");
    await setCloudOrganisationPool(caller, org, 1200);
    expect(await make(b.actor)).toBeTruthy();
  });

  it("keeps what exists when Cloud lowers the pool below the usage, and refuses what is new", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 5);
    for (let i = 0; i < 3; i++) await make(a.actor(owner));
    expect(await setCloudOrganisationPool(caller, org, 1)).toMatchObject({ set: true, metrics: 1, used: 3 });
    expect((await db().from("metrics").select("id").eq("workspace_id", a.id)).data).toHaveLength(3);
    await expect(make(b.actor)).rejects.toBeInstanceOf(PoolReached);
    // Back to the number: still no room until the usage is below it.
    const ids = ((await db().from("metrics").select("id").eq("workspace_id", a.id)).data ?? []).map((m) => m.id as number);
    await db().from("metrics").delete().in("id", ids.slice(0, 2));
    await expect(make(b.actor)).rejects.toBeInstanceOf(PoolReached);
    await db().from("metrics").delete().eq("id", ids[2]!);
    expect(await make(b.actor)).toBeTruthy();
    expect(await drift(org)).toBe(0);
  });

  it("gives a slot back when a Metric is archived or deleted, and refuses bringing one back into a full pool", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 2);
    const m1 = await make(a.actor(owner), "One");
    await make(b.actor, "Two");
    await expect(make(a.actor(owner))).rejects.toBeInstanceOf(PoolReached);
    await archiveMetric(a.actor(owner), m1.id);
    expect((await pool(org)).used).toBe(1);
    const m3 = await make(b.actor, "Three");
    await expect(restoreMetric(a.actor(owner), m1.id)).rejects.toBeInstanceOf(PoolReached);
    expect((await pool(org)).used).toBe(2);
    await db().from("metrics").delete().eq("id", m3.id);
    expect((await restoreMetric(a.actor(owner), m1.id)).restored).toBe(true);
    expect(await pool(org)).toEqual({ metrics: 2, used: 2 });
    expect(await drift(org)).toBe(0);
  });

  it("follows the pool, not the Workspace Limit, in an Organisation that has one; one without a pool keeps its limit", async () => {
    const withPool = await twoWorkspaces();
    await db().from("workspace_limits").insert({ workspace_id: withPool.a.id, metrics: 1, label: null, set_by: "cloud" });
    await setCloudOrganisationPool(caller, withPool.org, 4);
    for (let i = 0; i < 3; i++) await withPool.make(withPool.a.actor(withPool.owner));
    expect((await db().from("workspaces").select("over_limit_since").eq("id", withPool.a.id).single()).data?.over_limit_since).toBeNull();
    // Another Organisation, no pool: the Workspace Limit of 1 (room one more, a grace) as ever.
    const plain = await workspace("No pool"); cleanups.push(plain.cleanup);
    const owner = await plain.person("owner");
    await plain.limit(1);
    await createMetric(plain.actor(owner), { name: "First" }, quiet());
    await createMetric(plain.actor(owner), { name: "Second, in the room" }, quiet());
    const e = await createMetric(plain.actor(owner), { name: "Third" }, quiet()).catch((x) => x);
    expect(e).toBeInstanceOf(LimitReached);
    expect(e).not.toBeInstanceOf(PoolReached);
    // Setting a pool later takes over: the Workspace's grace is cleared and its own limit no longer applies.
    await setCloudOrganisationPool(caller, await organisationIdOf(plain.id), 10);
    expect((await db().from("workspaces").select("over_limit_since").eq("id", plain.id).single()).data?.over_limit_since).toBeNull();
    expect(await createMetric(plain.actor(owner), { name: "Third, in the pool" }, quiet())).toBeTruthy();
    expect(await pool(await organisationIdOf(plain.id))).toEqual({ metrics: 10, used: 3 });
  });

  it("neither counts nor refuses a Practice or Trial Workspace, and counts a Trial one once it is no trial", async () => {
    const { a, owner, org, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 1);
    await make(a.actor(owner));
    const trial = await sibling(org);
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) }).eq("id", trial.id);
    await make(trial.actor, "In a trial"); await make(trial.actor, "Another in the trial");
    expect((await pool(org)).used).toBe(1);
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", trial.id);
    expect(await pool(org)).toEqual({ metrics: 1, used: 3 });
    expect(await drift(org)).toBe(0);
  });

  it("holds no pool for the implicit Organisation or the demo", async () => {
    await expect(setCloudOrganisationPool(caller, await implicitOrganisationId(), 5)).rejects.toBeInstanceOf(CloudConflict);
    await expect(setCloudOrganisationPool(caller, randomUUID(), 5)).rejects.toBeInstanceOf(CloudNotFound);
    await expect(setCloudOrganisationPool(caller, "not-an-id", 5)).rejects.toBeInstanceOf(CloudNotFound);
    await expect(getCloudOrganisationPool(caller, randomUUID())).rejects.toBeInstanceOf(CloudNotFound);
    const demoOrg = await organisationIdOf(DEMO_WORKSPACE_ID);
    // The database refuses it too, whatever the core says.
    expect((await db().rpc("organisation_pool_set", { p_organisation: demoOrg, p_metrics: 5 })).error?.code).toBe("ZF448");
    expect((await db().rpc("organisation_pool_set", { p_organisation: await implicitOrganisationId(), p_metrics: 5 })).error?.code).toBe("ZF448");
  });

  it("rejects a pool that is no whole number from 0 to 1,000,000 (or -1), writing nothing", async () => {
    const { org } = await twoWorkspaces();
    for (const bad of [-2, 1.5, 1_000_001, Number.NaN]) await expect(setCloudOrganisationPool(caller, org, bad)).rejects.toThrow(/whole number/);
    expect(await getCloudOrganisationPool(caller, org)).toEqual({ organisation: org, set: false, metrics: null, used: null });
    expect(await setCloudOrganisationPool(caller, org, 0)).toMatchObject({ set: true, metrics: 0, used: 0 });
  });

  it("counts again after a Workspace is deleted with Metrics in it, and after a mix of changes", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 20);
    const made = [];
    for (let i = 0; i < 4; i++) made.push(await make(a.actor(owner), `A${i}`));
    for (let i = 0; i < 3; i++) made.push(await make(b.actor, `B${i}`));
    await archiveMetric(a.actor(owner), made[0]!.id);
    await db().from("metrics").delete().eq("id", made[1]!.id);
    await db().from("metrics").delete().eq("id", made[0]!.id); // an archived one: no second give-back
    await restoreMetric(b.actor, made[0]!.id).catch(() => {}); // already deleted: nothing
    // Move a Metric between two Workspaces of the Organisation: counts once, before and after.
    await db().from("metrics").update({ workspace_id: a.id, owner_id: owner }).eq("id", made[4]!.id);
    expect(await drift(org)).toBe(0);
    expect((await pool(org)).used).toBe(5);
    // The Workspace goes with its Metrics.
    await db().from("metrics").delete().eq("workspace_id", b.id);
    await db().from("workspaces").delete().eq("id", b.id);
    expect(await drift(org)).toBe(0);
    expect((await pool(org)).used).toBe(await realCount(a.id));
  });

  it("gives the slots back exactly once when a Workspace is deleted with its Metrics still in it", async () => {
    const { a, owner, org, b, make } = await twoWorkspaces();
    await setCloudOrganisationPool(caller, org, 20);
    for (let i = 0; i < 2; i++) await make(a.actor(owner), `A${i}`);
    for (let i = 0; i < 3; i++) await make(b.actor, `B${i}`);
    expect((await pool(org)).used).toBe(5);
    // No deleting of the Metrics first: they go with the Workspace.
    expect((await db().from("workspaces").delete().eq("id", b.id)).error).toBeNull();
    expect(await pool(org)).toEqual({ metrics: 20, used: 2 });
    expect(await drift(org)).toBe(0);
  });

  it("counts Metrics that exist before the pool is set, and a second PUT repairs a drifted counter", async () => {
    const { a, owner, org, make } = await twoWorkspaces();
    for (let i = 0; i < 3; i++) await make(a.actor(owner), `Before${i}`);
    expect(await setCloudOrganisationPool(caller, org, 10)).toMatchObject({ metrics: 10, used: 3 });
    await db().from("organisation_pools").update({ used: 0 }).eq("organisation_id", org);
    expect(await drift(org)).toBe(-3);
    expect(await setCloudOrganisationPool(caller, org, 10)).toMatchObject({ metrics: 10, used: 3 });
    expect(await drift(org)).toBe(0);
  });

  it("never lets a Workspace move to another Organisation, leaving both pools as they were", async () => {
    const { a, owner, org, make } = await twoWorkspaces();
    const other = await workspace("Pool other"); cleanups.push(other.cleanup);
    const otherOrg = await organisationIdOf(other.id);
    await setCloudOrganisationPool(caller, org, 10); await setCloudOrganisationPool(caller, otherOrg, 7);
    await make(a.actor(owner));
    const r = await db().from("workspaces").update({ organisation_id: otherOrg }).eq("id", a.id);
    expect(r.error?.code).toBe("ZF0O1");
    expect(await organisationIdOf(a.id)).toBe(org);
    expect(await pool(org)).toEqual({ metrics: 10, used: 1 });
    expect(await pool(otherOrg)).toEqual({ metrics: 7, used: 0 });
  });
});

async function realCount(workspaceId: string) {
  return (await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).is("archived_at", null)).count ?? 0;
}
