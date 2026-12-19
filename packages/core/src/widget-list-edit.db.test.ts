// "Metrics…" on one Widget (GLOSSARY: Widget, Metric Set) against the real database: who may, what is listed, what a
// person cannot see stays, the limits of a question and the consent asked before more people see a Metric.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { saveMetricSet } from "./dashboard-metric-set";
import { createDashboard, placeWidget } from "./dashboards";
import { createMetric } from "./metrics";
import { db } from "./db";
import { RevealNeedsConfirm } from "./reveal-consent";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { setWidgetMetrics, widgetMetricChoice } from "./widget-list-edit";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setUp() {
  const w = await workspace("Lists"); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const a = (await w.metric(sara, { name: "North" })).id;
  const b = (await w.metric(sara, { name: "South" })).id;
  const c = (await w.metric(sara, { name: "West" })).id;
  const d = await createDashboard(w.actor(sara), "Regions");
  const as = w.actor(sara);
  const widget = await placeWidget(as, d, { type: "metric", id: a });
  await db().from("widgets").update({ template: "scoreboard", metric_ids: [a, b], settings: {} }).eq("id", widget);
  return { w, sara, ben, a, b, c, d, widget, as, bens: w.actor(ben, "member") };
}
/** A Metric this person cannot see on the widget: one of another Workspace, as an Offered Metric is. */
async function unseen() {
  const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
  return (await other.metric(await other.person("owner"), { name: "Not yours" })).id;
}
const list = async (id: number) => (await db().from("widgets").select("metric_ids").eq("id", id).single()).data!.metric_ids as number[];

