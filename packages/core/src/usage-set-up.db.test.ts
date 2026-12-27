// One button for the usage Starter Kits (#2348): who may press it, what it makes and fills, and that the nightly fill
// stops when the person may no longer have it.
import { afterEach, describe, expect, it } from "vitest";
import { runAccountDeletion } from "./account-deletion";
import { endOperationsExemptions } from "./installation-admins";
import { createFeedKey, deleteFeed } from "./feeds";
import { db } from "./db";
import { removeMember } from "./handover";
import { transferOwnership } from "./invitations";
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
    const ids = (await db().from("metrics").select("id").eq("workspace_id", w.id).eq("installation_figures", true)).data!.map((m) => m.id as number);
    expect(ids.length).toBeGreaterThan(0);
    return { w, ann, sara, ids };
  }
  const left = async (ws: string, ids: number[]) => {
    const count = async (table: string) => (await db().from(table).select("metric_id", { count: "exact", head: true }).in("metric_id", ids)).count;
    return {
      marked: (await db().from("metrics").select("id").eq("workspace_id", ws).eq("installation_figures", true)).data!.length,
      values: (await count("observations"))! + (await count("observation_history"))! + (await count("intake_log"))!,
      snapshots: (await db().from("dashboard_snapshots").select("id").eq("workspace_id", ws)).data!.length,
    };
  };
  const gone = { marked: 0, values: 0, snapshots: 0 };

  it("deletes them when the person is removed, and the removal works", async () => {
    const { w, ann, sara, ids } = await setUp();
    await removeMember(w.actor(ann), sara, ann);
    expect(await left(w.id, ids)).toEqual(gone);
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

  it("fills a Metric no more once it passed on, also after it is handed back, and nothing reaches the next owner", async () => {
    const { w, ann, sara } = await setUp();
    const { data: m } = await db().from("metrics").select("id").eq("workspace_id", w.id).eq("slug", "workspaces").single();
    await handOverMetric(w.actor(ann), m!.id, ann);
    const mapping = (await db().from("usage_set_ups").select("figures").eq("workspace_id", w.id).eq("kind", "operations").single()).data!.figures as Record<string, string>;
    expect(Object.keys(mapping)).not.toContain(String(m!.id));
    await handOverMetric(w.actor(ann), m!.id, sara);
    await usageFillJob();
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
    await handOverMetric(w.actor(ann), m!.id, ann);
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
  });

  it("neither fills nor hands over while the other writes, so no fill lands after the delete", async () => {
    const { w, ann, ids } = await setUp();
    const { data: m } = await db().from("metrics").select("id").eq("workspace_id", w.id).eq("slug", "workspaces").single();
    await db().from("observations").delete().eq("metric_id", m!.id).throwOnError();
    await db().from("operations_figures_claims").insert({ workspace_id: w.id }).throwOnError();
    await usageFillJob();
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
    await expect(handOverMetric(w.actor(ann), m!.id, ann)).rejects.toThrow(/being written/);
    expect((await left(w.id, ids)).marked).toBe(ids.length);

    await db().from("operations_figures_claims").delete().eq("workspace_id", w.id).throwOnError();
    await Promise.allSettled([usageFillJob(), handOverMetric(w.actor(ann), m!.id, ann)]);
    await handOverMetric(w.actor(ann), m!.id, ann).catch(() => undefined);
    expect(await valuesOf(w.id, "workspaces")).toEqual([]);
  });

  it("deletes them when the person's account is deleted, and the deletion works", async () => {
    const { w, sara, ids } = await setUp();
    await db().from("account_deletions").insert({ person_id: sara, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "later", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    expect(await runAccountDeletion(sara)).toBe("erased");
    expect(await left(w.id, ids)).toEqual(gone);
  });

  it("keeps them when another Installation Admin takes over", async () => {
    const { w, ann, sara, ids } = await setUp();
    await db().from("installation_admins").insert({ person_id: ann }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", ann); });
    await removeMember(w.actor(ann), sara, ann);
    expect((await left(w.id, ids)).values).toBeGreaterThan(0);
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

describe("Ziffr operations set up again, and the end of its exemption", () => {
  const counted = async (ws: string) => Number((await db().rpc("workspace_metric_count", { p_workspace: ws }).throwOnError()).data);
  const marked = async (ws: string) => (await db().from("workspaces").select("operations_workspace").eq("id", ws).single()).data!.operations_workspace;
  const metricsOf = async (ws: string) => (await db().from("metrics").select("id, from_catalog_id, installation_figures").eq("workspace_id", ws).order("id")).data!;
  const boards = async (ws: string) => (await db().from("dashboards").select("id").eq("workspace_id", ws)).data!.length;
  const feedOf = async (ws: string) => String((await db().from("usage_set_ups").select("feed_person_id").eq("workspace_id", ws).single()).data!.feed_person_id);
  const drop = (ws: string) => cleanups.push(async () => {
    await db().from("observations").delete().eq("workspace_id", ws);
    await db().from("intake_log").delete().eq("workspace_id", ws);
    await db().from("workspaces").delete().eq("id", ws);
  });
  async function made() {
    const t = await team(true);
    const set = await setUpOperations(t.actor);
    drop(set.workspaceId);
    const actor = { personId: t.sara, workspaceId: set.workspaceId, role: "owner" as const };
    return { ...t, ws: set.workspaceId, dashboardId: set.dashboardId, owner: actor };
  }

  it("takes up the Metrics and the dashboard again after the Feed was deleted, and makes only what is missing", async () => {
    const { actor, owner, ws, dashboardId } = await made();
    const first = await metricsOf(ws);
    await deleteFeed(owner, await feedOf(ws));
    expect(await setUpOperations(actor)).toEqual({ workspaceId: ws, dashboardId });
    expect(await metricsOf(ws)).toEqual(first);
    expect(await boards(ws)).toBe(1);

    // As after a run that stopped part way: no record, no Feed, one Metric not made yet.
    await deleteFeed(owner, await feedOf(ws));
    await db().from("usage_set_ups").delete().eq("workspace_id", ws);
    await db().from("dashboards").delete().eq("workspace_id", ws);
    await db().from("metrics").delete().eq("id", first.at(-1)!.id);
    await setUpOperations(actor);
    const again = await metricsOf(ws);
    expect(again.map((m) => m.from_catalog_id)).toEqual(first.map((m) => m.from_catalog_id));
    expect(again.slice(0, -1)).toEqual(first.slice(0, -1));
    expect(await counted(ws)).toBe(0);
  });

  it("refuses a second press while one runs", async () => {
    const { actor } = await team(true);
    await db().from("operations_set_up_claim").insert({}).throwOnError();
    cleanups.push(async () => { await db().from("operations_set_up_claim").delete().eq("one", true); });
    await expect(setUpOperations(actor)).rejects.toThrow(/being set up/);
  });

  it("does not mark a Workspace with a dashboard or an open invitation", async () => {
    const { w, actor } = await team(true);
    await db().from("workspaces").update({ name: "Your Ziffr" }).eq("id", w.id).throwOnError();
    await db().from("dashboards").insert({ workspace_id: w.id, name: "Mine", owner_id: actor.personId }).throwOnError();
    const set = await setUpOperations(actor);
    drop(set.workspaceId);
    expect(set.workspaceId).not.toBe(w.id);
    expect(await marked(w.id)).toBe(false);
  });

  it("makes no Workspace where this Ziffr is a demo only or holds Showcases only", async () => {
    const { actor } = await team(true);
    for (const name of ["ZIFFR_DEMO_ONLY", "ZIFFR_SHOWCASE_ONLY"]) {
      const before = process.env[name];
      process.env[name] = "1";
      try {
        await expect(createOperationsWorkspace(actor, "Your Ziffr")).rejects.toThrow(/demo|Showcases/);
      } finally {
        if (before === undefined) delete process.env[name]; else process.env[name] = before;
      }
    }
  });

  it("ends when no Owner is an Installation Admin, and counts the Metrics in the pool at once", async () => {
    const org = String((await db().from("organisations").insert({ name: "Ops pool" }).select("id").single().throwOnError()).data!.id);
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", org); });
    // Made by hand: without accounts of its own, this Installation puts new Workspaces in the one Organisation, which has no pool.
    const w = await workspace("Your Ziffr", { organisation: org }); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await db().from("installation_admins").insert({ person_id: sara }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", sara); });
    const ws = w.id;
    await db().from("workspaces").update({ operations_workspace: true }).eq("id", ws).throwOnError();
    await w.metric(sara);
    await db().from("metrics").update({ installation_figures: true }).eq("workspace_id", ws).throwOnError();
    cleanups.push(async () => { await db().from("organisation_pools").delete().eq("organisation_id", org); });
    await db().rpc("organisation_pool_set", { p_organisation: org, p_metrics: 1 }).throwOnError();
    const used = async () => (await db().from("organisation_pools").select("used").eq("organisation_id", org).single()).data!.used;
    const total = (await metricsOf(ws)).length;
    expect(await used()).toBe(0);

    await endOperationsExemptions();
    expect(await marked(ws)).toBe(true);
    await db().from("installation_admins").delete().eq("person_id", sara);
    await usageFillJob();
    expect(await marked(ws)).toBe(false);
    expect(await used()).toBe(total);
    expect(await counted(ws)).toBe(total);
  });

  it("stays for an admin the server's settings name, and ends when they are no longer named", async () => {
    const { sara, ws } = await made();
    const email = `ops-${Date.now()}@example.test`;
    const { data } = await db().auth.admin.createUser({ email, email_confirm: true });
    cleanups.push(() => db().auth.admin.deleteUser(data.user!.id));
    await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", sara).throwOnError();
    await db().from("installation_admins").delete().eq("person_id", sara);
    process.env.ZIFFR_INSTALLATION_ADMINS = email;
    await endOperationsExemptions();
    expect(await marked(ws)).toBe(true);
    delete process.env.ZIFFR_INSTALLATION_ADMINS;
    await endOperationsExemptions();
    expect(await marked(ws)).toBe(false);
  });

  it("ends at once when the Workspace is handed to someone who is no Installation Admin", async () => {
    const { w, owner, ws } = await made();
    const bob = await w.person("member");
    await db().from("memberships").insert({ workspace_id: ws, user_id: bob, role: "member" }).throwOnError();
    await transferOwnership(owner, bob, async () => ({ messageId: "none" }));
    expect(await marked(ws)).toBe(false);
  });

  it("clears the mark of a Metric that passes to someone who is no Installation Admin", async () => {
    const { w, owner, ws } = await made();
    const bob = await w.person("member");
    await db().from("memberships").insert({ workspace_id: ws, user_id: bob, role: "member" }).throwOnError();
    const [first] = await metricsOf(ws);
    await handOverMetric(owner, first.id, bob);
    expect((await metricsOf(ws))[0].installation_figures).toBe(false);
    expect(await counted(ws)).toBe(1);
    expect(await marked(ws)).toBe(true);
  });
});
