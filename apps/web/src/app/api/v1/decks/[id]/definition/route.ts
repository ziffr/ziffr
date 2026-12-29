// /api/v1/decks/{id}/definition (ticket #3809; GLOSSARY: Deck Description, Slide). GET: the design and the slides as a change
// names them, for the deck's owner and editors (scope decks:write).
import { deckDefinitionWithKey } from "@ziffr/core/api-deck-write";
import { json, wordedRoute } from "@/lib/api";
import { ApiDeckDefinition, idParam } from "../../../schemas";

/** Describes what of a deck can be changed. */
export const GET = wordedRoute("decks:write", async (actor, _req, ctx: { params: Promise<{ id: string }> }) => json(ApiDeckDefinition.parse(await deckDefinitionWithKey(actor, idParam.parse((await ctx.params).id)))));
