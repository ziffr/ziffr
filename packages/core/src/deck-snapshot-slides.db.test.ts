// A Snapshot on a deck Ziffr makes (specs 0061 and 0069, #2205; GLOSSARY: Snapshot Part, Snapshot, Deck, Share),
// against the database: who may put one there, that each reader gets only the parts they may see anyway, and that a
// View Link and a Deck Template carry none of it.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { deckShareGaps } from "./deck-snapshots";
import { toDescribedTemplate } from "./deck-template-from-deck";
import { addSnapshotToMadeDeck, makeMadeDeckFromSnapshot } from "./deck-write";
import { share } from "./sharing";
import { deleteSnapshot, openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const october = { kind: "month", start: "2026-10-01" };
type Stored = { slides: { id: string; type: string; metrics: number[]; snapshot?: { id: number; part: number } }[] };
const stored = async (deck: number) => (await db().from("decks").select("document").eq("id", deck).single()).data!.document as Stored;
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** Sara's dashboard "Sales" with Revenue and Cost, shared with Ben (Editor); Dana has no share of it. A shown Snapshot
 * of October 2026. */
async function setUp() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const dana = await w.person("member"); const gus = await w.person("guest");
  const rev = await w.metric(sara, { name: "Revenue" });
  const cost = await w.metric(sara, { name: "Cost" });
  for (const [p, v] of [["2026-09-01", 90], ["2026-10-01", 4321]] as const) { await w.value(rev.id, p, v); await w.value(cost.id, p, v / 2); }
  const owner = w.actor(sara);
  const dash = await createDashboard(owner, "Sales");
  await placeWidget(owner, dash, { type: "metric", id: rev.id });
  await placeWidget(owner, dash, { type: "metric", id: cost.id });
  await share(owner, "dashboard", dash, ben, "editor");
  const snap = await takeSnapshot(owner, dash, october);
  await showSnapshot(owner, snap);
  return { w, sara, owner, ben, dana, gus, rev, cost, dash, snap };
}

const keptMetrics = (read: Awaited<ReturnType<typeof readDeck>>) => Object.values(read.kept ?? {}).flatMap((k) => k.data.metrics.map((m) => m.id)).sort();

