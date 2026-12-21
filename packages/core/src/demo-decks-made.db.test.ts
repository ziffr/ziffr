// Every deck of the demo is one Ziffr makes (GLOSSARY: Deck, Deck Description, Demo Mode; spec 0069): none opens with the
// old editor's notice, each reads as a description with slides to show and to present, and a Practice Workspace copy has them too.
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { checkDeckDescription } from "@ziffr/pack/deck-description";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { deckView } from "./page-data";
import { demoBackToSeed } from "./test/demo-walk";
import { DEMO_WORKSPACE_ID } from "./team";

const sara: Actor = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" };

beforeAll(async () => { await demoBackToSeed(); }, 180_000);

describe("the demo's decks", () => {
  it("come from the SQL seed as a description the checks accept, with a chart for each of the seven Metrics", async () => {
    const { data } = await db().rpc("demo_deck_description");
    const checked = checkDeckDescription(data);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.value.slides.map((s) => s.type)).toEqual(["cover", "summary", ...Array(7).fill("chart"), "table", "definitions", "about"]);
  });

  it("are all made by Ziffr, load for their owner and have slides to present", async () => {
    const { data } = await db().from("decks").select("id, made").eq("workspace_id", DEMO_WORKSPACE_ID).order("id");
    expect((data ?? []).length).toBeGreaterThan(0);
    for (const d of data ?? []) {
      expect(d.made).toBe(true);
      expect((await deckView(sara, d.id as number))?.deck.made).toBe(true);
      const read = await readDeck(sara, d.id as number);
      const types = read.deck.description.slides.map((s) => s.type);
      expect(types[0]).toBe("cover");
      expect(types.length).toBeGreaterThan(2);
      expect(read.deck.description.slides.every((s) => !s.hidden)).toBe(true);
    }
  });
});
