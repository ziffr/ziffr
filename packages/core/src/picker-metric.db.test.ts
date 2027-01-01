// "New Metric" in a picker (GLOSSARY: Metric, Metric Set) against the real database: only a name, nobody asked, who may,
// and that a Widget's "Metrics…" can take the Metric made.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { createPickerMetric, createPickerMetricForWidget } from "./picker-metric";
import { workspace } from "./test/db-fixtures";
import { setWidgetMetrics } from "./widget-list-edit";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setUp() {
  const w = await workspace("Picker"); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const gil = await w.person("guest");
  return { w, as: w.actor(sara), bens: w.actor(ben, "member"), guests: w.actor(gil, "guest") };
}

describe("a Metric made from a picker", () => {
  it("takes a name only, asks nobody, and is refused to a Guest", async () => {
    const { as, guests } = await setUp();
    const made = await createPickerMetric(as, "  Orders  ");
    expect(made.name).toBe("Orders");
    expect((await db().from("tokens").select("submitter_id").eq("metric_id", made.id)).data).toEqual([]);
    await expect(createPickerMetric(guests, "Mine")).rejects.toEqual(expect.any(Forbidden));
    await expect(createPickerMetric(as, "  ")).rejects.toThrow();
  });

  it("joins the Metric Set from a Widget, so the Widget can take it", async () => {
    const { as, bens } = await setUp();
    const a = (await createPickerMetric(as, "North")).id;
    const d = await createDashboard(as, "Regions");
    const widget = await placeWidget(as, d, { type: "metric", id: a });
    await expect(createPickerMetricForWidget(as, widget, "South")).rejects.toEqual(expect.any(Refused));
    await db().from("widgets").update({ template: "scoreboard", metric_ids: [a], settings: {} }).eq("id", widget);
    await expect(createPickerMetricForWidget(bens, widget, "South")).rejects.toThrow();
    const made = await createPickerMetricForWidget(as, widget, "South");
    expect(made.choice.metrics.map((m) => m.name)).toEqual(["North", "South"]);
    await setWidgetMetrics(as, widget, [a, made.id]);
  });
});
