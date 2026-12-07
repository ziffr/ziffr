// The demo's deck is one Ziffr makes (spec 0069; GLOSSARY: Deck, Deck Description, Demo Mode, Demo Reset): after a Demo
// Reset, "Board update" is a `ziffr.deck/1` description, not a document of the old slide editor, which an Installation
// without that editor's licence key cannot show. Its owner reads and draws it through the same core functions the deck
// page, the presentation and the PowerPoint download use.
import { checkDeckDescription } from "@ziffr/pack/deck-description";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { drawDeck } from "./deck-drawing/draw-deck";
import { DEMO_WORKSPACE_ID } from "./team";
import { themeFor } from "./themes";

const sara: Actor = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" };
let deck: { id: number; name: string; document: unknown; made: boolean };

beforeAll(async () => {
  const { error } = await db().rpc("demo_reset", { min_gap: "0 seconds" });
  expect(error).toBeNull();
  const { data } = await db().from("decks").select("id, name, document, made").eq("workspace_id", DEMO_WORKSPACE_ID).eq("owner_id", "sara").like("name", "Board update, %").single().throwOnError();
  deck = data as typeof deck;
}, 120_000);

describe("the demo's Board update deck", () => {
  it("is a deck Ziffr made, whose description passes the format's check", () => {
    expect(deck.made).toBe(true);
    const checked = checkDeckDescription(deck.document);
    expect(checked.ok ? [] : checked.problems).toEqual([]);
  });

  it("tells the same story: cover, revenue and cost, margin, orders, customers, about", async () => {
    const { data: metrics } = await db().from("metrics").select("id, slug").eq("workspace_id", DEMO_WORKSPACE_ID).throwOnError();
    const slug = new Map((metrics ?? []).map((m) => [m.id as number, m.slug as string]));
    const slides = (deck.document as { slides: { type: string; metrics: number[] }[] }).slides;
    expect(slides.map((s) => [s.type, s.metrics.map((id) => slug.get(id))])).toEqual([
      ["cover", []],
      ["chart", ["revenue", "cost"]],
      ["chart", ["margin"]],
      ["chart", ["orders", "average-order-value"]],
      ["chart", ["support-tickets", "return-rate"]],
      ["about", []],
    ]);
  });

  it("reads and draws whole for its owner, with every slide and its numbers", async () => {
    const read = await readDeck(sara, deck.id);
    expect(read.leftOut).toBe(0);
    expect(read.deck.description.slides).toHaveLength(6);
    for (const m of read.data.metrics) expect(read.data.series[m.slug]?.length ?? 0).toBeGreaterThan(0);
    const theme = themeFor(read.data.themes, read.deck.themeId)!;
    expect(theme).toBeTruthy();
    const drawing = drawDeck({
      name: read.deck.name, design: read.deck.description.design, emphasis: read.deck.description.emphasis,
      slides: read.deck.description.slides, data: read.data, theme: { tokens: theme.tokens, slides: theme.slides },
      period: "", date: "7 December 2026", today: new Date().toISOString().slice(0, 10),
    });
    expect(new Set(drawing.slides.map((s) => s.id))).toEqual(new Set(["sl_cover", "sl_money", "sl_margin", "sl_orders", "sl_customers", "sl_about"]));
  });
});
