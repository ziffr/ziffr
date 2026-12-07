// The limits of an Organisation that is not paying, against the real database (GLOSSARY: People Allowance, Workspace Allowance,
// Workspace Limit, Organisation). Hosted, with the Installation's numbers set: another person and another Workspace wait, a paid
// plan overrides, the numbers return when the plan ends and nobody is removed; the default Metric limit never lowers a grant; a
// paying Organisation's Workspace is never warned about as unused. Self-hosted, the numbers limit nothing.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { assertPeopleRoom, PEOPLE_ALLOWANCE_CODE, PeopleAllowanceReached } from "./people-allowance";
import { forgetStoredSettings } from "./settings-in-effect";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { assertWorkspaceRoom } from "./workspace-allowance";
import { syncDefaultLimit } from "./workspace-limits";

const NUMBERS = { ZIFFR_DEFAULT_PEOPLE_ALLOWANCE: "2", ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE: "1", ZIFFR_DEFAULT_METRICS_LIMIT: "10" };
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const name of ["ZIFFR_CLOUD_KEY", ...Object.keys(NUMBERS)]) delete process.env[name];
  forgetStoredSettings();
  await syncDefaultLimit(true);
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(hosted = true) {
  if (hosted) cleanups.push(await hostedInstallation());
  const w = await workspace("Free");
  await w.person("owner");
  const org = await organisationIdOf(w.id);
  const profiles: string[] = [];
  cleanups.push(async () => {
    await db().from("memberships").delete().in("user_id", profiles.length ? profiles : ["none"]);
    await db().from("profiles").delete().in("id", profiles.length ? profiles : ["none"]);
    await w.cleanup();
    await db().from("feature_access_organisations").delete().eq("organisation_id", org);
  });
  Object.assign(process.env, NUMBERS, { ZIFFR_CLOUD_KEY: "k".repeat(40) });
  forgetStoredSettings();
  await syncDefaultLimit(true);
  const join = async () => {
    const id = `t-${randomUUID()}`;
    profiles.push(id);
    await db().from("profiles").insert({ id, name: "P", role: "", color: "#000" }).throwOnError();
    return (await db().from("memberships").insert({ workspace_id: w.id, user_id: id, role: "member" })).error;
  };
  const push = (size: string | null, paidPlan: boolean, overrides: Record<string, number> = {}) =>
    setCloudFeatureOrganisation({ cloud: true } as never, org, { size, paidPlan, overrides: Object.entries(overrides).map(([key, value]) => ({ key, value, reason: "Test", endsAt: null })) });
  const limit = async () => ((await db().rpc("workspace_limit_of", { p_workspace: w.id })).data as { metrics: number | null }[])[0]?.metrics ?? null;
  return { w, org, join, push, limit };
}

describe("an Organisation that is not paying", () => {
  it("is held to the numbers, a plan overrides them, and they return when it ends", async () => {
    const s = await setup();
    await assertPeopleRoom(s.org);
    expect(await s.join()).toBeNull();
    await expect(assertPeopleRoom(s.org)).rejects.toBeInstanceOf(PeopleAllowanceReached);
    expect((await s.join())?.code).toBe(PEOPLE_ALLOWANCE_CODE);
    await expect(assertWorkspaceRoom(s.org)).rejects.toThrow();
    expect(await s.limit()).toBe(10);

    await s.push(null, true, { people: 5, workspaces: 3, workspace_metrics: 100 });
    expect(await s.join()).toBeNull();
    await assertWorkspaceRoom(s.org);
    expect(await s.limit()).toBe(100);

    // A paid plan that names no number has no limit.
    await s.push(null, true);
    expect(await s.join()).toBeNull();
    expect(await s.join()).toBeNull();
    expect(await s.limit()).toBeNull();

    await s.push(null, false);
    expect(await s.limit()).toBe(10);
    await expect(assertPeopleRoom(s.org)).rejects.toBeInstanceOf(PeopleAllowanceReached);
    await expect(assertWorkspaceRoom(s.org)).rejects.toThrow();
    expect((await db().rpc("organisation_people_count", { p_org: s.org })).data).toBe(5); // nobody was removed
  });

  it("has no limit on a self-hosted Installation", async () => {
    const s = await setup(false);
    for (let i = 0; i < 3; i++) expect(await s.join()).toBeNull();
    await assertPeopleRoom(s.org);
    await assertWorkspaceRoom(s.org);
  });
});

describe("a paying Organisation's Workspace", () => {
  it("is never warned about as unused", async () => {
    const s = await setup();
    await db().from("workspaces").update({ last_used_at: new Date(Date.now() - 200 * 86_400_000).toISOString() }).eq("id", s.w.id).throwOnError();
    const candidate = async () => ((await db().rpc("unused_workspace_candidates", { p_days: 90, p_limit: 10_000 })).data as { workspace_id: string }[]).some((c) => c.workspace_id === s.w.id);
    const claim = async () => (await db().rpc("claim_unused_warning", { p_workspace: s.w.id, p_days: 90 })).data;
    for (const [size, paid] of [[null, true], ["Team", false]] as const) {
      await s.push(size, paid);
      expect(await candidate()).toBe(false);
      expect(await claim()).toBe(false);
    }
    await s.push(null, false);
    expect(await candidate()).toBe(true);
    expect(await claim()).toBe(true);
  });
});
