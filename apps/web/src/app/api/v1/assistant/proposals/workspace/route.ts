// /api/v1/assistant/proposals/workspace (spec 0134, ticket #3604; GLOSSARY: Assistant Proposal, Workspace). POST: checks a new
// Workspace and answers the words to read back and a confirm id. It makes nothing.
import { proposeWorkspace } from "@ziffr/core/assistant-workspace";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantProposal, NewWorkspace } from "../../../schemas";

/** Prepares a new Workspace to read back. */
export const POST = keyRoute("workspaces:create", async (actor, req) => {
  // The time zone may be missing here: the check then answers that the person is to be asked.
  const input = NewWorkspace.partial({ timeZone: true }).parse(await jsonBody(req));
  return refusals(async () => json(AssistantProposal.parse(await proposeWorkspace(actor, input)), 201));
});
