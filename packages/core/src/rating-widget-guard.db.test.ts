// A Rating is placed in no widget until the Goal tile exists (GLOSSARY: Rating, Widget; spec 0122, ticket #3236), against the database:
// every writer of a widget's Metrics refuses it with the same plain words, after the sight check; one already drawn stays.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { createDashboard, placeWidget, saveToPool, updateWidget } from "./dashboards";
import { createDashboardFromTemplate, metricChoices } from "./dashboard-templates";
import { createDeck, saveDeck } from "./decks";
import { createMetric } from "./metrics";
import { GOAL_TILE_NEEDS_A_RATING, RATING_NOT_ON_A_WIDGET } from "./rating-widget-guard";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const refused = new Refused(RATING_NOT_ON_A_WIDGET);

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const owner = w.actor(sara);
  const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
  const number = await w.metric(sara, { name: "Visits" });
  const dashboard = await createDashboard(owner, "Board");
  return { w, sara, owner, rating, number, dashboard };
}

describe("a Rating in a widget", () => {
  it("is refused by placing, saving to the Pool, and a template, in the same words", async () => {
    const t = await setup();
    await expect(placeWidget(t.owner, t.dashboard, { type: "metric", id: t.rating.id })).rejects.toEqual(refused);
    await expect(placeWidget(t.owner, t.dashboard, { type: "spec", template: "line" as never, metricIds: [t.number.id, t.rating.id] })).rejects.toEqual(refused);
    await expect(saveToPool(t.owner, { type: "metric", id: t.rating.id }, "Mood tile")).rejects.toEqual(refused);
    await expect(createDashboardFromTemplate(t.owner, { template: "deep-dive", name: "Mood", fills: [[t.rating.id]] })).rejects.toEqual(refused);
    expect((await db().from("widgets").select("id").eq("dashboard_id", t.dashboard)).data).toEqual([]);
  });

  it("is refused after the sight check: a Metric the person does not see is Forbidden, as any hidden Metric", async () => {
    const t = await setup();
    const ben = await t.w.person("member");
    await expect(placeWidget(t.w.actor(ben, "member"), t.dashboard, { type: "metric", id: t.rating.id })).rejects.toEqual(expect.any(Forbidden));
  });

  it("is refused when a widget is changed to hold one, but one already drawn can stay", async () => {
    const t = await setup();
    const id = await placeWidget(t.owner, t.dashboard, { type: "metric", id: t.number.id });
    await expect(updateWidget(t.owner, id, { metricIds: [t.number.id, t.rating.id] })).rejects.toEqual(refused);
    // Drawn before the rule: it may stay while the widget is otherwise changed, and may be taken away, never added again.
    await db().from("metrics").update({ kind: "rating" }).eq("id", t.number.id);
    await updateWidget(t.owner, id, { title: "Still here" });
    await updateWidget(t.owner, id, { metricIds: [t.number.id] });
  });

  it("is refused on a deck's slide", async () => {
    const t = await setup();
    const deck = await createDeck(t.owner, "Deck");
    const doc = (m: number) => ({ store: { "shape:1": { type: "ziffr-widget", props: { metricIds: [m], settings: "{}" } } } });
    await expect(saveDeck(t.owner, deck, doc(t.rating.id))).rejects.toEqual(refused);
    await saveDeck(t.owner, deck, doc(t.number.id));
  });

  it("is not offered as a choice for a template's Slot", async () => {
    const t = await setup();
    const ids = (await metricChoices(t.owner)).choices.map((m) => m.id);
    expect(ids).toContain(t.number.id);
    expect(ids).not.toContain(t.rating.id);
  });
});

