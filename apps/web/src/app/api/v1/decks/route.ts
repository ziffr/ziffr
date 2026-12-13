// /api/v1/decks (ticket #2732; GLOSSARY: Deck). GET: the decks Ziffr made that the key's creator may open, a page at a
// time (scope decks:read). Read only: a program or an assistant makes and changes no deck.
import { listDecksWithKey } from "@ziffr/core/api-decks";
import { json, keyRoute, query, toCursor } from "@/lib/api";
import { DeckList, pageQuery } from "../schemas";

/** Lists the decks. */
export const GET = keyRoute("decks:read", async (actor, req) => {
  const { limit, cursor } = pageQuery.parse(query(req));
  const page = await listDecksWithKey(actor, { after: cursor, limit });
  return json(DeckList.parse({ items: page.items.map(({ path, ...d }) => ({ ...d, url: new URL(path, req.url).toString() })), next: toCursor(page.next) }));
});
