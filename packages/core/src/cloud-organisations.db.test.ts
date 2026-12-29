// Feature Access and the Cloud API v2 by Organisation (spec 0086 step 2, ticket #1961), against the real database: payerOf gives a
// Workspace its Organisation, every Workspace of an Organisation gets the Organisation's Feature Access once Ziffr Cloud pushed one
// (and the Billing Owner's account until then), an Organisation this Installation does not hold is never written, an Organisation
// Admin has no way in, and nothing returned names a Workspace's content.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Actor } from "./actor";
import { CloudConflict, CloudNotFound, handover } from "./cloud-api";
import { DEMO_WORKSPACE_ID } from "./team";
import { cloudOrganisation, cloudOrganisations } from "./cloud-organisations";
import { db } from "./db";
import {
  cloudFeatureAccessByOrganisation, featureAccess, getCloudFeatureOrganisation, InvalidFeatureInput, organisationFeatureAccess, payerOf,
  setCloudFeatureAccount, setCloudFeatureOrganisation, setCloudFeatureSize,
} from "./feature-access";
import { visibleMetricIds } from "./access";
import { listOrganisationWorkspaces, organisationActor } from "./organisations";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";
import { writeOrganisationLog } from "./organisation-log";

// The real writer, wrapped so one test can make it fail.
vi.mock("./organisation-log", async (actual) => {
  const real = await actual<typeof import("./organisation-log")>();
  return { ...real, writeOrganisationLog: vi.fn(real.writeOrganisationLog) };
});

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
// Hosted, so each Workspace gets an Organisation of its own (a self-hosted Installation has the one implicit Organisation).
beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  size = `plan ${randomUUID().slice(0, 8)}`;
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
});
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0).reverse()) await c();
  // Last: the flag cannot go while Organisations of their own remain, which leave with their Workspaces above.
  await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError();
});
const orgOf = async (workspaceId: string) => (await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError()).data!.organisation_id as string;
async function ws(name = "Org Cloud") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
/** A further Workspace in an existing Organisation (the product never moves one, so it is made there), removed with the test. */
async function sibling(organisationId: string, name: string): Promise<{ id: string; actor: Actor }> {
  const id = randomUUID();
  await db().from("workspaces").insert({ id, name, organisation_id: organisationId }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return { id, actor: { personId: `t-${randomUUID()}`, workspaceId: id, role: "member" } };
}

describe("payerOf", () => {
  it("still gives an account itself", async () => {
    expect(await payerOf("t-someone")).toBe("t-someone");
  });

  it("gives a Workspace its Organisation, id and name only", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    const o = await payerOf(w.actor(owner));
    expect(o).toEqual({ id: await orgOf(w.id), name: expect.any(String) });
    expect(Object.keys(o).sort()).toEqual(["id", "name"]);
  });
});

describe("Feature Access by Organisation", () => {
  it("follows the Billing Owner's account until Ziffr Cloud pushes for the Organisation, then the Organisation", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    const actor = w.actor(owner);
    await setCloudFeatureSize(caller, { size, values: { release_lists: true, release_list_recipients: 10 } });
    // Nothing pushed for the Organisation: the old rule, unchanged.
    expect(await organisationFeatureAccess(await orgOf(w.id), "release_lists")).toBeNull();
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: false, source: "default" });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: true, source: "size" });
    // Pushed for the Organisation: it wins, even over the account's plan.
    const org = await orgOf(w.id);
    await setCloudFeatureOrganisation(caller, org, { size: null, overrides: [] });
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: false, source: "default" });
    await setCloudFeatureOrganisation(caller, org, { size, overrides: [{ key: "release_list_recipients", value: 3, reason: "Pilot", endsAt: null }] });
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: true, source: "size" });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: 3, source: "override" });
  });

  it("gives every Workspace of an Organisation the same, and a Workspace of another none of it", async () => {
    const a = await ws("Alpha");
    const c = await ws("Gamma");
    const oa = await orgOf(a.id);
    const b = await sibling(oa, "Beta");
    expect(await orgOf(c.id)).not.toBe(oa);
    await setCloudFeatureSize(caller, { size, values: { release_lists: true } });
    await setCloudFeatureOrganisation(caller, oa, { size, overrides: [] });
    expect(await featureAccess(a.actor(await a.person("member"), "member"), "release_lists")).toMatchObject({ value: true });
    expect(await featureAccess(b.actor, "release_lists")).toMatchObject({ value: true });
    expect(await featureAccess(c.actor(await c.person("owner")), "release_lists")).toMatchObject({ value: false });
  });

  it("has every feature on without Ziffr Cloud, whatever was pushed", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    await setCloudFeatureOrganisation(caller, await orgOf(w.id), { size: null, overrides: [] });
    delete process.env.ZIFFR_CLOUD_KEY;
    expect(await featureAccess(w.actor(owner), "release_lists")).toMatchObject({ value: true, source: "default" });
  });

  it("lets an ended override count for nothing", async () => {
    const w = await ws();
    const org = await orgOf(w.id);
    await setCloudFeatureOrganisation(caller, org, { size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: "2999-01-01T00:00:00Z" }] });
    expect(await organisationFeatureAccess(org, "release_lists")).toMatchObject({ value: true, source: "override" });
    expect(await organisationFeatureAccess(org, "release_lists", new Date("3000-01-01T00:00:00Z"))).toMatchObject({ value: false, lapsed: true });
  });
});

