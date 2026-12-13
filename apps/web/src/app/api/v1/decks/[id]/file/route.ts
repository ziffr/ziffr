// /api/v1/decks/{id}/file?format=powerpoint|pdf (ticket #2732; GLOSSARY: Deck, Audit Log). GET: the deck as a file,
// base64 inside the answer (scope decks:read), so there is no address that hands it out without a key. The format is asked
// for by name: there is no default. PDF is refused where no PDF service is set up. Nothing is sent to anyone.
import { json, keyRoute, query } from "@/lib/api";
import { deckAnswer, deckPdfAnswer, deckPowerPoint } from "@/lib/api-decks";
import { ApiDeckFile, deckFileQuery, idParam } from "../../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Hands over one deck's file. */
export const GET = keyRoute("decks:read", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const { format } = deckFileQuery.parse(query(req));
  return deckAnswer(async () => json(ApiDeckFile.parse(await (format === "pdf" ? deckPdfAnswer : deckPowerPoint)(actor, id))));
});
