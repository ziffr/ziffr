// One button for the usage Starter Kits (#2348): who may press it, what it makes and fills, and that the nightly fill
// stops when the person may no longer have it.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { listIncludedPacks, installIncludedPack } from "./included-packs";
import { setUpUsage, usageFillJob, usageSetUpCards } from "./usage-set-up";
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