describe("what Ziffr Cloud pushes and reads by Organisation", () => {
  it("replaces plan and overrides, reads them back and lists them by id", async () => {
    const w = await ws();
    const org = await orgOf(w.id);
    expect(await getCloudFeatureOrganisation(caller, org)).toEqual({ organisation: org, set: false, size: null, overrides: [], catalogue: null, paidPlan: false });
    const set = await setCloudFeatureOrganisation(caller, org, { size, overrides: [{ key: "release_list_recipients", value: 7, reason: "Pilot", endsAt: "2999-01-01T00:00:00Z" }] });
    expect(set).toMatchObject({ organisation: org, set: true, size, overrides: [{ key: "release_list_recipients", value: 7, reason: "Pilot" }] });
    await setCloudFeatureOrganisation(caller, org, { size: null, overrides: [] });
    expect(await getCloudFeatureOrganisation(caller, org)).toEqual({ organisation: org, set: true, size: null, overrides: [], catalogue: null, paidPlan: false });
    const page = await cloudFeatureAccessByOrganisation(caller, { limit: 100 });
    expect(page.items.find((i) => i.organisation === org)).toEqual({ organisation: org, size: null, overrides: [], catalogue: null, paidPlan: false, billingOwner: null });
    await expect(cloudFeatureAccessByOrganisation(caller, { after: "not-an-id", limit: 5 })).rejects.toBeInstanceOf(InvalidFeatureInput);
  });

  it("refuses a bad key, value, repeated key, markup and too many overrides, saving nothing", async () => {
    const w = await ws();
    const org = await orgOf(w.id);
    const o = (over: Record<string, unknown>) => ({ key: "release_lists", value: true, reason: "Pilot", endsAt: null, ...over }) as never;
    for (const bad of [[o({ key: "nope" })], [o({ value: 3 })], [o({}), o({})], [o({ reason: "<b>x</b>" })], [o({ reason: "" })], [o({ endsAt: "soon" })], Array.from({ length: 51 }, () => o({}))]) {
      await expect(setCloudFeatureOrganisation(caller, org, { size, overrides: bad })).rejects.toThrow();
    }
    await expect(setCloudFeatureOrganisation(caller, org, { size: "<i>", overrides: [] })).rejects.toThrow();
    expect((await getCloudFeatureOrganisation(caller, org)).set).toBe(false);
  });

  it("never trusts an Organisation id the Installation does not hold", async () => {
    for (const id of [randomUUID(), "not-a-uuid", "' or 1=1 --", ""]) {
      await expect(setCloudFeatureOrganisation(caller, id, { size: null, overrides: [] })).rejects.toBeInstanceOf(CloudNotFound);
      await expect(getCloudFeatureOrganisation(caller, id)).rejects.toBeInstanceOf(CloudNotFound);
      expect(await cloudOrganisation(caller, id)).toMatchObject({ exists: false });
    }
    // Read back through the core: nothing was written for any refused call.
    expect((await cloudFeatureAccessByOrganisation(caller, { limit: 100 })).items.filter((i) => i.size === "<i>")).toEqual([]);
  });
});

