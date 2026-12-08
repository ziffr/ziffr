// Adding a widget to a deck from its menu against the real database (ticket #1; GLOSSARY: Widget, Deck, Share): only
// onto a deck the person may change, only a widget they may open, and only Metrics they see; a refused one leaves no
// new deck behind.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { deckTargets } from "./deck-additions";
import { placeWidget } from "./dashboards";
import { visibleTags } from "./tag-sight";
import { setMetricTags } from "./tags";
import { addWidgetToMadeDeck, makeDeckFromWidget } from "./deck-write";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const frame = (id: string, name: string, y: number) => ({ [id]: { typeName: "shape", type: "frame", id, x: 0, y, props: { name, w: 1280, h: 720 } } });
const DOC = { store: { ...frame("shape:b", "Results", 840), ...frame("shape:a", "Title", 0), "page:page": { typeName: "page", id: "page:page" } }, schema: {} };

async function setUp() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const ann = await w.person("member");
  const gus = await w.person("guest");
  const revenue = await w.metric(sara, { name: "Revenue" });
  const { data: d } = await db().from("dashboards").insert({ name: "Sales", owner_id: sara, workspace_id: w.id }).select("id").single();
  const widget = async (metricIds: number[], title: string) => (await db().from("widgets").insert({ owner_id: sara, dashboard_id: d!.id, template: "line", metric_ids: metricIds, settings: {}, title, x: 0, y: 0, w: 6, h: 4, workspace_id: w.id }).select("id").single()).data!.id as number;
  const shown = await widget([revenue.id], "Revenue by month");
  const { data: deck } = await db().from("decks").insert({ name: "Board", owner_id: sara, document: DOC, workspace_id: w.id }).select("id").single();
  // Ben sees the dashboard and Revenue, and edits the deck; Ann only views the deck.
  await db().from("shares").insert([
    { workspace_id: w.id, object_type: "dashboard", object_id: d!.id, user_id: ben, role: "viewer" },
    { workspace_id: w.id, object_type: "dashboard", object_id: d!.id, user_id: ann, role: "viewer" },
    { workspace_id: w.id, object_type: "metric", object_id: revenue.id, user_id: ben, role: "viewer" },
    { workspace_id: w.id, object_type: "metric", object_id: revenue.id, user_id: ann, role: "viewer" },
    { workspace_id: w.id, object_type: "deck", object_id: deck!.id, user_id: ben, role: "editor" },
    { workspace_id: w.id, object_type: "deck", object_id: deck!.id, user_id: ann, role: "viewer" },
  ]);
  return { w, sara, ben, ann, gus, deck: deck!.id as number, shown, revenue };
}

describe("which decks a widget can be added to", () => {
  it("lists only the decks Ziffr makes that the person may change, and nothing for a Viewer or a Guest", async () => {
    const { w, sara, ben, ann, gus, shown } = await setUp();
    // The deck made with the old editor takes nothing, for its owner or its Editor.
    expect(await deckTargets(w.actor(sara))).toEqual([]);
    expect(await deckTargets(w.actor(ben, "member"))).toEqual([]);
    const made = await makeDeckFromWidget(w.actor(sara), shown);
    await db().from("shares").insert([
      { workspace_id: w.id, object_type: "deck", object_id: made, user_id: ben, role: "editor" },
      { workspace_id: w.id, object_type: "deck", object_id: made, user_id: ann, role: "viewer" },
    ]);
    expect(await deckTargets(w.actor(ben, "member"))).toEqual([{ id: made, name: "Revenue by month" }]);
    expect(await deckTargets(w.actor(ann, "member"))).toEqual([]);
    expect(await deckTargets(w.actor(gus, "guest"))).toEqual([]);
  });

  it("refuses the old editor's deck, and another Workspace's deck or widget", async () => {
    const { w, sara, deck, shown } = await setUp();
    await expect(addWidgetToMadeDeck(w.actor(sara), deck, shown)).rejects.toThrow();
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    const made = await makeDeckFromWidget(w.actor(sara), shown);
    await expect(addWidgetToMadeDeck(other.actor(zoe), made, shown)).rejects.toThrow();
    const { data: theirs } = await db().from("widgets").insert({ owner_id: zoe, dashboard_id: null, saved: true, template: "line", metric_ids: [], settings: {}, title: "Zoe's", x: 0, y: 0, w: 6, h: 4, workspace_id: other.id }).select("id").single();
    await expect(addWidgetToMadeDeck(w.actor(sara), made, theirs!.id)).rejects.toThrow();
  });
});

type Stored = { format: string; slides: { id: string; type: string; metrics: number[]; headline: string | null; options: object }[] };
const stored = async (id: number) => (await db().from("decks").select("document").eq("id", id).single()).data!.document as Stored;

