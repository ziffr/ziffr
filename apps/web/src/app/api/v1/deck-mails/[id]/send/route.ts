// /api/v1/deck-mails/{id}/send (ticket #2934, GLOSSARY: Deck Mail, Approved Address). POST: sends a Deck Mail this same key
// prepared, only when its person approved that exact address in Ziffr; for a spoken yes. Any other address is refused here
// and in the database (claim_deck_mail).
import { sendDeckMailWithKey } from "@ziffr/core/deck-mails";
import { json, keyRoute, apiError } from "@/lib/api";
import { deckMailFile } from "@/lib/api-decks";
import { deckMailAnswer } from "@/lib/api-deck-mails";
import { ApiDeckMailSent } from "../../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Sends it. 200 once handed to the mail server; 422 with the words when it may not be sent; 404 for another key's. */
export const POST = keyRoute<Ctx>("decks:send", async (actor, _req, ctx) => {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return apiError("not_found", "That was not found.");
  return deckMailAnswer(async () => json(ApiDeckMailSent.parse(await sendDeckMailWithKey(actor, id, deckMailFile))));
});
