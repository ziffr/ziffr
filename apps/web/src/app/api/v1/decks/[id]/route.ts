// /api/v1/decks/{id} (ticket #2732; GLOSSARY: Deck, Slide). GET: the words and current numbers of one deck's slides
// (scope decks:read), cut as the key's creator's own PowerPoint file is. PATCH and DELETE: change or delete it (scope
// decks:write); a deck others can see is refused to an assistant and needs shares:write from a program.
import { changeDeckWithKey, deleteDeckWithKey } from "@ziffr/core/api-deck-write";
import { json, jsonBody, keyRoute, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { deckAnswer, deckWords } from "@/lib/api-decks";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiDeck, ChangeDeck, DeckChanged, idParam, Removed } from "../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Describes one deck. */
export const GET = keyRoute("decks:read", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  return deckAnswer(async () => json(ApiDeck.parse(await deckWords(actor, req, id))));
});

/** Changes a deck. */
export const PATCH = wordedRoute("decks:write", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const input = ChangeDeck.parse(await jsonBody(req));
  return build(actor, req, "change", "change_deck", input, async () => ({ status: 200, body: DeckChanged.parse(await changeDeckWithKey(actor, id, input, { assistant: calledFromMcp() })) }));
});

/** Deletes a deck. */
export const DELETE = wordedRoute("decks:write", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  return build(actor, req, "change", "delete_deck", { id }, async () => {
    await deleteDeckWithKey(actor, id, { assistant: calledFromMcp() });
    return { status: 200, body: Removed.parse({ id, removed: true }) };
  });
});