describe("a Snapshot on a deck Ziffr makes", () => {
  it("is one slide for each part, holding ids only, and draws the kept numbers", async () => {
    const { w, owner, rev, cost, snap } = await setUp();
    const deck = await makeMadeDeckFromSnapshot(owner, snap);
    const parts = (await openSnapshot(owner, snap)).widgets.map((x) => x.id).sort();
    const { slides } = await stored(deck);
    expect(slides.map((s) => s.type)).toEqual(["cover", "snapshot", "snapshot", "about"]);
    expect(slides.slice(1, 3).map((s) => s.snapshot!.part).sort()).toEqual(parts);
    expect(slides.slice(1, 3).flatMap((s) => s.metrics)).toEqual([]);
    expect(JSON.stringify(slides)).not.toMatch(/Sales|Revenue|4321/);

    await w.value(rev.id, "2026-10-01", 7777);
    const read = await readDeck(owner, deck);
    expect(read.leftOut).toBe(0);
    expect(keptMetrics(read)).toEqual([rev.id, cost.id].sort());
    expect(JSON.stringify(read.kept)).toContain("4321");
    expect(JSON.stringify(read.kept)).not.toContain("7777");

    await addSnapshotToMadeDeck(owner, deck, snap);
    const after = (await stored(deck)).slides;
    expect(after.map((s) => s.type)).toEqual(["cover", "snapshot", "snapshot", "snapshot", "snapshot", "about"]);
    expect(new Set(after.map((s) => s.id)).size).toBe(after.length);
  });

  it("opens nothing through the deck's Share, and tells the owner who gets left out", async () => {
    const { w, owner, ben, dana, rev, cost, snap } = await setUp();
    const deck = await makeMadeDeckFromSnapshot(owner, snap);
    await share(owner, "deck", deck, ben, "viewer");
    await share(owner, "deck", deck, dana, "viewer");
    // Dana has the deck and both Metrics, but not the dashboard.
    await db().from("shares").insert([rev, cost].map((m) => ({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: dana, role: "viewer" })));
    const hers = await readDeck(w.actor(dana, "member"), deck);
    expect(hers.leftOut).toBe(2);
    expect(hers.deck.description.slides.map((s) => s.type)).toEqual(["cover", "about"]);
    expect(hers.kept ?? {}).toEqual({});
    expect(JSON.stringify(hers)).not.toMatch(/Revenue|4321/);
    expect(JSON.stringify(hers.kept ?? {})).toBe("{}");
    // Ben has the dashboard but only the Metrics its Share gives him.
    expect(keptMetrics(await readDeck(w.actor(ben, "member"), deck))).toEqual([rev.id, cost.id].sort());
    expect(JSON.stringify(await deckShareGaps(owner, deck))).toContain(dana);
  });

  it("keeps a View Link and a Deck Template free of it", async () => {
    const { owner, snap } = await setUp();
    const deck = await makeMadeDeckFromSnapshot(owner, snap);
    for (const frozen of [false, true]) {
      const token = await createViewLink(owner, "deck", deck, { label: "Board", expires: inDays(7), frozen });
      const view = JSON.stringify(await openViewLink(token));
      expect(view).not.toMatch(/Revenue|4321|"snapshot"/);
    }
    const made = toDescribedTemplate((await stored(deck)) as unknown as Parameters<typeof toDescribedTemplate>[0]);
    expect(JSON.stringify(made)).toContain("a Deck Template keeps no Snapshot");
    expect(JSON.stringify(made)).not.toMatch(/Revenue|4321|"type":"snapshot"/);
  });

  it("refuses whoever may not change the deck or open the Snapshot, and changes nothing then", async () => {
    const { w, owner, ben, dana, gus, snap } = await setUp();
    const deck = await makeMadeDeckFromSnapshot(owner, snap);
    await share(owner, "deck", deck, ben, "viewer");
    await share(owner, "deck", deck, dana, "editor");
    const before = await stored(deck);
    await expect(addSnapshotToMadeDeck(w.actor(ben, "member"), deck, snap)).rejects.toThrow(Forbidden);
    await expect(addSnapshotToMadeDeck(w.actor(dana, "member"), deck, snap)).rejects.toThrow();
    await expect(addSnapshotToMadeDeck(w.actor(gus, "guest"), deck, snap)).rejects.toThrow();
    const count = async () => (await db().from("decks").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count;
    const decks = await count();
    await expect(makeMadeDeckFromSnapshot(w.actor(dana, "member"), snap)).rejects.toThrow();
    await expect(makeMadeDeckFromSnapshot(w.actor(gus, "guest"), snap)).rejects.toThrow();
    expect(await count()).toBe(decks);
    expect(await stored(deck)).toEqual(before);
  });

  it("keeps to the slide limit, and says a deleted Snapshot is gone only to who may open its dashboard", async () => {
    const { w, owner, dana, snap } = await setUp();
    const deck = await makeMadeDeckFromSnapshot(owner, snap);
    await share(owner, "deck", deck, dana, "viewer");
    const full = await stored(deck);
    const slides = [...Array.from({ length: 38 }, (_, i) => ({ ...full.slides[1], id: `sl_x${i}` })), full.slides.at(-1)!];
    await db().from("decks").update({ document: { ...full, slides } }).eq("id", deck);
    await expect(addSnapshotToMadeDeck(owner, deck, snap)).rejects.toThrow(/40 slides at most/);
    expect((await stored(deck)).slides).toHaveLength(slides.length);

    await db().from("decks").update({ document: full }).eq("id", deck);
    await deleteSnapshot(owner, snap);
    const mine = await readDeck(owner, deck);
    expect(mine.deck.description.slides.filter((s) => s.type === "snapshot")).toHaveLength(2);
    expect(mine.kept ?? {}).toEqual({});
    const hers = await readDeck(w.actor(dana, "member"), deck);
    expect(hers.deck.description.slides.map((s) => s.type)).toEqual(["cover", "about"]);
  });
});
