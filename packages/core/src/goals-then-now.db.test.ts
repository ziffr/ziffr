// Then and now for a person (spec 0124 section 7; GLOSSARY: Then and now, Rating, Scale), against the database: a person who may not see a Rating gets exactly what they
// would get if it did not exist; Ratings on another Scale are never read; the widget keeps "all" as a setting and follows the plan like the Goals overview.
import { addDays, format, subDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { goalsThenNow } from "./goals-then-now";
import { thenNowScaleKey } from "./goals-then-now-rollup";
import { createMetric } from "./metrics";
import { periodStart } from "./periods";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { GOALS_OVERVIEW_NEEDS_RATINGS, GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { buildView } from "./view-links";
import { SCALE_PRESETS } from "./rating-presets";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const FIVE = thenNowScaleKey(SCALE_PRESETS["1-5"].steps, "higher")!;
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const quarter = periodStart(new Date(), "quarter", 1);
const before = iso(subDays(new Date(`${quarter}T12:00:00`), 3)); // on or before the quarter began
const during = iso(addDays(new Date(`${quarter}T12:00:00`), 1));
const later = iso(addDays(new Date(`${quarter}T12:00:00`), 2));
let size: string;
beforeEach(() => { size = `then ${crypto.randomUUID().slice(0, 8)}`; });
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
  const rate = (name: string, extra: Record<string, unknown> = { scalePreset: "1-5" }) => createMetric(owner, { name, kind: "rating", ...extra } as never, effects);
  const seen = await rate("Delivery");
  const secret = await rate("Secret reorganisation");
  const other = await rate("Morale", { scalePreset: "1-4" });
  await w.value(seen.id, before, 2); await w.value(seen.id, later, 5);
  await w.value(secret.id, before, 1); await w.value(secret.id, later, 4);
  await w.value(other.id, before, 1); await w.value(other.id, later, 3);
  await w.share(seen.id, ben); await w.share(other.id, ben);
  return { w, owner, ben: w.actor(ben, "member"), seen, secret, other, rate };
}

describe("goalsThenNow", () => {
  it("draws the start of the quarter and now, in the tone of where it ended, and says a Goal with one answer in words", async () => {
    const t = await setup();
    const one = await t.rate("Newcomer");
    await t.w.value(one.id, later, 3);
    const facts = await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: FIVE });
    expect(facts.drawn.map((r) => [r.name, r.from.words, r.to.words, r.tone])).toEqual([["Delivery", "2", "5", "good"], ["Secret reorganisation", "1", "4", "good"]]);
    expect(facts.leftOut).toEqual([expect.objectContaining({ name: "Newcomer", words: "Only one answer so far." })]);
    expect(facts.steps?.map((s) => s.words)).toEqual(["1", "2", "3", "4", "5"]);
  });
  it("starts from the first answer after the quarter began when there is none before it, and leaves out Not applicable", async () => {
    const t = await setup();
    const late = await t.rate("Late start"); const na = await t.rate("Skipped");
    await t.w.value(late.id, during, 2); await t.w.value(late.id, later, 4);
    await t.w.value(na.id, before, 2); await t.w.value(na.id, later, -1);
    const facts = await goalsThenNow(t.owner, { metricIds: [late.id, na.id], scaleKey: FIVE });
    expect(facts.drawn).toEqual([expect.objectContaining({ name: "Late start", startedLater: true })]);
    expect(facts.leftOut).toEqual([expect.objectContaining({ name: "Skipped", words: "Not applicable now." })]);
  });
  it("gives a person who may not see a Rating the same answer as if it did not exist, for all and for a chosen list", async () => {
    const t = await setup();
    const all = await goalsThenNow(t.ben, { ratingSource: "all", scaleKey: FIVE });
    const chosen = await goalsThenNow(t.ben, { metricIds: [t.seen.id, t.secret.id], scaleKey: FIVE });
    const without = await goalsThenNow(t.ben, { metricIds: [t.seen.id], scaleKey: FIVE });
    expect(all.drawn.map((r) => r.name)).toEqual(["Delivery"]);
    expect(chosen).toEqual(without);
    expect(all).toEqual(without);
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    expect(all.more).toBe(0);
    expect((await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: FIVE })).drawn).toHaveLength(2);
  });
  it("puts only Ratings with exactly the one Scale on an axis: other Steps, other words, another Polarity are never read", async () => {
    const t = await setup();
    const words = await t.rate("Words", { scale: [1, 2, 3, 4, 5].map((n) => ({ label: `Level ${n}`, value: n })) });
    const same = await t.rate("Same Steps by hand", { scale: [1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n })) });
    for (const m of [words, same]) { await t.w.value(m.id, before, 1); await t.w.value(m.id, later, 3); }
    const facts = await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: FIVE });
    expect(facts.drawn.map((r) => r.name).sort()).toEqual(["Delivery", "Same Steps by hand", "Secret reorganisation"]);
    const four = await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: thenNowScaleKey(SCALE_PRESETS["1-4"].steps, "higher")! });
    expect(four.drawn.map((r) => r.name)).toEqual(["Morale"]);
    expect(await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: thenNowScaleKey(SCALE_PRESETS["1-5"].steps, "lower")! })).toMatchObject({ drawn: [], steps: null });
    // A key that is no key reads nothing, and ids that are not whole numbers or too many are refused.
    expect(await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: "x" })).toMatchObject({ drawn: [], leftOut: [], steps: null });
    expect(await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: "a".repeat(16) })).toEqual(await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: "x" }));
    await expect(goalsThenNow(t.ben, { metricIds: ["1 or 1=1"], scaleKey: FIVE })).rejects.toEqual(expect.any(Forbidden));
    await expect(goalsThenNow(t.ben, { metricIds: Array.from({ length: MANY_RATINGS_MAX + 1 }, (_, i) => i + 1), scaleKey: FIVE })).rejects.toEqual(expect.any(Forbidden));
  });
});

