// /api/v1/assistant/proposals/deck-mail (spec 0134, ticket #3602; GLOSSARY: Assistant Proposal). POST: checks a waiting Deck Mail to an address that is not an Approved Address and answers the words to read back and a confirm id. It sends nothing.
import { proposeDeckMail } from "@ziffr/core/assistant-figures";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantProposal, ProposeDeckMail } from "../../../schemas";

/** Prepares it to read back. */
export const POST = keyRoute("addresses:new", async (actor, req) => {
  const input = ProposeDeckMail.parse(await jsonBody(req));
  return refusals(async () => json(AssistantProposal.parse(await proposeDeckMail(actor, input)), 201));
});