describe("the Metrics of one Widget", () => {
  it("lists the widget's and the Metric Set's Metrics, and saves what is ticked", async () => {
    const { a, b, c, d, widget, as } = await setUp();
    await saveMetricSet(as, d, [c]);
    const choice = await widgetMetricChoice(as, widget);
    expect(choice.metrics.map((m) => m.name)).toEqual(["North", "South", "West"]);
    expect(choice.ticked).toEqual([a, b]);
    await setWidgetMetrics(as, widget, [b, c]);
    expect(await list(widget)).toEqual([b, c]);
    await expect(setWidgetMetrics(as, widget, [])).rejects.toEqual(expect.any(Refused));
    await expect(setWidgetMetrics(as, widget, ["1"])).rejects.toEqual(expect.any(Forbidden));
    // Only candidates: a Metric that is neither on the widget nor in the set is not taken.
    await saveMetricSet(as, d, []);
    await expect(setWidgetMetrics(as, widget, [b, a])).rejects.toEqual(expect.any(Forbidden));
    expect(await list(widget)).toEqual([b, c]);
  });

  it("offers a Goals widget only Ratings, and a plain widget no Rating", async () => {
    const { w, sara, a, d, as } = await setUp();
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const rating = (await createMetric(as, { name: "Delivery", kind: "rating", scalePreset: "1-5" } as never, effects)).id;
    const other = (await createMetric(as, { name: "Pipeline", kind: "rating", scalePreset: "1-5" } as never, effects)).id;
    await saveMetricSet(as, d, [a, rating, other]);
    const goals = await placeWidget(as, d, { type: "spec", template: "goals-overview" as never, metricIds: [rating], settings: {} });
    const choice = await widgetMetricChoice(as, goals);
    expect(choice.metrics.map((m) => m.name)).toEqual(["Delivery", "Pipeline"]);
    expect(choice.ticked).toEqual([rating]);
    // A plain number is not taken for a Goals widget, even from the Metric Set.
    await expect(setWidgetMetrics(as, goals, [rating, a])).rejects.toEqual(expect.any(Forbidden));
    await setWidgetMetrics(as, goals, [rating, other]);
    expect(await list(goals)).toEqual([rating, other]);
    // And the other way round: a scoreboard of numbers lists no Rating.
    const numbers = await placeWidget(as, d, { type: "spec", template: "scoreboard" as never, metricIds: [a], settings: {} });
    expect((await widgetMetricChoice(as, numbers)).metrics.map((m) => m.name)).not.toContain("Delivery");
    void w; void sara;
  });

  it("offers a Goals widget every Rating the person may see, not only the Metric Set's, and none they may not", async () => {
    const { w, ben, a, d, as } = await setUp();
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const mine = (await createMetric(as, { name: "Mine", kind: "rating", scalePreset: "1-5" } as never, effects)).id;
    const bens = w.actor(ben, "member");
    const hiddenRating = (await createMetric(bens, { name: "Bens private", kind: "rating", scalePreset: "1-5" } as never, effects)).id;
    await saveMetricSet(as, d, [a]);
    const pinned = await placeWidget(as, d, { type: "spec", template: "goals-overview" as never, metricIds: [mine], settings: {} });
    const choice = await widgetMetricChoice(as, pinned);
    expect(choice.metrics.map((m) => m.name)).toContain("Mine");
    expect(choice.metrics.map((m) => m.name)).not.toContain("North");
    expect(choice.metrics.map((m) => m.id)).not.toContain(hiddenRating);
    await expect(setWidgetMetrics(as, pinned, [mine, hiddenRating])).rejects.toEqual(expect.any(Forbidden));
    // The "all my Ratings" variant shows what it reads as ticked; ticking a subset pins it.
    const all = await placeWidget(as, d, { type: "spec", template: "goals-check-ins" as never, metricIds: [], settings: { ratingSource: "all" } });
    const allChoice = await widgetMetricChoice(as, all);
    expect(allChoice.ticked).toEqual([mine]);
    expect(allChoice.metrics.map((m) => m.id)).toEqual([mine]);
    await setWidgetMetrics(as, all, [mine]);
    expect((await db().from("widgets").select("settings").eq("id", all).single()).data!.settings.ratingSource).toBe("all");
    const second = (await createMetric(as, { name: "Second", kind: "rating", scalePreset: "1-5" } as never, effects)).id;
    await setWidgetMetrics(as, all, [second]);
    const row = (await db().from("widgets").select("settings, metric_ids").eq("id", all).single()).data!;
    expect(row.settings.ratingSource).toBeUndefined();
    expect(row.metric_ids).toEqual([second]);
  });

  it("is for those who edit the Dashboard", async () => {
    const { ben, a, d, widget, as, bens } = await setUp();
    await expect(widgetMetricChoice(bens, widget)).rejects.toEqual(expect.any(Forbidden));
    await share(as, "dashboard", d, ben, "viewer");
    await expect(widgetMetricChoice(bens, widget)).rejects.toEqual(expect.any(Forbidden));
    await expect(setWidgetMetrics(bens, widget, [a])).rejects.toEqual(expect.any(Forbidden));
  });

  it("never lists what an Editor cannot see and keeps it when they save", async () => {
    const { a, b, c, d, widget, as } = await setUp();
    const hidden = await unseen();
    await db().from("widgets").update({ metric_ids: [a, hidden, b] }).eq("id", widget);
    await saveMetricSet(as, d, [c]);
    const choice = await widgetMetricChoice(as, widget);
    expect(choice.metrics.map((m) => m.name)).toEqual(["North", "South", "West"]);
    expect(choice.ticked).toEqual([a, b]);
    await expect(setWidgetMetrics(as, widget, [hidden])).rejects.toEqual(expect.any(Forbidden));
    await setWidgetMetrics(as, widget, [c]);
    expect(await list(widget)).toEqual([hidden, c]);
  });

  it("asks before more people see a Metric", async () => {
    const { ben, c, a, d, widget, as } = await setUp();
    await share(as, "dashboard", d, ben, "viewer");
    await saveMetricSet(as, d, [c]);
    await expect(setWidgetMetrics(as, widget, [a, c])).rejects.toEqual(expect.any(RevealNeedsConfirm));
    await expect(setWidgetMetrics(as, widget, [a, c], { confirmReveal: true, expectedCount: 0 })).rejects.toEqual(expect.any(RevealNeedsConfirm));
    await setWidgetMetrics(as, widget, [a, c], { confirmReveal: true });
    expect(await list(widget)).toEqual([a, c]);
  });

  it("keeps a ranking between 3 and 50 of one kind, and offers no list with an unseen Metric", async () => {
    const { w, sara, a, b, c, d, widget, as } = await setUp();
    const e = (await w.metric(sara, { name: "East" })).id;
    const euro = (await w.metric(sara, { name: "Money", unit: "EUR" })).id;
    const settings = { analysis: { entry: "standing", slots: { peers: [a, b, c] }, settings: {} } };
    await db().from("widgets").update({ template: "analysis", metric_ids: [a, b, c], settings }).eq("id", widget);
    await saveMetricSet(as, d, [e, euro]);
    const choice = await widgetMetricChoice(as, widget);
    expect(choice).toMatchObject({ min: 3, max: 50 });
    expect(choice.metrics.map((m) => m.id)).toEqual([a, b, c, e]);
    await expect(setWidgetMetrics(as, widget, [a, b])).rejects.toEqual(expect.any(Refused));
    await setWidgetMetrics(as, widget, [a, b, c, e]);
    expect(await list(widget)).toEqual([a, b, c, e]);
    const hidden = await unseen();
    await db().from("widgets").update({ metric_ids: [a, b, hidden], settings: { analysis: { entry: "standing", slots: { peers: [a, b, hidden] }, settings: {} } } }).eq("id", widget);
    await expect(widgetMetricChoice(as, widget)).rejects.toEqual(expect.any(Refused));
  });
});
