// /api/v1/decks/{id} (ticket #2732; GLOSSARY: Deck, Slide). GET: the words and current numbers of one deck's slides
// (scope decks:read), cut as the key's creator's own PowerPoint file is.
import { json, keyRoute } from "@/lib/api";
import { deckAnswer, deckWords } from "@/lib/api-decks";
import { ApiDeck, idParam } from "../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Describes one deck. */
export const GET = keyRoute("decks:read", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  return deckAnswer(async () => json(ApiDeck.parse(await deckWords(actor, req, id))));
});
