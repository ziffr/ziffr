// One button for the usage Starter Kits (#2348): who may press it, what it makes and fills, and that the nightly fill
// stops when the person may no longer have it.
import { afterEach, describe, expect, it } from "vitest";
import { runAccountDeletion } from "./account-deletion";
import { db } from "./db";
import { createFeedKey } from "./feeds";
import { removeMember } from "./handover";
import { handOverMetric } from "./metric-owner";
import { takeSnapshot } from "./snapshots";
import { listIncludedPacks, installIncludedPack } from "./included-packs";
import { createOperationsWorkspace } from "./page-data";
import { createMetric } from "./metrics";
import { setUpOperations, setUpUsage, usageFillJob, usageSetUpCards } from "./usage-set-up";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); delete process.env.ZIFFR_INSTALLATION_ADMINS; });

const OPS = "ziffr/ziffr-operations";
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

async function team(admin: boolean) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  if (admin) {
    const { error } = await db().from("installation_admins").insert({ person_id: sara });
    if (error) throw error;
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", sara); });
  }
  return { w, sara, actor: w.actor(sara) };
}
const valuesOf = async (ws: string, slug: string) => {
  const { data: m } = await db().from("metrics").select("id").eq("workspace_id", ws).eq("slug", slug).single();
  return ((await db().from("observations").select("period_start").eq("metric_id", m!.id)).data ?? []).map((o) => String(o.period_start));
};

describe("Ziffr operations with one button", () => {
  it("is for an Installation Admin only, and its Starter Kit is not offered to anyone else", async () => {
    const { actor } = await team(false);
    expect((await usageSetUpCards(actor)).map((c) => c.kind)).toEqual(["workspace"]);
    await expect(setUpUsage(actor, "operations")).rejects.toThrow(/Installation Admins/);
    expect((await listIncludedPacks(actor)).map((p) => p.id)).not.toContain(OPS);
    await expect(installIncludedPack(actor, OPS)).rejects.toThrow(/Installation Admins/);
  });

  it("makes the Metrics and the dashboard, fills the stored days, once, and stops when the rights go", async () => {
    const { w, sara, actor } = await team(true);
    const stored = day(2);
    await db().from("installation_usage_daily").upsert({ day: stored, figures: { workspaces: 5, people: 7, signups: 0 } });
    cleanups.push(async () => { await db().from("installation_usage_daily").delete().eq("day", stored); });

    const made = await setUpUsage(actor, "operations");
    expect(made.dashboardId).toEqual(expect.any(Number));
    expect(await valuesOf(w.id, "workspaces")).toContain(stored);
    expect(await setUpUsage(actor, "operations")).toEqual(made);
    expect((await db().from("feeds").select("person_id").eq("workspace_id", w.id)).data).toHaveLength(1);
    expect((await db().from("access_keys").select("id").eq("workspace_id", w.id)).data).toHaveLength(0);

    await usageFillJob();
    expect((await valuesOf(w.id, "workspaces")).filter((d) => d === stored)).toHaveLength(1);

    const next = day(1);
    await db().from("installation_usage_daily").upsert({ day: next, figures: { workspaces: 6 } });
    cleanups.push(async () => { await db().from("installation_usage_daily").delete().eq("day", next); });
    await db().from("installation_admins").delete().eq("person_id", sara);
    await usageFillJob();
    expect(await valuesOf(w.id, "workspaces")).not.toContain(next);
  });
});

