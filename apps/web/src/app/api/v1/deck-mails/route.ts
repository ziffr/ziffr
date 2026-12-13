// /api/v1/deck-mails (ticket #2934, GLOSSARY: Deck Mail). POST: prepares a mail of a deck's PowerPoint or PDF file to one address
// for the key's creator (scopes decks:read and decks:send). Nothing is mailed. There is deliberately no route that presses
// Send for the person or approves an address: that takes their own sign-in in Ziffr.
import { prepareDeckMail } from "@ziffr/core/deck-mails";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { deckMailAnswer } from "@/lib/api-deck-mails";
import { ApiDeckMail, CreateDeckMail } from "../schemas";

/** Prepares it. 201 with it and the page where the person sends it; 422 with the words when it cannot be made. */
export const POST = keyRoute("decks:send", async (actor, req) => {
  const input = CreateDeckMail.parse(await jsonBody(req));
  return deckMailAnswer(async () => json(ApiDeckMail.parse(await prepareDeckMail(actor, input)), 201));
});
