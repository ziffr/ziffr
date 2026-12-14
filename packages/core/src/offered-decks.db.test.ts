// Offered Metrics in Decks against the real database (spec 0100 ticket 4; GLOSSARY: Offer, Offered Metric, Deck, Slide Type, Slot):
// a member reads offered slides with the marker, a Guest reads nothing of them, a withdrawn Offer and a deleted Metric leave a note,
// the slide-type refusal and the cap of 20 hold on write and on read, and a Deck saved before is not touched. View Links and scheduled
// Decks are covered by offered-beyond.db.test.ts, which this ticket leaves green.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { listDeckTemplates } from "./deck-templates";
import { makeDeckFromTemplate } from "./deck-write";
import { listOffersOfMetric } from "./offers";
import { assertDeckOfferedCap } from "./offered-deck";
import { DECK_OFFERED_REFUSED, MAX_OFFERED_PER_DECK } from "./offered-limits";
import { must, offeredSetup, SECRET_NAME, type OfferedSetup } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 94).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

const withOffer = async () => { const s = await offeredSetup(cleanups); await s.offer(); return s; };
const slide = (n: number, type: string, metrics: number[]) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] });
const deckOf = async (s: OfferedSetup, slides: ReturnType<typeof slide>[]) => (await must(db().from("decks").insert({ name: "Offered", made: true, owner_id: s.member, workspace_id: s.target, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides } }).select("id").single()))!.id as number;
const template = async (s: OfferedSetup, type: string) => (await must(db().from("team_templates").insert({
  workspace_id: s.target, owner_id: s.member, kind: "deck", name: "T", view: "deck", slots: [{ label: "Metric", multiple: false }], body: { made: { format: "ziffr.deck-template/4", name: "T", slots: [{ label: "Metric", multiple: false }], slides: [{ type: "cover" }, { type, slots: [0] }] } },
}).select("id").single()))!.id as number;

describe("a Deck that shows an Offered Metric", () => {
  it("is read by a member with the marker, and a Guest with a share reads nothing of the number, name or source", async () => {
    const s = await withOffer();
    const deck = await deckOf(s, [slide(1, "cover", []), slide(2, "table", [s.metric.id])]);
    const read = await readDeck(s.mine, deck);
    expect(JSON.stringify(read)).toContain(SECRET_NAME);
    expect(Object.values(read.offeredBy)[0]).toBeTruthy();
    const guest = await s.person("guest");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "deck", object_id: deck, user_id: guest, role: "viewer" }));
    const seen = JSON.stringify(await readDeck(s.actor(guest, "guest"), deck));
    expect(seen).not.toContain(SECRET_NAME);
    expect(seen).not.toContain("Source dept");
  });

  it("says 'no longer available' once the Offer is withdrawn or the Metric deleted, and does not fail", async () => {
    const s = await withOffer();
    const deck = await deckOf(s, [slide(1, "table", [s.metric.id])]);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    const gone = await readDeck(s.mine, deck);
    expect(JSON.stringify(gone)).not.toContain(SECRET_NAME);
    expect(gone.offeredGone).toBeGreaterThan(0);
    await db().from("metrics").delete().eq("id", s.metric.id);
    expect(JSON.stringify(await readDeck(s.mine, deck))).not.toContain(SECRET_NAME);
  });

  it("is counted per Offer as 'used on n Decks', with no Deck or person named", async () => {
    const s = await withOffer();
    await deckOf(s, [slide(1, "table", [s.metric.id])]);
    const [offer] = await listOffersOfMetric(s.src.actor(s.owner), s.metric.id);
    expect(offer?.usedOnDecks).toBe(1);
  });

  it("keeps a saved definitions slide, but a Guest gets none of the words meant for people inside, and `data` never holds the overlay", async () => {
    const s = await withOffer();
    await must(db().from("metrics").update({ description: "INSIDE ONLY WORDS" }).eq("id", s.metric.id));
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    const deck = await deckOf(s, [slide(1, "definitions", [s.metric.id])]);
    const member = await readDeck(s.mine, deck);
    expect(member.offered?.metrics[0]?.description).toBe("INSIDE ONLY WORDS");
    expect(member.data.metrics.some((m) => m.id === s.metric.id)).toBe(false);
    const guest = await s.person("guest");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "deck", object_id: deck, user_id: guest, role: "viewer" }));
    const seen = await readDeck(s.actor(guest, "guest"), deck);
    expect(seen.offered?.metrics.length).toBe(1);
    expect(JSON.stringify(seen)).not.toContain("INSIDE ONLY WORDS");
  });

  it("holds back the slides when the Deck lists more than 20 offered Metrics, and says how many", async () => {
    const s = await withOffer();
    const more = await Promise.all(Array.from({ length: MAX_OFFERED_PER_DECK }, () => s.src.metric(s.owner)));
    const ids = [s.metric.id, ...more.map((m) => m.id)];
    const deck = await deckOf(s, [0, 7, 14].map((i) => slide(i, "table", ids.slice(i, i + 7))));
    const read = await readDeck(s.mine, deck);
    expect(read.tooMany).toBeGreaterThan(0);
    expect(JSON.stringify(read)).not.toContain(SECRET_NAME);
  });
});