describe("Your Ziffr, the Operations Workspace", () => {
  const counted = async (ws: string) => Number((await db().rpc("workspace_metric_count", { p_workspace: ws }).throwOnError()).data);
  const owned = async (person: string) => (await db().from("memberships").select("workspace_id").eq("user_id", person)).data!.map((m) => String(m.workspace_id));
  const marked = async (ws: string) => (await db().from("workspaces").select("operations_workspace").eq("id", ws).single()).data!.operations_workspace;
  const drop = (ws: string) => cleanups.push(async () => {
    await db().from("observations").delete().eq("workspace_id", ws);
    await db().from("intake_log").delete().eq("workspace_id", ws);
    await db().from("workspaces").delete().eq("id", ws);
  });

  it("is made for the admin whatever is open, takes the set-up once, and counts only what a person adds", async () => {
    const { w, sara, actor } = await team(true);
    const made = await setUpOperations(actor);
    drop(made.workspaceId);
    expect(made.workspaceId).not.toBe(w.id);
    expect(made.dashboardId).toEqual(expect.any(Number));
    expect(await marked(made.workspaceId)).toBe(true);
    expect((await db().from("feeds").select("person_id").eq("workspace_id", w.id)).data).toHaveLength(0);

    expect((await db().from("metrics").select("id").eq("workspace_id", made.workspaceId)).data!.length).toBeGreaterThan(0);
    expect(await counted(made.workspaceId)).toBe(0);
    await createMetric({ personId: sara, workspaceId: made.workspaceId, role: "owner" }, { name: "Coffee", period: "month" } as Parameters<typeof createMetric>[1]);
    expect(await counted(made.workspaceId)).toBe(1);

    // Pressed again, from the other Workspace: the same one, nothing new.
    expect(await setUpOperations(actor)).toEqual(made);
    expect(await owned(sara)).toHaveLength(2);
    const card = (await usageSetUpCards(actor)).find((c) => c.kind === "operations")!;
    expect(card).toMatchObject({ workspaceName: "Your Ziffr", elsewhere: true });
  });

  it("is not made twice for a second admin, and is made for nobody else", async () => {
    const { actor } = await team(true);
    const made = await setUpOperations(actor);
    drop(made.workspaceId);
    const other = await team(true);
    await expect(setUpOperations(other.actor)).rejects.toThrow(/another Installation Admin/);
    expect(await owned(other.sara)).toEqual([other.w.id]);
    expect((await usageSetUpCards(other.actor)).find((c) => c.kind === "operations")).toMatchObject({ workspaceName: null, elsewhere: true });

    const plain = await team(false);
    await expect(setUpOperations(plain.actor)).rejects.toThrow(/Installation Admin/);
    await expect(createOperationsWorkspace(plain.actor, "Your Ziffr")).rejects.toThrow(/Installation Admin/);
    expect(await owned(plain.sara)).toEqual([plain.w.id]);
  });

  it("takes no room in the Organisation's Workspace Allowance", async () => {
    const org = String((await db().from("organisations").insert({ name: "Ops test" }).select("id").single().throwOnError()).data!.id);
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", org); });
    const w = await workspace("Northwind", { organisation: org }); cleanups.push(w.cleanup);
    const other = await workspace("Your Ziffr", { organisation: org }); cleanups.push(other.cleanup);
    const count = async () => Number((await db().rpc("organisation_workspace_count", { p_org: org }).throwOnError()).data);
    expect(await count()).toBe(2);
    await db().from("workspaces").update({ operations_workspace: true }).eq("id", other.id).throwOnError();
    expect(await count()).toBe(1);
  });

  it("is not a Workspace that someone merely named Your Ziffr", async () => {
    const { w, actor } = await team(true);
    await db().from("workspaces").update({ name: "Your Ziffr" }).eq("id", w.id).throwOnError();
    await w.metric(await w.person("member"));
    const made = await setUpOperations(actor);
    drop(made.workspaceId);
    expect(made.workspaceId).not.toBe(w.id);
    expect(await marked(w.id)).toBe(false);
  });
});

describe("Workspace usage with one button", () => {
  it("is for Owners and Admins, and fills what the person sees", async () => {
    const { w, actor } = await team(false);
    const tom = await w.person("member");
    expect(await usageSetUpCards(w.actor(tom, "member"))).toEqual([]);
    await expect(setUpUsage(w.actor(tom, "member"), "workspace")).rejects.toThrow(/Owners and Admins/);

    await setUpUsage(actor, "workspace");
    expect(await valuesOf(w.id, "workspace-metrics")).toEqual([day(1)]);
    const [card] = await usageSetUpCards(actor);
    expect(card.done).toMatchObject({ dashboardId: expect.any(Number) });
  });
});

