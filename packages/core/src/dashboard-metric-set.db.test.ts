// The Metric Set of a Dashboard (GLOSSARY: Metric Set; issue #2845) against the real database: who may see and edit it,
// hidden Metrics left out and kept, adding one Metric to every widget of many Metrics, the consent asked first.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { addToEveryWidget, metricSet, previewAddToEvery, saveMetricSet } from "./dashboard-metric-set";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { RevealNeedsConfirm } from "./reveal-consent";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setUp() {
  const w = await workspace("Sets"); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const a = (await w.metric(sara, { name: "North" })).id;
  const b = (await w.metric(sara, { name: "South" })).id;
  const c = (await w.metric(sara, { name: "West" })).id;
  const d = await createDashboard(w.actor(sara), "Regions");
  return { w, sara, ben, a, b, c, d, as: w.actor(sara), bens: w.actor(ben, "member") };
}
const lists = async (d: number) => ((await db().from("widgets").select("template, metric_ids").eq("dashboard_id", d).order("id")).data ?? []).map((r) => [r.template, r.metric_ids]);

describe("the Metric Set", () => {
  it("is for those who edit the Dashboard", async () => {
    const { w, ben, a, d, as, bens } = await setUp();
    await saveMetricSet(as, d, [a]);
    await expect(metricSet(bens, d)).rejects.toEqual(expect.any(Forbidden));
    await share(as, "dashboard", d, ben, "viewer");
    await expect(metricSet(bens, d)).rejects.toEqual(expect.any(Forbidden));
    await expect(saveMetricSet(bens, d, [a])).rejects.toEqual(expect.any(Forbidden));
    await expect(addToEveryWidget(bens, d, a)).rejects.toEqual(expect.any(Forbidden));
    await expect(saveMetricSet(as, d, [1.5])).rejects.toEqual(expect.any(Forbidden));
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    await expect(metricSet(other.actor(await other.person("owner")), d)).rejects.toEqual(expect.any(Forbidden));
    expect((await metricSet(as, d)).metrics.map((m) => m.name)).toEqual(["North"]);
    void w;
  });

  it("leaves out what an Editor cannot see, without naming it, and keeps it when they save", async () => {
    const { w, ben, a, b, d, as, bens } = await setUp();
    const own = (await w.metric(ben, { name: "Ben's own" })).id;
    await share(as, "dashboard", d, ben, "editor");
    await saveMetricSet(as, d, [a, b]);
    expect((await metricSet(bens, d))).toEqual({ metrics: [] });
    await expect(saveMetricSet(bens, d, [a])).rejects.toEqual(expect.any(Forbidden));
    await saveMetricSet(bens, d, [own]);
    expect((await metricSet(as, d)).metrics.map((m) => m.name)).toEqual(["North", "South"]);
    await saveMetricSet(as, d, []);
    expect((await metricSet(as, d)).metrics).toEqual([]);
  });

  it("counts what one person sees toward the limit, never the hidden entries", async () => {
    const { w, sara, ben, d, as, bens } = await setUp();
    await share(as, "dashboard", d, ben, "editor");
    const make = async (owner: string, n: number) => {
      const ids: number[] = [];
      for (let i = 0; i < n; i++) ids.push((await w.metric(owner, { name: `${owner.slice(0, 8)} ${i}` })).id);
      return ids;
    };
    const [saras, own] = [await make(sara, 50), await make(ben, 2)];
    await saveMetricSet(as, d, saras);
    await saveMetricSet(bens, d, own);
    expect((await metricSet(bens, d)).metrics).toHaveLength(2);
    expect((await metricSet(as, d)).metrics).toHaveLength(50);
    await expect(saveMetricSet(as, d, [...saras, own[0]])).rejects.toEqual(expect.any(Forbidden));
  });

  it("flags a Metric calculated from others in the set", async () => {
    const { w, sara, a, b, d, as } = await setUp();
    const slugs = ((await db().from("metrics").select("id, slug").in("id", [a, b])).data ?? []).map((m) => m.slug as string);
    const total = (await w.metric(sara, { name: "All", formula: `{${slugs[0]}} + {${slugs[1]}}` })).id;
    await saveMetricSet(as, d, [a, b, total]);
    expect((await metricSet(as, d)).metrics.map((m) => m.calculated)).toEqual([false, false, true]);
  });
});

describe("adding a Metric to every widget", () => {
  it("changes the widgets of many Metrics that miss it, and no others", async () => {
    const { a, b, c, d, as } = await setUp();
    await placeWidget(as, d, { type: "spec", template: "matrix", metricIds: [a, b] });
    await placeWidget(as, d, { type: "spec", template: "matrix", metricIds: [a, c] });
    await placeWidget(as, d, { type: "metric", id: a });
    expect(await previewAddToEvery(as, d, c)).toBe(1);
    expect(await addToEveryWidget(as, d, c, { confirmReveal: true })).toBe(1);
    const after = await lists(d);
    expect(after.slice(0, 2)).toEqual([["matrix", [a, b, c]], ["matrix", [a, c]]]);
    expect(after[2][1]).toEqual([a]);
    expect(await addToEveryWidget(as, d, c)).toBe(0);
  });

  it("asks first when someone would newly see the Metric", async () => {
    const { ben, a, b, c, d, as } = await setUp();
    await placeWidget(as, d, { type: "spec", template: "matrix", metricIds: [a, b] });
    await share(as, "dashboard", d, ben, "viewer");
    await expect(addToEveryWidget(as, d, c)).rejects.toEqual(expect.any(RevealNeedsConfirm));
    expect((await lists(d))[0][1]).toEqual([a, b]);
    expect(await addToEveryWidget(as, d, c, { confirmReveal: true, expectedCount: 1 })).toBe(1);
  });

  it("gives a ranking no Metric calculated from its Peers", async () => {
    const { w, sara, a, b, c, d, as } = await setUp();
    const slugs = ((await db().from("metrics").select("id, slug").in("id", [a, b])).data ?? []).map((m) => m.slug as string);
    const total = (await w.metric(sara, { name: "All", formula: `{${slugs[0]}} + {${slugs[1]}}` })).id;
    const plain = (await w.metric(sara, { name: "East" })).id;
    const { error } = await db().from("widgets").insert({ workspace_id: w.id, owner_id: sara, dashboard_id: d, template: "analysis", metric_ids: [a, b, c], settings: { analysis: { entry: "standing", slots: { peers: [a, b, c] }, settings: {} } }, x: 0, y: 0, w: 4, h: 4 });
    expect(error).toBeNull();
    expect(await previewAddToEvery(as, d, total)).toBe(0);
    expect(await addToEveryWidget(as, d, plain, { confirmReveal: true })).toBe(1);
    expect((await lists(d))[0][1]).toEqual([a, b, c, plain]);
  });
});
