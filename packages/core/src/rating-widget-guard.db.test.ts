// A Rating is placed in no widget until the Goal tile exists (GLOSSARY: Rating, Widget; spec 0122, ticket #3236), against the database:
// every writer of a widget's Metrics refuses it with the same plain words, after the sight check; one already drawn stays.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { createDashboard, placeWidget, saveToPool, updateWidget } from "./dashboards";
import { createDashboardFromTemplate, metricChoices } from "./dashboard-templates";
import { createDeck, saveDeck } from "./decks";
import { createMetric } from "./metrics";
import { RATING_NOT_ON_A_WIDGET } from "./rating-widget-guard";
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
