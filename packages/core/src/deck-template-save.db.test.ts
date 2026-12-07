// Saving a deck Ziffr makes as a Deck Template, against the real database (spec 0069; GLOSSARY: Deck Template, Slot,
// Deck Description, Pack Draft): only the owner who sees every Metric saves; no id, value, answer or person is in the
// file; typed words stay behind unless kept; and the saved template makes the same slides again.
import { afterEach, describe, expect, it } from "vitest";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { listDeckTemplates } from "./deck-templates";
import { makeDeckFromTemplate } from "./deck-write";
import { saveDeckTemplate } from "./templates";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); }, 120_000);

const slide = (n: number, type: string, metrics: number[], over: Record<string, unknown> = {}) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [], ...over });

async function setUp() {
  const w = await workspace("Save made");
  cleanups.push(w.cleanup);
  const ann = await w.person("owner");
  const ben = await w.person("member");
  const actor = w.actor(ann);
  const revenue = await w.metric(ann, { name: "Revenue", aggregation: "sum" });
  const orders = await w.metric(ann, { name: "Orders", aggregation: "sum" });
  const average = await w.metric(ann, { name: "Average order", aggregation: "average", sources: [], formula: `{${revenue.slug}} / {${orders.slug}}` });
  await w.value(revenue.id, "2026-09-01", 987654.32);
  const document = {
    format: "ziffr.deck/1", design: "band", emphasis: "strong", subtitle: "Revenue review",
    slides: [
      slide(1, "cover", []),
      slide(2, "chart", [revenue.id], { headline: "Revenue passed 987,654" }),
      slide(3, "driver-tree", [average.id, revenue.id, orders.id]),
      slide(4, "questions", [], { answers: [{ question: "What changed?", text: "Bo Larsson won the account", writtenOn: "2026-09-02" }] }),
      slide(5, "table", [orders.id], { hidden: true }),
      slide(6, "about", []),
    ],
  } as unknown as DeckDescription;
  const deckOf = async (owner: string) => (await db().from("decks").insert({ name: "Board", made: true, owner_id: owner, workspace_id: w.id, document }).select("id").single().throwOnError()).data!.id as number;
  return { w, ann, ben, actor, other: w.actor(ben, "member"), revenue, orders, average, deckOf, deck: await deckOf(ann) };
}

const input = (deckId: number) => ({ deckId, name: "Quarterly", description: "", labels: ["Sales"], choices: {} });
const stored = async (id: number) => (await db().from("team_templates").select("slots, body").eq("id", id).single().throwOnError()).data as { slots: { label: string }[]; body: { made: Record<string, unknown>; slides: unknown[] } };

describe("saving a made deck as a Deck Template", () => {
  it("keeps Slide Types and Slots, and no id, value, answer, person or typed word", async () => {
    const { actor, ann, deck } = await setUp();
    const { body, slots } = await stored(await saveDeckTemplate(actor, input(deck)));
    expect(checkDescribedDeckTemplateFileValue(body.made).ok).toBe(true);
    expect(slots.map((s) => s.label)).toEqual(["Sales", "Metric 2"]);
    expect(body.made).toMatchObject({ name: "Quarterly", subtitle: "… review", slots: [{ label: "Sales" }, { label: "Metric 2" }] });
    // The driver tree keeps only its subject; the hidden table is left out.
    expect(body.made.slides).toEqual([{ type: "cover" }, { type: "chart", slots: [0] }, { type: "driver-tree", slots: [1] }, { type: "questions", questions: ["What changed?"] }]);
    const text = JSON.stringify(body);
    for (const gone of ["987", "Revenue", "Orders", "Larsson", "2026-09", ann]) expect(text).not.toContain(gone);
  });

  it("keeps the headline and the words when asked to, and never an answer", async () => {
    const { actor, deck } = await setUp();
    const { body } = await stored(await saveDeckTemplate(actor, { ...input(deck), keepTyped: true }));
    expect(body.made.subtitle).toBe("Revenue review");
    expect((body.made.slides as { headline?: string }[])[1].headline).toBe("Revenue passed 987,654");
    expect(JSON.stringify(body)).not.toContain("Larsson");
  });

  it("is the owner's alone, and refused when a slide shows a Metric the owner does not see", async () => {
    const { actor, other, ben, deck, deckOf, w } = await setUp();
    await expect(saveDeckTemplate(other, input(deck))).rejects.toThrow(Forbidden);
    await expect(saveDeckTemplate(other, input(await deckOf(ben)))).rejects.toThrow(Refused);
    expect((await db().from("team_templates").select("id").eq("workspace_id", w.id).throwOnError()).data).toEqual([]);
    expect(await saveDeckTemplate(actor, input(deck))).toBeGreaterThan(0);
  });

  it("makes the same slides again when used", async () => {
    const { actor, deck, revenue, orders, average } = await setUp();
    const template = await saveDeckTemplate(actor, input(deck));
    expect((await listDeckTemplates(actor)).find((t) => t.id === template)).toMatchObject({ made: true, slides: 5 });
    const { id, notes } = await makeDeckFromTemplate(actor, { template, fills: [[revenue.id], [average.id]] });
    expect(notes).toEqual([]);
    const row = (await db().from("decks").select("made, document").eq("id", id).single().throwOnError()).data as { made: boolean; document: DeckDescription };
    expect(row.made).toBe(true);
    expect(row.document.slides.map((s) => [s.type, s.metrics])).toEqual([["cover", []], ["chart", [revenue.id]], ["driver-tree", [average.id, revenue.id, orders.id]], ["questions", []], ["about", []]]);
    expect(row.document.slides[3].answers).toEqual([{ question: "What changed?", text: "", writtenOn: null }]);
  });
});
