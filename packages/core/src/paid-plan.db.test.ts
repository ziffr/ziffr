// A paid plan ends the Workspace trials of the Organisation (#2133; GLOSSARY: Organisation, Trial Workspace), against the database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { createWorkspace } from "./page-data";
import { newWorkspaceOffer } from "./trials";

const KEY = "k".repeat(40);
const HOSTED = ["ZIFFR_HOSTED", "ZIFFR_TRIAL_DAYS"];
const orgs: string[] = [];
const spaces: string[] = [];
const people: string[] = [];
const before = { key: process.env.ZIFFR_CLOUD_KEY };

beforeAll(async () => {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  const { error } = await db().from("installation_settings").upsert([{ name: HOSTED[0], value: "true" }, { name: HOSTED[1], value: "7" }]);
  if (error) throw new Error(error.message);
});
afterAll(async () => {
  if (before.key === undefined) delete process.env.ZIFFR_CLOUD_KEY;
  else process.env.ZIFFR_CLOUD_KEY = before.key;
  if (spaces.length) await db().from("workspaces").delete().in("id", spaces).throwOnError();
  if (orgs.length) {
    await db().from("feature_access_organisations").delete().in("organisation_id", orgs).throwOnError();
    await db().from("organisations").delete().in("id", orgs).throwOnError();
  }
  if (people.length) await db().from("profiles").delete().in("id", people).throwOnError();
  // Last: ZIFFR_HOSTED cannot go while this test's own Organisations exist.
  await db().from("installation_settings").delete().in("name", HOSTED).throwOnError();
});

const cloud = { cloud: true } as never;
const push = (org: string, paidPlan?: boolean) =>
  setCloudFeatureOrganisation(cloud, org, { size: null, overrides: [{ key: "workspaces", value: 1, reason: "Test", endsAt: null }], paidPlan });

async function organisation(): Promise<string> {
  const { data, error } = await db().from("organisations").insert({ name: "Paid test" }).select("id").single();
  if (error) throw new Error(error.message);
  orgs.push(data.id as string);
  return data.id as string;
}

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

async function space(org: string, over: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db().from("workspaces").insert({ name: "Paid test", organisation_id: org, trial_ends_at: days(3), ...over }).select("id").single();
  if (error) throw new Error(error.message);
  spaces.push(data.id as string);
  return data.id as string;
}

async function person(): Promise<string> {
  const id = `paid-${crypto.randomUUID()}`;
  const { error } = await db().from("profiles").insert({ id, role: "member", color: "#336699", name: "Paid Test", email: `${id}@ziffr.test` });
  if (error) throw new Error(error.message);
  people.push(id);
  return id;
}

async function read(id: string) {
  const { data, error } = await db().from("workspaces").select("trial_ends_at, trial_closed_at, trial_kept_at").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

describe("a paid plan ends the Organisation's trials", () => {
  it("keeps every trial, running or ended, above the allowance, and leaves the ones being deleted or cancelled", async () => {
    const org = await organisation();
    const running = await space(org);
    const ended = await space(org, { trial_ends_at: days(-2), trial_closed_at: days(-2), trial_grace_days: 7 });
    const cancelled = await space(org, { closed_because: "cancelled", trial_closed_at: days(-1) });
    const deleting = await space(org, { deleting_at: days(0) });
    const asked = await space(org);
    const owner = await person();
    const request = await db().from("workspace_deletions").insert({ workspace_id: asked, requested_by: owner, by_installation_admin: false });
    if (request.error) throw new Error(request.error.message);

    expect((await push(org)).paidPlan).toBe(false);
    expect((await read(running)).trial_ends_at).not.toBeNull();

    expect((await push(org, true)).paidPlan).toBe(true);
    for (const id of [running, ended]) expect(await read(id)).toMatchObject({ trial_ends_at: null, trial_closed_at: null, trial_kept_at: expect.any(String) });
    for (const id of [cancelled, deleting, asked]) expect((await read(id)).trial_ends_at).not.toBeNull();

    // Safe to repeat, and left out keeps what is stored.
    const kept = (await read(running)).trial_kept_at;
    expect((await push(org)).paidPlan).toBe(true);
    expect((await read(running)).trial_kept_at).toBe(kept);

    // No new Workspace over the allowance, which is 1 while two are held.
    const full = await db().from("workspaces").insert({ name: "Over", organisation_id: org });
    expect(full.error?.code).toBe("ZF449");

    // No longer paid: what exists stays ordinary.
    expect((await push(org, false)).paidPlan).toBe(false);
    expect((await read(running)).trial_ends_at).toBeNull();
  });

  it("makes a new Workspace without a trial while paid, and a trial otherwise", async () => {
    const paidOrg = await organisation();
    const owner = await person();
    const first = await space(paidOrg);
    const joined = await db().from("memberships").insert({ workspace_id: first, user_id: owner, role: "owner" });
    if (joined.error) throw new Error(joined.error.message);
    const admin = await db().from("organisation_admins").upsert({ organisation_id: paidOrg, person_id: owner });
    if (admin.error) throw new Error(admin.error.message);
    await setCloudFeatureOrganisation(cloud, paidOrg, { size: null, overrides: [], paidPlan: true });

    expect(await newWorkspaceOffer(owner)).toEqual({ refused: false, words: null });
    const second = await createWorkspace(owner, "Second");
    spaces.push(second);
    expect((await read(second)).trial_ends_at).toBeNull();

    const other = await createWorkspace(await person(), "Newcomer");
    spaces.push(other);
    expect((await read(other)).trial_ends_at).not.toBeNull();
    const { data } = await db().from("workspaces").select("organisation_id").eq("id", other).single();
    orgs.push(data!.organisation_id as string);
  });
});
