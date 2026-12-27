// /api/v1/assistant/invitations (spec 0134, ticket #3601; GLOSSARY: Invitation). GET: the invitations the key's creator made, with
// whether each was accepted. Only their own, and never a link.
import { assistantInvitations } from "@ziffr/core/assistant-invitation";
import { json, keyRoute } from "@/lib/api";
import { refusals } from "@/lib/api-assistant";
import { AssistantInvitationList } from "../../schemas";

/** The creator's own invitations, newest first. */
export const GET = keyRoute("people:invite", async (actor) => refusals(async () => json(AssistantInvitationList.parse({ invitations: await assistantInvitations(actor) }))));