describe("adding a widget to a deck Ziffr makes (spec 0069)", () => {
  it("makes a deck holding the slide, offers it, and puts the next one before the about slide", async () => {
    const { w, ben, shown, revenue } = await setUp();
    const actor = w.actor(ben, "member");
    const made = await makeDeckFromWidget(actor, shown);
    expect((await db().from("decks").select("name, owner_id, made").eq("id", made).single()).data).toEqual({ name: "Revenue by month", owner_id: ben, made: true });
    expect((await stored(made)).slides.map((s) => s.type)).toEqual(["cover", "chart", "about"]);
    expect(await deckTargets(actor)).toContainEqual({ id: made, name: "Revenue by month" });
    await addWidgetToMadeDeck(actor, made, shown);
    const slides = (await stored(made)).slides;
    expect(slides.map((s) => s.type)).toEqual(["cover", "chart", "chart", "about"]);
    expect(slides[2]).toMatchObject({ metrics: [revenue.id], headline: "Revenue by month", options: { form: "line" } });
    expect(slides[2].id).not.toBe(slides[1].id);
  });

  it("names the new deck after the Metric of a widget without a title", async () => {
    const { w, sara, revenue } = await setUp();
    const { data: bare } = await db().from("widgets").insert({ owner_id: sara, dashboard_id: null, saved: true, template: "line", metric_ids: [revenue.id], settings: {}, title: null, x: 0, y: 0, w: 6, h: 4, workspace_id: w.id }).select("id").single();
    const made = await makeDeckFromWidget(w.actor(sara), bare!.id);
    expect((await db().from("decks").select("name").eq("id", made).single()).data).toEqual({ name: "Revenue" });
  });

  it("refuses a Viewer, a Guest, an unseen Metric and a widget they may not open, and changes nothing then", async () => {
    const { w, sara, ben, ann, gus, shown } = await setUp();
    const made = await makeDeckFromWidget(w.actor(sara), shown);
    await db().from("shares").insert([
      { workspace_id: w.id, object_type: "deck", object_id: made, user_id: ben, role: "editor" },
      { workspace_id: w.id, object_type: "deck", object_id: made, user_id: ann, role: "viewer" },
    ]);
    const before = await stored(made);
    await expect(addWidgetToMadeDeck(w.actor(ann, "member"), made, shown)).rejects.toThrow();
    await expect(addWidgetToMadeDeck(w.actor(gus, "guest"), made, shown)).rejects.toThrow();
    const payroll = await w.metric(await w.person("owner"), { name: "Bonus pool" });
    const pool = async (owner: string) => (await db().from("widgets").insert({ owner_id: owner, dashboard_id: null, saved: true, template: "line", metric_ids: [payroll.id], settings: {}, title: "Bonus", x: 0, y: 0, w: 6, h: 4, workspace_id: w.id }).select("id").single()).data!.id as number;
    const hidden = await pool(ben);
    await expect(addWidgetToMadeDeck(w.actor(ben, "member"), made, hidden)).rejects.toThrow();
    await expect(addWidgetToMadeDeck(w.actor(ben, "member"), made, await pool(sara))).rejects.toThrow();
    expect(await stored(made)).toEqual(before);
    const count = async () => (await db().from("decks").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count;
    const decks = await count();
    await expect(makeDeckFromWidget(w.actor(ben, "member"), hidden)).rejects.toThrow();
    await expect(makeDeckFromWidget(w.actor(gus, "guest"), shown)).rejects.toThrow();
    expect(await count()).toBe(decks);
    // The Editor may add what they may open.
    await addWidgetToMadeDeck(w.actor(ben, "member"), made, shown);
    expect((await stored(made)).slides).toHaveLength(before.slides.length + 1);
  });

  it("adds a Tag widget as the Metrics the person sees, and keeps to the slide limit", async () => {
    const { w, sara, shown, revenue } = await setUp();
    const actor = w.actor(sara);
    const made = await makeDeckFromWidget(actor, shown);
    const costs = await w.metric(sara, { name: "Costs" });
    const margin = await w.metric(sara, { name: "Margin" });
    for (const m of [revenue, costs, margin]) await setMetricTags(actor, m.id, ["money"]);
    const money = (await visibleTags(actor))[0].id;
    const { data: sales } = await db().from("dashboards").insert({ name: "Money", owner_id: sara, workspace_id: w.id }).select("id").single();
    const tagged = await placeWidget(actor, sales!.id, { type: "spec", template: "matrix", metricIds: [], settings: { tagSource: { id: money } }, title: "Money" });
    await addWidgetToMadeDeck(actor, made, tagged);
    const slide = (await stored(made)).slides.at(-2)!;
    expect(slide.type).toBe("table");
    expect([...slide.metrics].sort()).toEqual([revenue.id, costs.id, margin.id].sort());

    const full = await stored(made);
    const slides = Array.from({ length: 40 }, (_, i) => ({ ...full.slides[1], id: `sl_x${i}` }));
    await db().from("decks").update({ document: { ...full, slides } }).eq("id", made);
    await expect(addWidgetToMadeDeck(actor, made, shown)).rejects.toThrow(/40 slides at most/);
  });
});
