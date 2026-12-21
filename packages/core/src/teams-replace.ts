// Changing a card Ziffr sent to Microsoft Teams (spec 0076, ticket #1511; GLOSSARY: Delivery, Connection): once it was
// answered, here or on another way, it shows what was recorded and holds no field or button any more.
import { db } from "./db";
import { heldBack } from "./practice";
import { teamsAppNow, updateTeamsActivity, TeamsError } from "./teams-api";
import { teamsAnsweredCard } from "./teams-card";
import { teamsTenantOf } from "./teams-confirm";
import { sendingHeldBack } from "./user-block";

/** A sent Teams Delivery as far as changing its card needs it. */
export type SentTeamsCard = { id: number; recipient_id: string; provider_id: string | null };

/** Replaces a sent card by `text`, and says whether it did. Only in the private chat of the account the card went to,
 * while that account is still the person's link in the Workspace and the Workspace sends to them. `serviceUrl` is the
 * address a request's token named; without one, the address kept from an earlier such request. A failure changes
 * nothing about any answer: the old card stays. */
export async function replaceTeamsCard(workspaceId: string, d: SentTeamsCard, text: string, serviceUrl?: string): Promise<boolean> {
  try {
    const app = await teamsAppNow();
    const tenant = app && d.provider_id ? await teamsTenantOf(workspaceId) : null;
    if (!app || !tenant || !d.provider_id) return false;
    const { data: sent } = await db().from("teams_sends").select("recipient_key").eq("delivery_id", d.id).eq("workspace_id", workspaceId).order("id", { ascending: false }).limit(1).maybeSingle();
    const { data: link } = await db().from("teams_links").select("tenant_id, teams_user_id, conversation_id, service_url").eq("workspace_id", workspaceId).eq("person_id", d.recipient_id).eq("tenant_id", tenant).maybeSingle();
    const destination = link ? `${link.tenant_id}:${link.teams_user_id}` : "";
    if (!link || sent?.recipient_key !== destination) return false;
    if ((await heldBack(workspaceId, "teams", { recipientId: d.recipient_id, destination })) || (await sendingHeldBack(workspaceId, d.recipient_id))) return false;
    await updateTeamsActivity(app, { serviceUrl: serviceUrl ?? (link.service_url as string), conversationId: link.conversation_id as string, activityId: d.provider_id }, teamsAnsweredCard(text));
    return true;
  } catch (e) {
    console.error(`Teams: a card could not be changed (${e instanceof TeamsError ? e.code : "error"})`);
    return false;
  }
}