describe("the Goal tile, the one widget that holds a Rating", () => {
  const goal = (id: number) => ({ type: "spec" as const, template: "goal" as never, metricIds: [id] });

  it("is placed with a Rating, saved to the Pool, and read back as a Goal tile", async () => {
    const t = await setup();
    const id = await placeWidget(t.owner, t.dashboard, goal(t.rating.id));
    expect((await db().from("widgets").select("template, metric_ids").eq("id", id).single()).data).toEqual({ template: "goal", metric_ids: [t.rating.id] });
    await saveToPool(t.owner, goal(t.rating.id), "Mood goal");
  });

  it("holds exactly one Rating: a Number Metric, two Ratings or none are refused", async () => {
    const t = await setup();
    const other = await createMetric(t.owner, { name: "Energy", kind: "rating", scalePreset: "1-5" } as never, effects);
    const needs = new Refused(GOAL_TILE_NEEDS_A_RATING);
    await expect(placeWidget(t.owner, t.dashboard, goal(t.number.id))).rejects.toEqual(needs);
    await expect(placeWidget(t.owner, t.dashboard, { type: "spec", template: "goal" as never, metricIds: [t.rating.id, other.id] })).rejects.toEqual(needs);
    await expect(placeWidget(t.owner, t.dashboard, { type: "spec", template: "goal" as never, metricIds: [] })).rejects.toEqual(needs);
    await expect(saveToPool(t.owner, goal(t.number.id), "Bad")).rejects.toEqual(needs);
  });

  it("is refused to a person who does not see the Rating, as any hidden Metric", async () => {
    const t = await setup();
    const ben = await t.w.person("member");
    await expect(placeWidget(t.w.actor(ben, "member"), t.dashboard, goal(t.rating.id))).rejects.toEqual(expect.any(Forbidden));
  });

  it("is changed only to another Rating; a Number widget still refuses a Rating, and a Goal tile may not turn into one", async () => {
    const t = await setup();
    const other = await createMetric(t.owner, { name: "Energy", kind: "rating", scalePreset: "1-5" } as never, effects);
    const id = await placeWidget(t.owner, t.dashboard, goal(t.rating.id));
    await updateWidget(t.owner, id, { metricIds: [other.id] });
    await expect(updateWidget(t.owner, id, { metricIds: [t.number.id] })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_RATING));
    // Turning the tile into a number view keeps no Rating in it.
    await expect(updateWidget(t.owner, id, { template: "line" as never })).rejects.toEqual(refused);
    const plain = await placeWidget(t.owner, t.dashboard, { type: "metric", id: t.number.id });
    await expect(updateWidget(t.owner, plain, { template: "goal" as never })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_RATING));
  });

  it("is kept on a deck's slide only as a Goal shape with one Rating; a Number shape still refuses it", async () => {
    const t = await setup();
    const deck = await createDeck(t.owner, "Deck");
    const doc = (template: string | undefined, ...ms: number[]) => ({ store: { "shape:1": { type: "ziffr-widget", props: { ...(template ? { template } : {}), metricIds: ms, settings: "{}" } } } });
    await saveDeck(t.owner, deck, doc("goal", t.rating.id));
    await expect(saveDeck(t.owner, deck, doc(undefined, t.rating.id))).rejects.toEqual(refused);
    await expect(saveDeck(t.owner, deck, doc("line", t.rating.id))).rejects.toEqual(refused);
    await expect(saveDeck(t.owner, deck, doc("goal", t.number.id))).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_RATING));
    // A second Metric hidden in the shape's settings is counted too, as a string or an object.
    const sneaky = (settings: unknown) => ({ store: { "shape:1": { type: "ziffr-widget", props: { template: "goal", metricIds: [t.rating.id], settings } } } });
    await expect(saveDeck(t.owner, deck, sneaky(JSON.stringify({ panels: [{ metricIds: [t.number.id] }] })))).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_RATING));
    await expect(saveDeck(t.owner, deck, sneaky({ panels: [{ metricIds: [t.number.id] }] }))).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_RATING));
    await expect(saveDeck(t.owner, deck, sneaky("{not json"))).rejects.toThrow();
  });

  it("is not a choice of a template's Slot, nor of the Change view menu", async () => {
    const t = await setup();
    expect((await metricChoices(t.owner)).choices.map((m) => m.id)).not.toContain(t.rating.id);
    const { templatesFor } = await import("./widget-templates");
    expect(templatesFor(false).map((x) => x.id)).not.toContain("goal");
  });
});
