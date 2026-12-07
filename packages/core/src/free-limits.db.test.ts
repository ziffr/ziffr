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
import { claimUpload, createPlace } from "./workspace-import";
import { closeEndedTrials, deleteExpiredTrials, endTrialNow, trialStatus } from "./trial-end";
import { assertMayStart, createTrialWorkspace, newWorkspaceOffer, trialEndsAt } from "./trials";

const NUMBERS = { ZIFFR_DEFAULT_PEOPLE_ALLOWANCE: "2", ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE: "1", ZIFFR_DEFAULT_METRICS_LIMIT: "10" };
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const name of ["ZIFFR_CLOUD_KEY", "ZIFFR_TRIAL_THEN", ...Object.keys(NUMBERS)]) delete process.env[name];
  forgetStoredSettings();
  await syncDefaultLimit(true);
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(hosted = true) {
  if (hosted) cleanups.push(await hostedInstallation());
  const w = await workspace("Free");
  const owner = await w.person("owner");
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
  return { w, org, owner, join, push, limit };
}

describe("an Organisation that is not paying", () => {
  it("cannot go round the Workspace Allowance by importing a Workspace", async () => {
    const s = await setup();
    await db().from("organisation_admins").upsert({ organisation_id: s.org, person_id: s.owner }).throwOnError();
    const count = async () => (await db().rpc("organisation_workspace_count", { p_org: s.org })).data;
    await expect(createPlace(s.owner, { workspace: { name: "Imported" } } as never)).rejects.toThrow(/may hold 1 Workspace and has 1/);
    expect(await count()).toBe(1);
    // Where imports are offered (no Ziffr Cloud key), it is refused before the file is sent.
    delete process.env.ZIFFR_CLOUD_KEY;
    forgetStoredSettings();
    await expect(claimUpload(s.owner)).rejects.toThrow(/may hold 1 Workspace and has 1/);
  });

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

const keepTrials = () => { process.env.ZIFFR_TRIAL_THEN = "keep"; forgetStoredSettings(); };
const row = async (id: string) => (await db().from("workspaces").select("trial_ends_at, trial_closed_at, trial_held_at").eq("id", id).maybeSingle()).data;
const endTrial = (id: string, days: number) => db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - days * 86_400_000).toISOString() }).eq("id", id).throwOnError();

describe("where trials are kept", () => {
  it("starts no more Workspaces than can be kept", async () => {
    const s = await setup();
    keepTrials();
    // The Owner administers the Organisation, which holds its one Workspace.
    await db().from("organisation_admins").upsert({ organisation_id: s.org, person_id: s.owner }).throwOnError();
    const refusal = /Without a paid plan you can have 1 Workspace/;
    await expect(createTrialWorkspace(s.owner, "More", { days: 30, max: 100_000 })).rejects.toThrow(refusal);
    await expect(assertMayStart(s.org)).rejects.toThrow(refusal);
    expect(await newWorkspaceOffer(s.owner)).toMatchObject({ refused: true, words: expect.stringMatching(refusal) });
    // A running trial takes the place too.
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.w.id).throwOnError();
    await expect(createTrialWorkspace(s.owner, "More", { days: 30, max: 100_000 })).rejects.toThrow(refusal);
    await s.push(null, true);
    await assertMayStart(s.org);
  });

  it("holds a trial there is no room for: cut off, never deleted, kept once there is room", async () => {
    const s = await setup();
    // A second Workspace, a trial from before the numbers applied.
    const { data: second } = await db().from("workspaces").insert({ name: "Second", organisation_id: s.org, trial_ends_at: new Date(Date.now() - 30 * 86_400_000).toISOString() }).select("id").single().throwOnError();
    const id = second!.id as string;
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
    await db().from("memberships").insert({ workspace_id: id, user_id: s.owner, role: "owner" }).throwOnError();
    await db().from("calendar_links").delete().eq("workspace_id", id);
    keepTrials();
    await closeEndedTrials();
    expect(await row(id)).toMatchObject({ trial_closed_at: null, trial_held_at: expect.any(String) });
    expect(await trialStatus(id, "owner")).toMatchObject({ ended: true, held: true, deletedAt: null });
    await expect(endTrialNow({ personId: s.owner, workspaceId: id, role: "owner" })).rejects.toThrow();
    await deleteExpiredTrials();
    expect(await row(id)).not.toBeNull();
    // Nor if the setting goes back.
    delete process.env.ZIFFR_TRIAL_THEN;
    forgetStoredSettings();
    await closeEndedTrials();
    await deleteExpiredTrials();
    expect(await row(id)).toMatchObject({ trial_closed_at: null });

    keepTrials();
    await s.push(null, false, { workspaces: 2 });
    await closeEndedTrials();
    expect(await trialEndsAt(id)).toBeNull();
    expect(await row(id)).toMatchObject({ trial_held_at: null });
  });

  it("still deletes a trial that was closed for deletion before", async () => {
    const s = await setup();
    await endTrial(s.w.id, 30);
    await db().from("workspaces").update({ trial_closed_at: new Date().toISOString(), trial_grace_days: 7 }).eq("id", s.w.id).throwOnError();
    keepTrials();
    expect((await trialStatus(s.w.id))?.deletedAt).not.toBeNull();
    await deleteExpiredTrials();
    expect(await row(s.w.id)).toBeNull();
  });

  it("keeps a cancelled Workspace on a self-hosted Installation", async () => {
    const s = await setup(false);
    delete process.env.ZIFFR_CLOUD_KEY;
    keepTrials();
    await db().from("workspaces").update({ closed_because: "cancelled", trial_ends_at: new Date(Date.now() - 30 * 86_400_000).toISOString() }).eq("id", s.w.id).throwOnError();
    await closeEndedTrials();
    await deleteExpiredTrials();
    expect(await row(s.w.id)).toMatchObject({ trial_closed_at: null, trial_held_at: null });
    // As before: it becomes ordinary the first time anything asks.
    expect(await trialEndsAt(s.w.id)).toBeNull();
  });
});
