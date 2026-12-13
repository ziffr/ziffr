// /api/v1/decks/{id}/file?format=powerpoint (ticket #2732; GLOSSARY: Deck, Audit Log). GET: the deck as a PowerPoint
// file, base64 inside the answer (scope decks:read), so there is no address that hands it out without a key. The format
// is asked for by name: there is no default, and PDF is not made yet. Nothing is sent to anyone.
import { apiError, json, keyRoute, query } from "@/lib/api";
import { deckAnswer, deckPowerPoint } from "@/lib/api-decks";
import { ApiDeckFile, deckFileQuery, idParam } from "../../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Hands over one deck's file. */
export const GET = keyRoute("decks:read", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const { format } = deckFileQuery.parse(query(req));
  if (format === "pdf") return apiError("unprocessable", "PDF is not available yet. Ask for format=powerpoint, or download the PDF in Ziffr.");
  return deckAnswer(async () => json(ApiDeckFile.parse(await deckPowerPoint(actor, id))));
});
