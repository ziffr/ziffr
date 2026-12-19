// Below target for a person (spec 0124 section 5; GLOSSARY: Below target, Rating), against the database: a person who may not see a Rating gets exactly what they would
// get if it did not exist (no name, no row, no count of Goals without a Target), for "all" and for a chosen list; the widget is a many-Ratings kind with the same plan gate.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { goalsBelowTarget } from "./goals-below-target";
import { createMetric } from "./metrics";
import { GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const KEY = "k".repeat(40);
let size: string;
beforeEach(() => { size = `below ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const owner = w.actor(sara);
  const seen = await createMetric(owner, { name: "Delivery", kind: "rating", scalePreset: "1-5", targetMin: 4 } as never, effects);
  const secret = await createMetric(owner, { name: "Secret reorganisation", kind: "rating", scalePreset: "1-5", targetMin: 4 } as never, effects);
  const secretNoTarget = await createMetric(owner, { name: "Secret no target", kind: "rating", scalePreset: "1-5" } as never, effects);
  await w.value(seen.id, "2026-12-01", 2);
  await w.value(secret.id, "2026-12-01", 1);
  await w.value(secretNoTarget.id, "2026-12-01", 1);
  await w.share(seen.id, ben);
  return { w, owner, ben: w.actor(ben, "member"), seen, secret, secretNoTarget };
}

describe("goalsBelowTarget", () => {
  it("gives a person who may not see a Rating the same answer as if it did not exist, with no trace in the counts", async () => {
    const t = await setup();
    const all = await goalsBelowTarget(t.ben, { ratingSource: "all" });
    const chosen = await goalsBelowTarget(t.ben, { metricIds: [t.seen.id, t.secret.id, t.secretNoTarget.id] });
    const without = await goalsBelowTarget(t.ben, { metricIds: [t.seen.id] });
    expect(all.rows.map((r) => [r.name, r.stepsShort])).toEqual([["Delivery", 2]]);
    expect(chosen).toEqual(without);
    expect(all).toEqual(without);
    expect(all).toMatchObject({ below: 1, met: 0, noTarget: 0, more: 0, left: { notApplicable: 0, noCheckIn: 0 } });
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    // The one who sees all three gets all three, and the Goal without a Target only as a count.
    const owner = await goalsBelowTarget(t.owner, { ratingSource: "all" });
    expect(owner.rows.map((r) => r.name)).toEqual(["Secret reorganisation", "Delivery"]);
    expect(owner.noTarget).toBe(1);
    expect(JSON.stringify(owner)).not.toContain("Secret no target");
  });
  it("counts a Rating whose latest answer is Not applicable as left out, and refuses ids that are not whole numbers or too many", async () => {
    const t = await setup();
    await t.w.value(t.seen.id, "2026-12-01", -1);
    expect((await goalsBelowTarget(t.owner, { metricIds: [t.seen.id] })).left).toEqual({ notApplicable: 1, noCheckIn: 0 });
    await expect(goalsBelowTarget(t.ben, { metricIds: ["1 or 1=1"] })).rejects.toEqual(expect.any(Forbidden));
    await expect(goalsBelowTarget(t.ben, { metricIds: Array.from({ length: MANY_RATINGS_MAX + 1 }, (_, i) => i + 1) })).rejects.toEqual(expect.any(Forbidden));
  });
});

describe("a Below target widget", () => {
  it("keeps \"all\" as a setting with no Metric and is called Below target", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-below-target" as never, metricIds: [t.seen.id], settings: { ratingSource: "all" } });
    const row = (await db().from("widgets").select("metric_ids, settings").eq("id", id).single()).data!;
    expect(row.metric_ids).toEqual([]);
    expect(row.settings).toMatchObject({ ratingSource: "all" });
  });
  it("is refused when newly made as all on a plan without Ratings and Goals", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize({ cloud: true }, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount({ cloud: true }, { account: t.owner.personId, size, overrides: [] });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-below-target" as never, metricIds: [], settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
  });
});
