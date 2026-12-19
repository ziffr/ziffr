// The Goals overview for a person (spec 0124 section 2; GLOSSARY: Goals overview, Rating), against the database: a person who may not see a Rating gets
// exactly what they would get if it did not exist (no name, tone, count or "and 1 more"), for "all" and for a chosen list; "all" is read when asked.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { openOne } from "./sealed-columns";
import { goalsOverview } from "./goals-overview";
import { createMetric } from "./metrics";
import { toDashboardTemplate } from "./team-templates";
import { saveTemplate } from "./templates";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { GOALS_OVERVIEW_NEEDS_RATINGS, GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { buildView } from "./view-links";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
let size: string;
beforeEach(() => { size = `goals ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
/** Puts the Workspace's account on a plan without Ratings and Goals (a lapsed plan). */
async function lapse(owner: string) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
}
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

describe("goalsOverview", () => {
  it("gives a person who may not see a Rating the same answer as if it did not exist, for all and for a chosen list", async () => {
    const t = await setup();
    const all = await goalsOverview(t.ben, { ratingSource: "all" });
    const chosen = await goalsOverview(t.ben, { metricIds: [t.seen.id, t.secret.id] });
    const without = await goalsOverview(t.ben, { metricIds: [t.seen.id] });
    expect(all.rows.map((r) => r.name)).toEqual(["Delivery"]);
    expect(chosen).toEqual(without);
    expect(all).toEqual({ ...without, rows: all.rows });
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    expect(all.counts).toEqual({ good: 1, middling: 0, bad: 0, neutral: 0 });
    expect(all.more).toBe(0);
    // The one who sees both gets both: the answer follows the viewer.
    expect((await goalsOverview(t.owner, { ratingSource: "all" })).rows.map((r) => r.name)).toEqual(["Secret reorganisation", "Delivery"]);
  });
  it("reads \"all\" when asked: a Rating shared later is in, one shared no more is out", async () => {
    const t = await setup();
    await t.w.share(t.secret.id, t.ben.personId);
    expect((await goalsOverview(t.ben, { ratingSource: "all" })).rows).toHaveLength(2);
    await t.w.unshare(t.secret.id, t.ben.personId);
    expect((await goalsOverview(t.ben, { ratingSource: "all" })).rows).toHaveLength(1);
  });
  it("counts a Rating whose latest answer is Not applicable as left out, not as no check-in", async () => {
    const t = await setup();
    await t.w.value(t.seen.id, "2026-12-01", -1);
    const facts = await goalsOverview(t.owner, { ratingSource: "all" });
    expect(facts.left).toEqual({ notApplicable: 1, noCheckIn: 0 });
    expect(facts.rows.find((r) => r.name === "Delivery")).toMatchObject({ words: "Not applicable", tone: "neutral", counted: false });
    expect(facts.counts).toEqual({ good: 0, middling: 0, bad: 1, neutral: 0 });
  });
  it("counts no Rating above the cap that the person cannot see, and refuses ids that are not whole numbers or too many", async () => {
    const t = await setup();
    await expect(goalsOverview(t.ben, { metricIds: ["1 or 1=1"] })).rejects.toEqual(expect.any(Forbidden));
    await expect(goalsOverview(t.ben, { metricIds: Array.from({ length: MANY_RATINGS_MAX + 1 }, (_, i) => i + 1) })).rejects.toEqual(expect.any(Forbidden));
    expect(await goalsOverview(t.ben, { metricIds: [999999] })).toEqual(await goalsOverview(t.ben, { metricIds: [] }));
  });
});

describe("a Goals overview widget", () => {
  it("keeps \"all\" as a setting with no Metric, and shows none through a Share of its Dashboard", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id], settings: { ratingSource: "all" } });
    const row = (await db().from("widgets").select("metric_ids, settings").eq("id", id).single()).data!;
    expect(row.metric_ids).toEqual([]);
    expect(row.settings).toMatchObject({ ratingSource: "all" });
    // A new one is called "Goals overview" unless a person typed a title.
    const titleOf = async (wid: number) => (await openOne("widgets", t.w.id, (await db().from("widgets").select("id, title").eq("id", wid).single()).data))!.title;
    expect(await titleOf(id)).toBe("Goals overview");
    const named = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [], settings: { ratingSource: "all" }, title: "Team goals" });
    expect(await titleOf(named)).toBe("Team goals");
    // The setting means nothing on another kind of widget.
    const number = await t.w.metric(t.owner.personId, { name: "Visits" });
    const other = await placeWidget(t.owner, dash, { type: "spec", template: "number" as never, metricIds: [number.id], settings: { ratingSource: "all" } });
    expect((await db().from("widgets").select("settings").eq("id", other).single()).data!.settings).not.toHaveProperty("ratingSource");
  });
  it("takes Ratings only, up to the cap, and no number Metric", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const number = await t.w.metric(t.owner.personId, { name: "Visits" });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id, number.id] })).rejects.toEqual(new Refused(GOALS_OVERVIEW_NEEDS_RATINGS));
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id, t.secret.id] });
    await expect(updateWidget(t.owner, id, { metricIds: [number.id] })).rejects.toEqual(new Refused(GOALS_OVERVIEW_NEEDS_RATINGS));
  });
  it("is left out of a Dashboard template, told by its title, and cannot be saved as a template", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [], settings: { ratingSource: "all" } });
    const wid = (await openOne("widgets", t.w.id, (await db().from("widgets").select("id, template, metric_ids, settings, title, x, y, w, h").eq("id", id).single()).data)) as never;
    const out = toDashboardTemplate([wid], []);
    expect(out.body.widgets).toEqual([]);
    expect(out.leftOut).toEqual(["Goals overview"]);
    await expect(saveTemplate(t.owner, { widgetId: id, name: "Goals", description: "", labels: [], choices: {} })).rejects.toBeInstanceOf(Refused);
  });
});

describe("a Goals overview of all Ratings on a plan without Ratings and Goals", () => {
  it("is refused when newly made or switched to all, but one that was all stays and may be retitled", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id] });
    const all = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [], settings: { ratingSource: "all" } });
    await lapse(t.owner.personId);
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [], settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(updateWidget(t.owner, chosen, { settings: { ratingSource: "all" } } as never)).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await updateWidget(t.owner, all, { settings: { ratingSource: "all" } } as never);
    await updateWidget(t.owner, all, { title: "Still here" } as never);
    expect((await db().from("widgets").select("settings").eq("id", all).single()).data).toMatchObject({ settings: { ratingSource: "all" } });
  });
});

describe("a Goals overview of all Ratings in a View Link", () => {
  it("is left out, while one with chosen Ratings goes out", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id] });
    await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [], settings: { ratingSource: "all" } });
    const view = await buildView("dashboard", dash);
    expect(view?.widgets?.map((w) => w.id)).toEqual([chosen]);
  });
});

describe("goalsOverview with more Ratings than the cap", () => {
  it("counts every Rating the person sees and lists only the cap, with the rest as a number", async () => {
    const t = await setup();
    for (let i = 0; i < MANY_RATINGS_MAX + 3; i++) {
      const r = await createMetric(t.owner, { name: `Extra ${String(i).padStart(2, "0")}`, kind: "rating", scalePreset: "1-5" } as never, effects);
      await t.w.value(r.id, "2026-12-01", 5);
    }
    const facts = await goalsOverview(t.owner, { ratingSource: "all" });
    expect(facts.rows).toHaveLength(MANY_RATINGS_MAX);
    // Delivery and Secret reorganisation plus 27 more are seen: all 29 are counted, 24 listed.
    expect(facts.more).toBe(5);
    expect(facts.counts).toEqual({ good: 28, middling: 0, bad: 1, neutral: 0 });
  });
});
