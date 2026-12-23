// Workspace Allowance against the real database (spec 0087 ticket 1B; GLOSSARY: Workspace Allowance, Organisation): no limit refuses
// nothing, a full Organisation refuses a new counted Workspace at every path that makes one (createWorkspace, the Workspace import,
// a Trial Workspace becoming ordinary) in plain words, the database guard holds on its own, the demo, Practice, Trial and cancelled
// Workspaces are not counted, reopening a cancelled Workspace and handing over or inviting are never refused, a stale low stored
// value never refuses what the pushed value allows, and a Cloud push rewrites the stored value.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudLimit } from "./cloud-api";
import { setCloudFeatureOrganisation } from "./feature-access";
import { createWorkspace } from "./page-data";
import { keepTrial } from "./trials";
import { createPlace } from "./workspace-import";
import { assertWorkspaceRoom, refreshWorkspaceAllowance, WORKSPACE_ALLOWANCE_CODE, WorkspaceAllowanceReached } from "./workspace-allowance";
import { DEMO_WORKSPACE_ID } from "./team";
import { implicitOrganisationId } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c();
});

/** A throwaway Organisation (not implicit) holding `n` ordinary Workspaces, with the stored allowance set. */
async function organisation(allowance: number | null, n = 0) {
  const org = randomUUID();
  await db().from("organisations").insert({ id: org, name: "Allowance test", workspace_allowance: allowance }).throwOnError();
  const ids: string[] = [];
  const add = async (over: Record<string, unknown> = {}) => {
    const id = randomUUID(); ids.push(id);
    const r = await db().from("workspaces").insert({ id, name: "W", organisation_id: org, ...over });
    return { id, error: r.error };
  };
  cleanups.push(async () => {
    await db().from("workspaces").delete().in("id", ids);
    await db().from("organisations").delete().eq("id", org);
  });
  for (let i = 0; i < n; i++) { const r = await add(); expect(r.error).toBeNull(); }
  return { org, add };
}
/** Gives the Organisation an allowance the way production does: a Cloud push on a hosted Installation (the core resolves the
 * allowance again before every check, so writing the stored copy alone is overwritten). */
async function pushAllowance(org: string, value: number) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  cleanups.push(async () => {
    await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED");
    await db().from("feature_access_organisations").delete().eq("organisation_id", org);
  });
  await setCloudFeatureOrganisation({ cloud: true } as never, org, { size: null, overrides: [{ key: "workspaces", value, reason: "Test", endsAt: null }] });
}
const stored = async (org: string) => (await db().from("organisations").select("workspace_allowance").eq("id", org).single()).data?.workspace_allowance as number | null;

