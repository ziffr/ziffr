// Decks made with the old editor against the real database (spec 0069; GLOSSARY: Deck, Share, View Link): who reads
// their typed words, what a View Link carries of them, and what "Make the slides again" takes along.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { readDeck, readOldDeck } from "./deck-read";
import { makeDeckAgain } from "./deck-write";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const frame = (id: string, y: number, name: string) => ({ id, typeName: "shape", type: "frame", parentId: "page:page", x: 0, y, props: { name }, meta: {} });
const text = (id: string, parentId: string, words: string) => ({ id, typeName: "shape", type: "text", parentId, x: 0, y: 0, props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }, meta: {} });
const widget = (id: string, parentId: string, metric: number) => ({ id, typeName: "shape", type: "ziffr-widget", parentId, x: 0, y: 1, props: { metricIds: [metric], settings: "{}", template: "line" }, meta: {} });
const input = (frozen: boolean) => ({ label: "Board", expires: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), frozen, showNames: false });

/** Ben's old deck: one slide about his own Metric, one about Sara's, which she lends him; each with typed words. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const own = await w.metric(ben, { name: "Open visits" });
  const lent = await w.metric(sara, { name: "Lent churn" });
  for (const [m, v] of [[own, 10], [lent, 99]] as const) await w.value(m.id, "2026-01-01", v);
  await w.share(lent.id, ben);
  const records = [
    frame("shape:a", 0, "Visits"), text("shape:at", "shape:a", "Visits held"), widget("shape:aw", "shape:a", own.id),
    frame("shape:b", 900, "Lent slide"), text("shape:bt", "shape:b", "Lent words"), widget("shape:bw", "shape:b", lent.id),
  ];
  const document = { store: Object.fromEntries(records.map((r) => [r.id, r])) };
  const { data, error } = await db().from("decks").insert({ name: "Board", owner_id: ben, workspace_id: w.id, document }).select("id").single();
  if (error) throw new Error(error.message);
  const deck = data!.id as number;
  const stored = async (id = deck) => (await db().from("decks").select("document").eq("id", id).single()).data!.document;
  return { w, sara, ben, own, lent, deck, document, stored, bens: w.actor(ben, "member") };
}

describe("the typed words of a deck made with the old editor", () => {
  // The owner sees every Metric on the deck (#2949), so losing the Share of a lent one leaves no slide out.
  it("gives them to the owner, and keeps a whole slide whose lent Metric's Share was taken away", async () => {
    const t = await setup();
    expect((await readOldDeck(t.bens, t.deck)).slides).toEqual([{ title: "Visits", lines: ["Visits held"] }, { title: "Lent slide", lines: ["Lent words"] }]);
    await t.w.unshare(t.lent.id, t.ben);
    const read = await readOldDeck(t.bens, t.deck);
    expect(read.left).toBe(0);
    expect(read.slides).toEqual([{ title: "Visits", lines: ["Visits held"] }, { title: "Lent slide", lines: ["Lent words"] }]);
  });

  // A deck's Share opens the Metrics its slides name (as for every deck), so a Viewer is not cut by the Metric. A slide
  // that keeps a Snapshot's numbers opens none, and its words stay with the owner and Editors.
  it("gives a Viewer the words of the slides the Share opens, none that keep a Snapshot's numbers, and a stranger nothing", async () => {
    const t = await setup();
    const reader = await t.w.person("member"); const stranger = await t.w.person("member");
    const kept = { ...frame("shape:c", 1800, "Kept slide"), meta: { snapshot: 1 } };
    const store = { ...t.document.store, [kept.id]: kept, "shape:ct": text("shape:ct", kept.id, "Kept words") };
    await db().from("decks").update({ document: { store } }).eq("id", t.deck);
    await share(t.bens, "deck", t.deck, reader, "viewer");
    const read = await readOldDeck(t.w.actor(reader, "member"), t.deck);
    expect(read.slides.map((s) => s.title)).toEqual(["Visits", "Lent slide"]);
    expect(read.left).toBe(1);
    expect(JSON.stringify(read)).not.toContain("Kept");
    await expect(readOldDeck(t.w.actor(stranger, "member"), t.deck)).rejects.toThrow(Forbidden);
    await expect(makeDeckAgain(t.w.actor(stranger, "member"), t.deck)).rejects.toThrow(Forbidden);
  });

  it("sends a View Link, live or frozen, the slides of the maker's own deck, a lost Share of a Metric on it included", async () => {
    const t = await setup();
    await t.w.unshare(t.lent.id, t.ben);
    for (const frozen of [false, true]) {
      const view = await openViewLink(await createViewLink(t.bens, "deck", t.deck, input(frozen)));
      const sent = JSON.stringify(view);
      expect(sent).toContain("Visits held");
      expect(sent).toContain("Lent words");
    }
  });
});

describe("making the slides of an old deck again", () => {
  it("makes a new deck of the Metrics on the person's own deck, copies no words and keeps the old deck", async () => {
    const t = await setup();
    await t.w.unshare(t.lent.id, t.ben);
    const made = await makeDeckAgain(t.bens, t.deck);
    const read = await readDeck(t.bens, made);
    expect(read.data.metrics.map((m) => m.id).sort()).toEqual([t.own.id, t.lent.id].sort());
    expect(JSON.stringify(await t.stored(made))).not.toMatch(/Visits held|Lent words/);
    expect(await t.stored()).toEqual(t.document);
  });

  it("is refused for a Guest, and for a deck with no Metric on it", async () => {
    const t = await setup();
    const guest = await t.w.person("guest");
    await share(t.bens, "deck", t.deck, guest, "viewer");
    await expect(makeDeckAgain(t.w.actor(guest, "guest"), t.deck)).rejects.toThrow(Forbidden);
    const records = [frame("shape:b", 0, "Words only")];
    await db().from("decks").update({ document: { store: Object.fromEntries(records.map((r) => [r.id, r])) } }).eq("id", t.deck);
    await expect(makeDeckAgain(t.bens, t.deck)).rejects.toThrow(Refused);
  });
});
