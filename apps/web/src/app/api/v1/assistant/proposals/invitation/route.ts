// /api/v1/assistant/proposals/invitation (spec 0134, ticket #3601; GLOSSARY: Assistant Proposal). POST: checks an invitation and
// answers the words to read back and a confirm id. It invites nobody and sends nothing.
import { proposeInvitation } from "@ziffr/core/assistant-invitation";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantProposal, ProposeInvitation } from "../../../schemas";

/** Prepares an invitation to read back. */
export const POST = keyRoute("people:invite", async (actor, req) => {
  const input = ProposeInvitation.parse(await jsonBody(req));
  return refusals(async () => json(AssistantProposal.parse(await proposeInvitation(actor, input)), 201));
});
