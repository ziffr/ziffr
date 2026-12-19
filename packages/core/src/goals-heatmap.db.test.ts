// The Goals heatmap for a person (spec 0124 section 3; GLOSSARY: Goals heatmap, Rating), against the database: a Rating the person may not see leaves no trace,
// one cadence per grid, Not applicable read apart, and the plan gate as for the Goals overview.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { goalsHeatmap } from "./goals-heatmap";
import { createMetric } from "./metrics";
import { GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { buildView } from "./view-links";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
let size: string;
beforeEach(() => { size = `heat ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const owner = w.actor(sara);
  const seen = await createMetric(owner, { name: "Delivery", kind: "rating", scalePreset: "1-5" } as never, effects);
  const secret = await createMetric(owner, { name: "Secret reorganisation", kind: "rating", scalePreset: "1-5" } as never, effects);
  await w.value(seen.id, "2026-12-01", 5);
  await w.value(secret.id, "2026-12-01", 1);
  await w.share(seen.id, ben);
  return { w, owner, ben: w.actor(ben, "member"), seen, secret };
}

describe("goalsHeatmap", () => {
  it("gives a person who may not see a Rating the same answer as if it did not exist", async () => {
    const t = await setup();
    const all = await goalsHeatmap(t.ben, { ratingSource: "all" });
    const chosen = await goalsHeatmap(t.ben, { metricIds: [t.seen.id, t.secret.id] });
    const without = await goalsHeatmap(t.ben, { metricIds: [t.seen.id] });
    expect(all.rows.map((r) => r.name)).toEqual(["Delivery"]);
    expect(chosen).toEqual(without);
    expect(all).toEqual(without);
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    expect((await goalsHeatmap(t.owner, { ratingSource: "all" })).rows.map((r) => r.name)).toEqual(["Delivery", "Secret reorganisation"]);
  });
  it("reads Not applicable apart from a Step, and refuses bad ids and periods", async () => {
    const t = await setup();
    await t.w.value(t.seen.id, "2026-12-01", -1);
    const facts = await goalsHeatmap(t.owner, { ratingSource: "all" });
    expect(facts.rows.find((r) => r.name === "Delivery")!.cells.some((c) => c && "na" in c && c.na)).toBe(true);
    await expect(goalsHeatmap(t.ben, { metricIds: ["1 or 1=1"] })).rejects.toEqual(expect.any(Forbidden));
    await expect(goalsHeatmap(t.ben, { ratingSource: "all", period: "fortnight" })).rejects.toEqual(expect.any(Forbidden));
  });
  it("keeps Ratings of another cadence out of the grid and counts them", async () => {
    const t = await setup();
    const weekly = await createMetric(t.owner, { name: "Weekly mood", kind: "rating", scalePreset: "1-5", period: "week" } as never, effects);
    await t.w.share(weekly.id, t.ben.personId);
    const metricPeriod = (await db().from("metrics").select("period").eq("id", t.seen.id).single()).data!.period;
    expect(metricPeriod).not.toBe("week");
    const grid = await goalsHeatmap(t.ben, { ratingSource: "all", period: "week" });
    expect(grid.rows.map((r) => r.name)).toEqual(["Weekly mood"]);
    expect(grid.other).toBe(1);
    // The Rating Ben may not see is not counted among the others either.
    expect((await goalsHeatmap(t.ben, { ratingSource: "all", period: metricPeriod })).other).toBe(1);
    expect((await goalsHeatmap(t.owner, { ratingSource: "all", period: "week" })).other).toBe(2);
  });
});

describe("a Goals heatmap widget", () => {
  it("keeps \"all\" and its cadence as settings, is left out of a View Link when it reads all, and is refused on a lapsed plan when newly all", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const all = await placeWidget(t.owner, dash, { type: "spec", template: "goals-heatmap" as never, metricIds: [t.seen.id], settings: { ratingSource: "all", heatmapPeriod: "month" } });
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-heatmap" as never, metricIds: [t.seen.id] });
    const row = (await db().from("widgets").select("metric_ids, settings").eq("id", all).single()).data!;
    expect(row.metric_ids).toEqual([]);
    expect(row.settings).toMatchObject({ ratingSource: "all", heatmapPeriod: "month" });
    await expect(updateWidget(t.owner, chosen, { settings: { heatmapPeriod: "fortnight" } } as never)).rejects.toBeDefined();
    const view = await buildView("dashboard", dash);
    expect(view?.widgets?.map((w) => w.id)).toEqual([chosen]);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount(caller, { account: t.owner.personId, size, overrides: [] });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-heatmap" as never, metricIds: [], settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(updateWidget(t.owner, chosen, { settings: { ratingSource: "all" } } as never)).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
  });
});
