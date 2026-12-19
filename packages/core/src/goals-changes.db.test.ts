// What changed for a person (spec 0124 section 4; GLOSSARY: What changed, Rating), against the database: a person who may not see a Rating gets exactly what
// they would get if it did not exist; a Not applicable answer is seen as a change; a note is read only as the person may see it; the widget is kept out of
// templates, and a new one meets the plan check.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { openOne } from "./sealed-columns";
import { goalsChanges } from "./goals-changes";
import { createMetric } from "./metrics";
import { toDashboardTemplate } from "./team-templates";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { writeValueNote } from "./value-notes";
import { buildView } from "./view-links";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const KEY = "k".repeat(40);
let size: string;
beforeEach(() => { size = `changes ${crypto.randomUUID().slice(0, 8)}`; });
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
  for (const m of [seen, secret]) { await w.value(m.id, "2026-11-24", 4); await w.value(m.id, "2026-12-01", 2); }
  await w.share(seen.id, ben);
  return { w, owner, ben: w.actor(ben, "member"), seen, secret };
}

describe("goalsChanges", () => {
  it("gives a person who may not see a Rating the same answer as if it did not exist", async () => {
    const t = await setup();
    const all = await goalsChanges(t.ben, { ratingSource: "all" });
    const chosen = await goalsChanges(t.ben, { metricIds: [t.seen.id, t.secret.id] });
    const without = await goalsChanges(t.ben, { metricIds: [t.seen.id] });
    expect(all.rows.map((r) => [r.name, r.kind])).toEqual([["Delivery", "down"]]);
    expect(chosen).toEqual(without);
    expect(all).toEqual(without);
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    expect((await goalsChanges(t.owner, { ratingSource: "all" })).rows).toHaveLength(2);
    // Unchanged is a count of what this person sees only.
    await t.w.value(t.seen.id, "2026-12-08", 2);
    expect((await goalsChanges(t.ben, { ratingSource: "all" })).unchanged).toBe(1);
    expect((await goalsChanges(t.owner, { ratingSource: "all" })).unchanged).toBe(1);
  });
  it("sees a change to Not applicable, which the series leave out", async () => {
    const t = await setup();
    await t.w.value(t.seen.id, "2026-12-08", -1);
    const f = await goalsChanges(t.ben, { ratingSource: "all" });
    expect(f.rows).toHaveLength(1);
    expect(f.rows[0]).toMatchObject({ name: "Delivery", kind: "na", to: "Not applicable", tone: "neutral" });
  });
  it("returns the first sentence of the latest note, and no note of a Rating it does not return", async () => {
    const t = await setup();
    await writeValueNote(t.owner, { metricId: t.seen.id, period: "2026-12-01", words: "Two people left. We are hiring." });
    await writeValueNote(t.owner, { metricId: t.secret.id, period: "2026-12-01", words: "Merger rumour." });
    const f = await goalsChanges(t.ben, { ratingSource: "all" });
    expect(f.rows[0].note).toBe("Two people left.");
    expect(JSON.stringify(f)).not.toContain("Merger");
    expect((await goalsChanges(t.owner, { ratingSource: "all" })).rows.map((r) => r.note).sort()).toEqual(["Merger rumour.", "Two people left."]);
  });
  it("refuses ids that are not whole numbers or too many", async () => {
    const t = await setup();
    await expect(goalsChanges(t.ben, { metricIds: ["1 or 1=1"] })).rejects.toEqual(expect.any(Forbidden));
    await expect(goalsChanges(t.ben, { metricIds: Array.from({ length: MANY_RATINGS_MAX + 1 }, (_, i) => i + 1) })).rejects.toEqual(expect.any(Forbidden));
    expect(await goalsChanges(t.ben, { metricIds: [999999] })).toEqual({ rows: [], unchanged: 0, more: 0 });
  });
});

describe("a What changed widget", () => {
  it("keeps \"all\" as a setting, is left out of a template and of a View Link, and a new one meets the plan check", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-changes" as never, metricIds: [t.seen.id], settings: { ratingSource: "all" } });
    const row = (await db().from("widgets").select("id, template, metric_ids, settings, title, x, y, w, h").eq("id", id).single()).data!;
    expect(row.metric_ids).toEqual([]);
    expect(row.settings).toMatchObject({ ratingSource: "all" });
    expect(row.title).toBeTruthy();
    const wid = (await openOne("widgets", t.w.id, row)) as never;
    expect(wid).toMatchObject({ title: "Goals: what changed" });
    expect(toDashboardTemplate([wid], []).leftOut).toEqual(["Goals: what changed"]);
    expect((await buildView("dashboard", dash))?.widgets?.map((w) => w.id)).toEqual([]);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize({ cloud: true }, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount({ cloud: true }, { account: t.owner.personId, size, overrides: [] });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-changes" as never, metricIds: [], settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
  });
});