describe("the Organisation as Ziffr Cloud sees it", () => {
  it("gives id, name, flag, count and Workspace ids, nothing from inside a Workspace", async () => {
    const a = await ws("Secret Alpha");
    const owner = await a.person("owner");
    await a.metric(owner, { name: "Secret Metric Name" });
    const org = await orgOf(a.id);
    const b = await sibling(org, "Secret Beta");
    const seen = await cloudOrganisation(caller, org);
    expect(seen).toMatchObject({ id: org, exists: true, implicit: false, workspaces: 2 });
    expect(seen.workspace_ids?.sort()).toEqual([a.id, b.id].sort());
    expect(Object.keys(seen).sort()).toEqual(["exists", "id", "implicit", "name", "partner_code", "partner_code_noted_on", "workspace_ids", "workspaces"]);
    const text = JSON.stringify(seen) + JSON.stringify(await cloudOrganisations(caller, { limit: 100 }));
    for (const secret of ["Secret Beta", "Secret Metric Name", owner]) expect(text).not.toContain(secret);
  });

  it("lists by id, a page at a time, without Workspace ids, and leaves out Practice Workspaces", async () => {
    await ws();
    await ws();
    const first = await cloudOrganisations(caller, { limit: 1 });
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).not.toHaveProperty("workspace_ids");
    expect(first.next).toBe(first.items[0].id);
    const second = await cloudOrganisations(caller, { after: first.next!, limit: 1 });
    expect(second.items[0].id > first.items[0].id).toBe(true);
    const practice = await workspace("Practice", { practice: true });
    cleanups.push(practice.cleanup);
    expect((await cloudOrganisation(caller, await orgOf(practice.id))).workspace_ids ?? []).not.toContain(practice.id);
  });
});

describe("an Organisation Admin has no way in", () => {
  it("sees no Metric of the Workspace, and Feature Access reaches only the Workspace's own people", async () => {
    const w = await ws("Hosted customer");
    const owner = await w.person("owner");
    const metric = await w.metric(owner, { name: "Secret revenue" });
    const admin = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id: admin, name: "Org Admin", role: "", color: "#000" }).throwOnError();
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", admin); });
    const org = await orgOf(w.id);
    await db().from("organisation_admins").insert({ organisation_id: org, person_id: admin }).throwOnError();
    const actor = await organisationActor({ personId: admin }, org);
    // The Admin lists the Workspace by id and name, and reads nothing inside it: they are nobody there.
    expect(await listOrganisationWorkspaces(actor)).toEqual([{ id: w.id, name: "Hosted customer" }]);
    const metrics = await getMetrics(w.id);
    expect(metrics.some((m) => m.id === metric.id)).toBe(true);
    expect((await visibleMetricIds(w.id, admin, metrics)).size).toBe(0);
    // Feature Access is pushed by Ziffr Cloud only (a signed call, never a person), and applies to the Workspace.
    await setCloudFeatureOrganisation(caller, org, { size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
    expect(await featureAccess(w.actor(owner), "release_lists")).toMatchObject({ value: true });
  });
});

