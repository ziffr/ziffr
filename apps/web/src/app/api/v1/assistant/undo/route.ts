// /api/v1/assistant/undo (spec 0134; GLOSSARY: Assistant Proposal). POST: stops or takes back what this connection did after a yes in
// the last 24 hours. It only narrows access, so it needs no second step.
import { undoConfirmed } from "@ziffr/core/assistant-held";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantUndone, ConfirmProposal } from "../../schemas";

/** Undoes one confirmed change and says what stays. */
export const POST = keyRoute(null, async (actor, req) => {
  const { id } = ConfirmProposal.parse(await jsonBody(req));
  return refusals(async () => json(AssistantUndone.parse(await undoConfirmed(actor, id))));
});
