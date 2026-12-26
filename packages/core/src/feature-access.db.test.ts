// Feature Access against the real database (spec 0081, ticket #1708): on, off, override, expiry and lapse, the account of
// the Workspace's Owner, no Ziffr Cloud meaning everything on, what Ziffr Cloud may push, and the Admin screen's rows.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CloudNotFound } from "./cloud-api";
import { db } from "./db";
import { accountFeatureAccess, assertFeature, cloudFeatureAccess, FeatureUnavailable, featureAccess, featureAccessOverview, featureAccessStatus, FREE_CATALOGUE_VERSION, InvalidFeatureInput, UnknownFeatureKey, payerOf, setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { Forbidden } from "./actor";
import { AAL2, workspace } from "./test/db-fixtures";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; size = `plan ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
async function owned() {
  const w = await workspace("Feature");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { owner, actor: w.actor(owner) };
}

describe("feature access", () => {
  it("has every feature on without Ziffr Cloud", async () => {
    delete process.env.ZIFFR_CLOUD_KEY;
    const { actor } = await owned();
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: true, source: "default" });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: null, source: "default" });
    await expect(assertFeature(actor, "release_lists")).resolves.toBeTruthy();
  });

  it("is off with Ziffr Cloud until a plan or an override gives it", async () => {
    const { owner, actor } = await owned();
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: false, source: "default" });
    await expect(assertFeature(actor, "release_lists")).rejects.toBeInstanceOf(FeatureUnavailable);
    await expect(assertFeature(actor, "release_lists")).rejects.toBeInstanceOf(Forbidden);
    await setCloudFeatureSize(caller, { size, values: { release_lists: true, release_list_recipients: 10 } });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: true, source: "size" });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: 10, source: "size" });
  });

  it("lets an override replace the plan's value, and an ended one count for nothing", async () => {
    const { owner, actor } = await owned();
    await setCloudFeatureSize(caller, { size, values: { release_list_recipients: 10 } });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [{ key: "release_list_recipients", value: 2, reason: "Pilot", endsAt: null }] });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: 2, source: "override" });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [{ key: "release_list_recipients", value: 2, reason: "Pilot", endsAt: "2999-01-01T00:00:00Z" }] });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: 2, source: "override" });
    // The same override seen after its end: the plan's value is back.
    expect(await accountFeatureAccess(owner, "release_list_recipients", new Date("3000-01-01T00:00:00Z"))).toMatchObject({ value: 10, source: "size" });
  });

  it("tells a lapse: an ended override with no plan leaves the key off and lapsed, and the gate refuses", async () => {
    const { owner, actor } = await owned();
    await setCloudFeatureAccount(caller, { account: owner, size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: "2999-01-01T00:00:00Z" }] });
    await assertFeature(actor, "release_lists");
    const later = new Date("3000-01-01T00:00:00Z");
    expect(await accountFeatureAccess(owner, "release_lists", later)).toMatchObject({ value: false, source: "default", lapsed: true });
    await db().from("feature_access_overrides").update({ ends_at: "2000-01-01T00:00:00Z" }).eq("person_id", owner);
    await expect(assertFeature(actor, "release_lists")).rejects.toBeInstanceOf(FeatureUnavailable);
  });

  it("checks the account of the Workspace's Owner, not the Actor's own", async () => {
    const w = await workspace("Feature two");
    cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const member = await w.person("member");
    await setCloudFeatureAccount(caller, { account: owner, size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
    expect(await featureAccess(w.actor(member, "member"), "release_lists")).toMatchObject({ value: true });
    expect(await payerOf(owner)).toBe(owner);
  });

  it("refuses a key the registry does not define", async () => {
    const { actor } = await owned();
    await expect(featureAccess(actor, "not_a_key")).rejects.toThrow(/not defined/);
    await expect(setCloudFeatureSize(caller, { size, values: { not_a_key: true } })).rejects.toThrow();
    await expect(setCloudFeatureSize(caller, { size, values: { release_lists: 3 } })).rejects.toThrow();
  });

  it("answers 404 for an account that does not exist, and reads back what was set", async () => {
    const { owner } = await owned();
    await expect(setCloudFeatureAccount(caller, { account: "t-missing", size: null, overrides: [] })).rejects.toBeInstanceOf(CloudNotFound);
    await setCloudFeatureSize(caller, { size, values: { release_lists: true } });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [{ key: "release_lists", value: false, reason: "Paused", endsAt: null }] });
    const page = await cloudFeatureAccess(caller, { limit: 100 });
    expect(page.sizes[size]).toEqual({ release_lists: true });
    // Only keys, values, reasons and ids leave: no name, no email.
    const item = page.items.find((i) => i.account === owner);
    expect(item).toEqual({ account: owner, size, overrides: [{ key: "release_lists", value: false, reason: "Paused", endsAt: null }], catalogue: null });
  });

  it("stores the Catalogue version with each pushed value, lists the grants for an Installation Admin, and refuses a bad version", async () => {
    const { owner, actor } = await owned();
    const admin = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: admin, name: "Admin", role: "", color: "#000", email: null, slack_handle: null });
    await db().from("installation_admins").insert({ person_id: admin });
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", admin); });
    await expect(featureAccessStatus(actor)).rejects.toBeInstanceOf(Forbidden);
    // The four limit keys are pushable; an unknown key and a bad version are refused and nothing is saved.
    await setCloudFeatureSize(caller, { size, catalogue: 41, values: { workspaces: 3, workspace_metrics: 50, metric_pool: 500, people: 25 } });
    await setCloudFeatureAccount(caller, { account: owner, size, catalogue: 41, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: "2999-01-01T00:00:00Z" }] });
    await expect(setCloudFeatureSize(caller, { size, catalogue: 0, values: {} })).rejects.toBeInstanceOf(InvalidFeatureInput);
    await expect(setCloudFeatureSize(caller, { size, catalogue: 1.5, values: {} })).rejects.toBeInstanceOf(InvalidFeatureInput);
    await expect(setCloudFeatureSize(caller, { size, catalogue: 2, values: { seats: 1 } })).rejects.toBeInstanceOf(UnknownFeatureKey);
    const status = await featureAccessStatus({ personId: admin, assurance: AAL2 });
    expect(status.freeCatalogueVersion).toBe(FREE_CATALOGUE_VERSION);
    expect(status.appliedCatalogueVersion).toBeGreaterThanOrEqual(41);
    expect(status.grants).toContainEqual({ key: "workspaces", value: 3, until: null, source: "cloud", catalogue: 41 });
    expect(status.grants.some((g) => g.key === "release_lists" && g.value === true && g.catalogue === 41 && g.source === "cloud" && g.until !== null)).toBe(true);
    // An older caller that sends no version replaces the values and leaves the version not given.
    await setCloudFeatureSize(caller, { size, values: { workspaces: 3 } });
    const page = await cloudFeatureAccess(caller, { limit: 100 });
    expect(page.sizes[size]).toEqual({ workspaces: 3 });
    const after = await featureAccessStatus({ personId: admin, assurance: AAL2 });
    expect(after.grants).toContainEqual({ key: "workspaces", value: 3, until: null, source: "cloud", catalogue: null });
  });

  it("shows each key's source to an Installation Admin only", async () => {
    const { owner, actor } = await owned();
    await expect(featureAccessOverview(actor)).rejects.toBeInstanceOf(Forbidden);
    const admin = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: admin, name: "Admin", role: "", color: "#000", email: null, slack_handle: null });
    await db().from("installation_admins").insert({ person_id: admin });
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", admin); });
    await setCloudFeatureAccount(caller, { account: owner, size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
    // Hosted, an Installation Admin at aal1 is refused: the second factor is required wherever ZIFFR_CLOUD_KEY is set.
    await expect(featureAccessOverview({ personId: admin, assurance: { level: "aal1", hasFactor: true, lastVerifiedAt: null } })).rejects.toThrow(/second factor/);
    const rows = await featureAccessOverview({ personId: admin, assurance: AAL2 });
    expect(rows.map((r) => r.key).sort()).toEqual(["analyses_paid", "analysis_recipes", "ask_with_own_key", "goals_ratings", "guests", "hierarchies", "kit_tools", "metric_pool", "organisation_admin", "own_powerpoint", "partner_edition", "peer_standing_peers", "people", "promotion", "release_list_recipients", "release_lists", "workspace_metrics", "workspaces"]);
    expect(rows.find((r) => r.key === "release_lists")).toMatchObject({ source: "cloud", overrides: [{ value: true, reason: "Pilot", ended: false }] });
    delete process.env.ZIFFR_CLOUD_KEY;
    expect((await featureAccessOverview({ personId: admin, assurance: AAL2 })).every((r) => r.source === "installation" && r.overrides.length === 0)).toBe(true);
  });
});