describe("the implicit Organisation, the demo and Practice Workspaces hold no plan", () => {
  const implicitId = async () => (await db().from("organisations").select("id").eq("implicit", true).single().throwOnError()).data!.id as string;

  it("refuses a push for the implicit Organisation with a conflict and writes nothing", async () => {
    const imp = await implicitId();
    await expect(setCloudFeatureOrganisation(caller, imp, { size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] })).rejects.toThrow(CloudConflict);
    await expect(setCloudFeatureOrganisation(caller, imp, { size: null, overrides: [] })).rejects.toThrow("This Organisation cannot hold a plan.");
    const { data } = await db().from("feature_access_organisations").select("organisation_id").eq("organisation_id", imp);
    expect(data).toEqual([]);
    await expect(getCloudFeatureOrganisation(caller, imp)).rejects.toBeInstanceOf(CloudNotFound);
    // The demo is in the implicit Organisation here; any other Organisation holding it is answered as not held.
    expect(await orgOf(DEMO_WORKSPACE_ID)).toBe(imp);
  });

  it("gives a Workspace of the implicit Organisation no Organisation Feature Access, even if a row exists", async () => {
    const imp = await implicitId();
    const b = await sibling(imp, "Ownerless");
    cleanups.push(async () => { await db().from("feature_access_organisation_overrides").delete().eq("organisation_id", imp); await db().from("feature_access_organisations").delete().eq("organisation_id", imp); });
    await db().from("feature_access_organisations").insert({ organisation_id: imp, size: null }).throwOnError();
    await db().from("feature_access_organisation_overrides").insert({ organisation_id: imp, key: "release_lists", value: true, reason: "Planted" }).throwOnError();
    expect(await organisationFeatureAccess(imp, "release_lists")).toBeNull();
    expect(await featureAccess(b.actor, "release_lists")).toMatchObject({ value: false, source: "default" });
  });

  it("does not give a Practice Workspace the plan of its Organisation", async () => {
    const p = await workspace("Practice", { practice: true });
    cleanups.push(p.cleanup);
    const owner = await p.person("owner", { id: p.practiceFor! });
    await setCloudFeatureOrganisation(caller, await orgOf(p.id), { size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
    expect(await featureAccess(p.actor(owner), "release_lists")).toMatchObject({ value: false, source: "default" });
  });

  it("puts the Organisation id and name in the handover token only when the Organisation is not the implicit one", async () => {
    const env = { ZIFFR_CLOUD_KEY: KEY, ZIFFR_CLOUD_URL: "https://cloud.example.test", ZIFFR_SITE_URL: "https://ziffr.example.test/app" };
    const tokenFor = async (workspaceId: string, person: string) => {
      const { data: auth } = await db().auth.admin.createUser({ email: `h-${person.slice(2, 10)}@acme.test`, email_confirm: true });
      cleanups.push(async () => { await db().auth.admin.deleteUser(auth.user!.id); });
      await db().from("profiles").update({ auth_user_id: auth.user!.id, email: `h-${person.slice(2, 10)}@acme.test` }).eq("id", person).throwOnError();
      const { token } = await handover({ personId: person, workspaceId, role: "owner" }, "billing", env);
      return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as { organisation?: { id: string; name?: string } };
    };
    const normal = await ws("Normal");
    const organisation = (await tokenFor(normal.id, await normal.person("owner"))).organisation;
    expect(organisation).toMatchObject({ id: await orgOf(normal.id) });
    // The display name travels too (the pricing page says "For <Organisation>"), as the stored name and nothing else.
    const { data: stored } = await db().from("organisations").select("name").eq("id", await orgOf(normal.id)).single();
    expect(organisation?.name).toBe(String(stored!.name).trim().slice(0, 80));
    const imp = await sibling(await implicitId(), "Implicit owner");
    const person = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id: person, name: "Owner", role: "", color: "#000" }).throwOnError();
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", person); });
    await db().from("memberships").insert({ workspace_id: imp.id, user_id: person, role: "owner" }).throwOnError();
    const token = await tokenFor(imp.id, person);
    expect(token.organisation).toBeUndefined();
  });
});

describe("a change of Plan in the Organisation Log", () => {
  const logged = async (org: string) => (await db().from("organisation_log").select("actor_id, details").eq("organisation_id", org).eq("kind", "Plan changed").order("id").throwOnError()).data!;
  it("writes one line when the Plan changes and none for the same push again", async () => {
    const org = await orgOf((await ws()).id);
    await setCloudFeatureOrganisation(caller, org, { size, overrides: [] });
    await setCloudFeatureOrganisation(caller, org, { size, overrides: [] });
    expect(await logged(org)).toMatchObject([{ actor_id: null, details: { plan: size, paid: false } }]);
  });
  it("keeps the saved Plan and tells the server log when the line cannot be written", async () => {
    const org = await orgOf((await ws()).id);
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(writeOrganisationLog).mockRejectedValueOnce(new Error("The Organisation Log could not be written."));
    await expect(setCloudFeatureOrganisation(caller, org, { size, overrides: [] })).resolves.toMatchObject({ size });
    expect(said).toHaveBeenCalledWith(expect.stringContaining("was not written"), org);
    said.mockRestore();
  });
});
