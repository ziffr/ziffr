// /api/v1/decks (tickets #2732, #3809; GLOSSARY: Deck). GET: the decks Ziffr made that the key's creator may open, a page at a
// time (scope decks:read). POST: make one from a dashboard, widget, Snapshot, deck or Deck Template (scope decks:write); it
// belongs to the creator alone.
import { createDeckWithKey } from "@ziffr/core/api-deck-write";
import { listDecksWithKey } from "@ziffr/core/api-decks";
import { json, jsonBody, keyRoute, query, toCursor, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { CreateDeck, DeckList, DeckMade, pageQuery } from "../schemas";

/** Lists the decks. */
export const GET = keyRoute("decks:read", async (actor, req) => {
  const { limit, cursor } = pageQuery.parse(query(req));
  const page = await listDecksWithKey(actor, { after: cursor, limit });
  return json(DeckList.parse({ items: page.items.map(({ path, ...d }) => ({ ...d, url: new URL(path, req.url).toString() })), next: toCursor(page.next) }));
});

/** Makes a deck. */
export const POST = wordedRoute("decks:write", async (actor, req) => {
  const input = CreateDeck.parse(await jsonBody(req));
  return build(actor, req, "create", "create_deck", input, async () => {
    const made = await createDeckWithKey(actor, input);
    return { status: 201, body: DeckMade.parse({ ...made, url: new URL(`/decks/${made.id}`, req.url).toString() }) };
  });
});
