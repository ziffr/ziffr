// /api/v1/assistant/confirm (spec 0134; GLOSSARY: Assistant Proposal). POST: the person's spoken yes, as the assistant reports it, for
// one change this same connection proposed. Takes the confirm id and nothing else.
import { confirmAssistantProposal } from "@ziffr/core/assistant-proposals";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantConfirmed, ConfirmProposal } from "../../schemas";

/** Makes the proposed change, or holds it where it goes to an outside address. The core asks for the permission. */
export const POST = keyRoute(null, async (actor, req) => {
  const { id } = ConfirmProposal.parse(await jsonBody(req));
  return refusals(async () => json(AssistantConfirmed.parse(await confirmAssistantProposal(actor, id))));
});