describe("The Installation's figures stay with Installation Admins", () => {
  // Ann owns the Workspace and is no Installation Admin; Sara is one, an Admin here, and pressed the button.
  async function setUp() {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ann = await w.person("owner");
    const sara = await w.person("admin");
    const { error } = await db().from("installation_admins").insert({ person_id: sara });
    if (error) throw error;
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", sara); });
    const stored = day(2);
    await db().from("installation_usage_daily").upsert({ day: stored, figures: { workspaces: 5, people: 7 } });
    cleanups.push(async () => { await db().from("installation_usage_daily").delete().eq("day", stored); });
    const { dashboardId } = await setUpUsage(w.actor(sara, "admin"), "operations");
    await takeSnapshot(w.actor(sara, "admin"), dashboardId!, { kind: "month", start: `${day(40).slice(0, 7)}-01` });
    expect(await valuesOf(w.id, "workspaces")).toContain(stored);
    return { w, ann, sara };
  }
  const left = async (ws: string) => {
    const { data: m } = await db().from("metrics").select("id").eq("workspace_id", ws).eq("installation_figures", true);
    const ids = (m ?? []).map((x) => x.id as number);
    const count = async (table: string) => (await db().from(table).select("metric_id", { count: "exact", head: true }).in("metric_id", ids)).count;
    return {
      metrics: ids.length,
      values: (await count("observations"))! + (await count("observation_history"))! + (await count("intake_log"))!,
      snapshots: (await db().from("dashboard_snapshots").select("id").eq("workspace_id", ws)).data!.length,
    };
  };
  const gone = { metrics: expect.any(Number), values: 0, snapshots: 0 };

  it("deletes them when the person is removed, and the removal works", async () => {
    const { w, ann, sara } = await setUp();
    await removeMember(w.actor(ann), sara, ann);
    expect(await left(w.id)).toEqual(gone);
    expect((await left(w.id)).metrics).toBeGreaterThan(0);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", w.id)).data).toHaveLength(1);
  });

  it("deletes a Metric's when it is handed over, and takes no more", async () => {
    const { w, ann } = await setUp();
    const { data: m } = await db().from("metrics").select("id").eq("workspace_id", w.id).eq("slug", "workspaces").single();
    await handOverMetric(w.actor(ann), m!.id, ann);
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
    expect((await valuesOf(w.id, "people")).length).toBeGreaterThan(0);
    await usageFillJob();
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
  });

  it("deletes them when the person's account is deleted, and the deletion works", async () => {
    const { w, sara } = await setUp();
    await db().from("account_deletions").insert({ person_id: sara, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "later", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    expect(await runAccountDeletion(sara)).toBe("erased");
    expect(await left(w.id)).toEqual(gone);
  });

  it("keeps them when another Installation Admin takes over", async () => {
    const { w, ann, sara } = await setUp();
    await db().from("installation_admins").insert({ person_id: ann }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", ann); });
    await removeMember(w.actor(ann), sara, ann);
    expect((await left(w.id)).values).toBeGreaterThan(0);
  });

  it("makes no Feed Key for a Feed Ziffr fills, also after the set-up's record is gone", async () => {
    const { w, ann } = await setUp();
    await setUpUsage(w.actor(ann), "workspace");
    const { data: feeds } = await db().from("feeds").select("person_id").eq("workspace_id", w.id);
    expect(feeds).toHaveLength(2);
    await db().from("usage_set_ups").delete().eq("workspace_id", w.id);
    for (const f of feeds!) await expect(createFeedKey(w.actor(ann), f.person_id, { name: "x", expiresOn: day(-30) })).rejects.toThrow(/takes no key/);
    expect((await db().from("access_keys").select("id").eq("workspace_id", w.id)).data).toHaveLength(0);
  });
});
