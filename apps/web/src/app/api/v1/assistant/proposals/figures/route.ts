// /api/v1/assistant/proposals/figures (spec 0134, ticket #3602; GLOSSARY: Assistant Proposal). POST: checks a Figures Message and answers the words to read back and a confirm id. It sends nothing.
import { proposeFigures } from "@ziffr/core/assistant-figures";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantProposal, ProposeFigures } from "../../../schemas";

/** Prepares it to read back. */
export const POST = keyRoute("figures:send", async (actor, req) => {
  const input = ProposeFigures.parse(await jsonBody(req));
  return refusals(async () => json(AssistantProposal.parse(await proposeFigures(actor, input)), 201));
});