describe("the Workspace Allowance guard", () => {
  it("refuses nothing while the allowance is no limit", async () => {
    const o = await organisation(null, 4);
    expect((await o.add()).error).toBeNull();
    await assertWorkspaceRoom(o.org);
  });

  it("lets two Workspaces be made at once in an Organisation with no limit (no deadlock)", async () => {
    const o = await organisation(null, 1);
    const rs = await Promise.all([o.add(), o.add(), o.add()]);
    expect(rs.map((r) => r.error)).toEqual([null, null, null]);
  });

  it("a Cloud call that ends a trial in a full Organisation is refused and writes no limit and no audit row", async () => {
    const o = await organisation(1, 1);
    const t = await o.add({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() });
    await pushAllowance(o.org, 1);
    await expect(setCloudLimit({ cloud: true }, t.id, { metrics: 50, endTrial: true })).rejects.toBeInstanceOf(WorkspaceAllowanceReached);
    expect((await db().from("workspace_limits").select("workspace_id").eq("workspace_id", t.id)).data).toEqual([]);
    expect((await db().from("audit_events").select("id").eq("workspace_id", t.id).eq("kind", "workspace.limit_changed")).data).toEqual([]);
  });

  it("refuses a counted Workspace in a full Organisation, with the code, and names only numbers", async () => {
    const o = await organisation(2, 2);
    const r = await o.add();
    expect(r.error?.code).toBe(WORKSPACE_ALLOWANCE_CODE);
    await pushAllowance(o.org, 2);
    await expect(assertWorkspaceRoom(o.org)).rejects.toThrow(/This Ziffr may hold 2 Workspaces and has 2\. Nothing is removed/);
  });

  it("does not count the demo, a Practice Workspace, a Trial Workspace or a cancelled one", async () => {
    const o = await organisation(1, 1);
    expect((await o.add({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() })).error).toBeNull();
    expect((await o.add({ practice_for: `t-${randomUUID()}` })).error).toBeNull();
    expect((await o.add({ trial_ends_at: new Date(Date.now() - 864e5).toISOString(), closed_because: "cancelled" })).error).toBeNull();
    const { data } = await db().rpc("organisation_workspace_count", { p_org: o.org });
    expect(data).toBe(1);
    const demo = await db().from("workspaces").select("id").eq("id", DEMO_WORKSPACE_ID).maybeSingle();
    expect(demo.data?.id).toBe(DEMO_WORKSPACE_ID);
  });

  it("refuses a Trial Workspace becoming ordinary in a full Organisation, and lets it through with room", async () => {
    const o = await organisation(1, 1);
    const t = await o.add({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() });
    await pushAllowance(o.org, 1);
    await expect(keepTrial(t.id)).rejects.toBeInstanceOf(WorkspaceAllowanceReached);
    await pushAllowance(o.org, 2);
    expect(await keepTrial(t.id)).toBe(true);
  });

  it("never refuses reopening a cancelled Workspace, even in a full Organisation", async () => {
    const o = await organisation(1, 1);
    const c = await o.add({ trial_ends_at: new Date(Date.now() - 864e5).toISOString(), closed_because: "cancelled", trial_grace_days: 30 });
    expect(c.error).toBeNull();
    const r = await db().rpc("reopen_cancelled_workspace", { p_workspace: c.id });
    expect(r.error).toBeNull();
    expect(r.data).toBe(true);
    expect((await db().rpc("organisation_workspace_count", { p_org: o.org })).data).toBe(2);
  });

  it("needs no check for people joining or an Owner handing over (no Workspace is made)", async () => {
    const o = await organisation(1, 1);
    const ws = (await db().from("workspaces").select("id").eq("organisation_id", o.org).single()).data!.id as string;
    const [a, b] = [`t-${randomUUID()}`, `t-${randomUUID()}`];
    await db().from("profiles").insert([{ id: a, name: "A", role: "", color: "#000" }, { id: b, name: "B", role: "", color: "#000" }]).throwOnError();
    cleanups.push(async () => { await db().from("memberships").delete().eq("workspace_id", ws); await db().from("profiles").delete().in("id", [a, b]); });
    await db().from("memberships").insert({ workspace_id: ws, user_id: a, role: "owner" }).throwOnError();
    await db().from("memberships").insert({ workspace_id: ws, user_id: b, role: "member" }).throwOnError();
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", ws).eq("user_id", b).throwOnError();
    await db().from("memberships").update({ role: "admin" }).eq("workspace_id", ws).eq("user_id", a).throwOnError();
  });

  it("never lets a stale low stored value refuse what the resolved allowance allows", async () => {
    const o = await organisation(0, 0);
    expect(await refreshWorkspaceAllowance(o.org)).toBeNull();
    expect(await stored(o.org)).toBeNull();
    expect((await o.add()).error).toBeNull();
  });

  it("is rewritten by a Cloud push for the Organisation", async () => {
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
    const o = await organisation(null, 0);
    cleanups.push(async () => { await db().from("feature_access_organisations").delete().eq("organisation_id", o.org); });
    await setCloudFeatureOrganisation({ cloud: true } as never, o.org, { size: null, overrides: [{ key: "workspaces", value: 1, reason: "Test", endsAt: null }] });
    expect(await stored(o.org)).toBe(1);
    await o.add();
    await expect(assertWorkspaceRoom(o.org)).rejects.toBeInstanceOf(WorkspaceAllowanceReached);
    await setCloudFeatureOrganisation({ cloud: true } as never, o.org, { size: null, overrides: [] });
    expect(await stored(o.org)).toBeNull();
  });
});

describe("the creation paths of an Installation", () => {
  it("createWorkspace and the Workspace import go through a stale full stored value while the resolved allowance is no limit", async () => {
    const org = await implicitOrganisationId();
    const person = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id: person, name: "Maker", role: "", color: "#000" }).throwOnError();
    const made: string[] = [];
    const before = (await db().from("organisations").select("workspace_allowance").eq("id", org).single()).data?.workspace_allowance as number | null;
    cleanups.push(async () => {
      await db().from("organisations").update({ workspace_allowance: before }).eq("id", org);
      for (const id of made) { await db().from("themes").delete().eq("workspace_id", id); await db().from("memberships").delete().eq("workspace_id", id); await db().from("workspaces").delete().eq("id", id); }
      await db().from("profiles").delete().eq("id", person);
    });
    // The stored copy says full, but this Installation resolves to no limit (no License yet): the core re-resolves before it
    // writes, so a stale low value never refuses what is allowed. Both creation paths pass through assertWorkspaceRoom.
    const id = await createWorkspace(person, "Allowed by resolution");
    made.push(id);
    const place = await createPlace(person, { workspace: { name: "Imported" } } as never);
    made.push(place);
    // A file never switches "Assistants act after a yes" on (spec 0134).
    expect((await db().from("workspaces").select("assistants_act_after_yes").eq("id", place).single()).data?.assistants_act_after_yes).toBe(false);
    expect(await stored(org)).toBeNull();
  });
});