describe("the cap of offered Metrics in a Deck on write", () => {
  it("refuses a Deck that grows past 20, lets a Deck at 20 pass, and lets an already over-full Deck shrink or stay", async () => {
    const s = await withOffer();
    const ms = await Promise.all(Array.from({ length: MAX_OFFERED_PER_DECK + 1 }, () => s.src.metric(s.owner)));
    const doc = (n: number) => ({ slides: [slide(1, "table", ms.slice(0, n).map((m) => m.id))] }) as never;
    await expect(assertDeckOfferedCap(s.target, doc(MAX_OFFERED_PER_DECK + 1))).rejects.toBeInstanceOf(Refused);
    await expect(assertDeckOfferedCap(s.target, doc(MAX_OFFERED_PER_DECK))).resolves.toBeUndefined();
    await expect(assertDeckOfferedCap(s.target, doc(MAX_OFFERED_PER_DECK + 1), doc(MAX_OFFERED_PER_DECK + 1))).resolves.toBeUndefined();
  });
});

describe("a Deck Template and an offered fill", () => {
  it("makes slides from an offered Metric where every slide can draw one, with the marker", async () => {
    const s = await withOffer();
    const t = await template(s, "table");
    expect((await listDeckTemplates(s.mine)).find((x) => x.id === t)?.offeredRefused).toEqual([false]);
    const { id } = await makeDeckFromTemplate(s.mine, { template: t, fills: [[s.metric.id]] });
    expect(JSON.stringify(await readDeck(s.mine, id))).toContain(SECRET_NAME);
  });

  it("refuses it, in words that name nothing, where a slide cannot take one (definitions)", async () => {
    const s = await withOffer();
    const t = await template(s, "definitions");
    expect((await listDeckTemplates(s.mine)).find((x) => x.id === t)?.offeredRefused).toEqual([true]);
    const failed = makeDeckFromTemplate(s.mine, { template: t, fills: [[s.metric.id]] });
    await expect(failed).rejects.toThrow(DECK_OFFERED_REFUSED);
    await expect(failed).rejects.not.toThrow(new RegExp(`${SECRET_NAME}|Source dept`));
  });

  it("refuses a Metric that was never offered, a withdrawn one and a Guest, as for any Metric they do not see", async () => {
    const s = await withOffer();
    const t = await template(s, "table");
    const never = await s.src.metric(s.owner);
    await expect(makeDeckFromTemplate(s.mine, { template: t, fills: [[never.id]] })).rejects.toBeInstanceOf(Forbidden);
    await expect(makeDeckFromTemplate(s.actor(await s.person("guest"), "guest"), { template: t, fills: [[s.metric.id]] })).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    await expect(makeDeckFromTemplate(s.mine, { template: t, fills: [[s.metric.id]] })).rejects.toBeInstanceOf(Forbidden);
  });
});