describe("the Scale key", () => {
  it("holds no Step word, so a custom Scale stays unreadable to someone who sees the Dashboard but no Rating on it", async () => {
    const t = await setup();
    const custom = [{ label: "Codename Hydra", value: 1 }, { label: "Codename Kraken", value: 2 }, { label: "Codename Wyvern", value: 3 }];
    const hidden = await t.rate("Hidden custom", { scale: custom });
    await t.w.value(hidden.id, before, 1); await t.w.value(hidden.id, later, 3);
    const key = thenNowScaleKey(custom, "higher")!;
    expect(key).not.toMatch(/codename|hydra|kraken|wyvern/i);
    // Ben sees no Rating on it: the answer is the one a key no Scale has gets, whole.
    const none = await goalsThenNow(t.ben, { ratingSource: "all", scaleKey: "0".repeat(16) });
    expect(await goalsThenNow(t.ben, { ratingSource: "all", scaleKey: key })).toEqual(none);
    expect(await goalsThenNow(t.ben, { metricIds: [hidden.id], scaleKey: key })).toEqual(none);
    expect(JSON.stringify(await goalsThenNow(t.ben, { ratingSource: "all", scaleKey: key }))).not.toMatch(/Codename/);
    expect((await goalsThenNow(t.owner, { ratingSource: "all", scaleKey: key })).drawn.map((r) => r.name)).toEqual(["Hidden custom"]);
  });
  it("is kept on save only when it is the Scale of a Rating the person chose, or for all of one they see", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const four = thenNowScaleKey(SCALE_PRESETS["1-4"].steps, "higher")!;
    const stored = async (id: number) => (await db().from("widgets").select("settings").eq("id", id).single()).data!.settings as Record<string, unknown>;
    const chosenFive = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { thenNowScale: FIVE } });
    expect(await stored(chosenFive)).toHaveProperty("thenNowScale", FIVE);
    const wrongChoice = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { thenNowScale: four } });
    expect(await stored(wrongChoice)).not.toHaveProperty("thenNowScale");
    const madeUp = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: "f".repeat(16) } });
    expect(await stored(madeUp)).not.toHaveProperty("thenNowScale");
    const allFour = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: four } });
    expect(await stored(allFour)).toHaveProperty("thenNowScale", four);
    // Ben may not see Delivery's Secret sibling: a Scale only a hidden Rating has is not his to name.
    const custom = [{ label: "Alpha", value: 1 }, { label: "Beta", value: 2 }];
    await t.rate("Only owner", { scale: custom });
    const probe = await placeWidget(t.ben, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: thenNowScaleKey(custom, "higher")! } }).catch(() => null);
    if (probe !== null) expect(await stored(probe)).not.toHaveProperty("thenNowScale");
    // An update that names another Scale is checked the same way.
    await updateWidget(t.owner, chosenFive, { settings: { thenNowScale: four } } as never);
    expect(await stored(chosenFive)).not.toHaveProperty("thenNowScale");
  });
});

describe("a Then and now widget", () => {
  it("keeps \"all\" and its Scale as settings with no Metric, refuses a Scale that is no key, and drops one that sits on another widget", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const id = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { ratingSource: "all", thenNowScale: FIVE } });
    const row = (await db().from("widgets").select("metric_ids, settings").eq("id", id).single()).data!;
    expect(row.metric_ids).toEqual([]);
    expect(row.settings).toMatchObject({ ratingSource: "all", thenNowScale: FIVE });
    // Anything that is not 16 lower-case hex characters is refused, so the Step words of no Scale can be stored in it.
    for (const junk of ["<b>x</b>", "Poor,Fair,Good", FIVE.toUpperCase(), `${FIVE}0`]) await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { thenNowScale: junk } })).rejects.toThrow();
    const overview = await placeWidget(t.owner, dash, { type: "spec", template: "goals-overview" as never, metricIds: [t.seen.id], settings: { thenNowScale: FIVE } });
    expect((await db().from("widgets").select("settings").eq("id", overview).single()).data!.settings).not.toHaveProperty("thenNowScale");
    const number = await t.w.metric(t.owner.personId, { name: "Visits" });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id, number.id] })).rejects.toEqual(new Refused(GOALS_OVERVIEW_NEEDS_RATINGS));
  });
  it("is refused when newly made or switched to all on a plan without Ratings and Goals, but one that was all stays", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { thenNowScale: FIVE } });
    const all = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: FIVE } });
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount(caller, { account: t.owner.personId, size, overrides: [] });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: FIVE } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await expect(updateWidget(t.owner, chosen, { settings: { ratingSource: "all", thenNowScale: FIVE } } as never)).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
    await updateWidget(t.owner, all, { title: "Still here" } as never);
  });
  it("is left out of a View Link when it reads all Ratings, and goes out with chosen ones", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [t.seen.id], settings: { thenNowScale: FIVE } });
    await placeWidget(t.owner, dash, { type: "spec", template: "goals-then-now" as never, metricIds: [], settings: { ratingSource: "all", thenNowScale: FIVE } });
    expect((await buildView("dashboard", dash))?.widgets?.map((w) => w.id)).toEqual([chosen]);
  });
});
