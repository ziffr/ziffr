// What the Teams app says about itself, so a private chat is not met with silence (ticket #2169, spec 0076; GLOSSARY:
// Connector, Quick add): where its organisation is not connected, where it does not know the account, and to a greeting
// or a call for help from an account it knows.
// Security: the body of a request is not signed, so these words name no Workspace, person or number. They go only to
// the private chat the activity came from, at the service address the token names (sendTeams), and at most
// TEAMS_EXPLAINS_PER_HOUR times to one chat, whoever the body says wrote. Nothing is sent for a Practice Workspace or
// to a person messages are held back from.
import { createHash } from "node:crypto";
import { db } from "./db";
import { heldBack } from "./practice";
import type { TeamsLink } from "./teams-capture";
import { teamsTenantOf } from "./teams-confirm";
import type { TeamsRequest } from "./teams-inbound";
import { sendTeams, teamsWords, type TeamsFrom } from "./teams-say";
import { sendingHeldBack } from "./user-block";
import { quickAddOf } from "./workspace-settings";

/** How often an hour one chat is told what the app is. */
export const TEAMS_EXPLAINS_PER_HOUR = 3;

/** What the app says while no Workspace is connected to the organisation. */
export const TEAMS_EXPLAIN_NOT_CONNECTED = "Hello! This Teams organisation is not connected to Ziffr yet. An Owner or Admin can connect it in Ziffr, under Connectors.";

/** What the app says to an account it does not know. */
export const TEAMS_EXPLAIN_UNKNOWN = "Hello! I don’t know yet who you are in Ziffr. In Ziffr, open Connectors, choose “Link my Teams account” and send me the message shown there. If you only have a personal form link, the same button is on that form.";

/** What the app says it does, to a person who is only asked. */
export const TEAMS_EXPLAIN_ASKS = "Hello! I ask you for your numbers here, and you answer on the card.";

/** What the app says it does, to a person who may also send a value unasked. */
export const TEAMS_EXPLAIN_TAKES = `${TEAMS_EXPLAIN_ASKS} You can also send me a value without being asked, such as “Orders 128”.`;

// Only a whole message of these words: one with a number or a name in it may be a value, and goes on as one.
const GREETING = /^\/?(?:(?:hi|hello|hey|hallo|moin|good (?:morning|afternoon|evening))(?:[\s,]+(?:there|ziffr))?[\s,!.]*)?(?:(?:help(?: me)?|start|\?|(?:how can you|can you) help(?: me)?|what can you do|what do you do|who are you|how does (?:this|it) work)[\s!.?]*)?$/i;

/** Whether a message is only a greeting or a call for help. */
export const isTeamsGreeting = (text: string): boolean => text !== "" && text.length <= 80 && GREETING.test(text);

/** Marks this claimed activity as one explanation to its chat, and says whether the chat may still have it. The mark is
 * made before counting, so messages sent at once cannot all pass; one over the limit is taken back, so that writing on
 * does not lengthen the wait. */
async function mayExplain(activityKey: string, conversationId: string): Promise<boolean> {
  const chat = createHash("sha256").update(JSON.stringify(["explain", conversationId])).digest("hex");
  const mark = async (value: string | null) => {
    const { error } = await db().from("teams_activities").update({ account_key: value }).eq("activity_key", activityKey);
    if (error) throw new Error("The Teams activity could not be counted.");
  };
  await mark(chat);
  const { count, error } = await db().from("teams_activities").select("activity_key", { count: "exact", head: true })
    .eq("account_key", chat).gt("received_at", new Date(Date.now() - 3_600_000).toISOString());
  if (!error && count !== null && count <= TEAMS_EXPLAINS_PER_HOUR) return true;
  await mark(null);
  return false;
}

/** Answers an account nobody is linked to: the organisation is not connected, or the account is not known. Nothing
 * where every Workspace connected to the organisation holds messages back. */
export async function explainTeamsToStranger(request: TeamsRequest, from: TeamsFrom, activityKey: string): Promise<void> {
  const { data, error } = await db().from("teams_connections").select("workspace_id").eq("tenant_id", from.tenantId).limit(100);
  if (error) throw new Error("The Teams connection could not be read.");
  let words = TEAMS_EXPLAIN_NOT_CONNECTED;
  if (data.length) {
    const held = await Promise.all(data.map((c) => heldBack(c.workspace_id as string, "teams")));
    if (held.every(Boolean)) return;
    words = TEAMS_EXPLAIN_UNKNOWN;
  }
  if (await mayExplain(activityKey, from.conversationId)) await sendTeams(request, from.conversationId, teamsWords(words));
}

/** Answers a linked account's greeting or call for help with what the app does, while one of its Workspaces sends. */
export async function explainTeamsToPerson(request: TeamsRequest, from: TeamsFrom, activityKey: string, links: TeamsLink[]): Promise<void> {
  let sends = false;
  let takes = false;
  for (const l of links) {
    if ((await teamsTenantOf(l.workspace_id)) !== from.tenantId) continue;
    if ((await heldBack(l.workspace_id, "teams", { recipientId: l.person_id })) || (await sendingHeldBack(l.workspace_id, l.person_id))) continue;
    sends = true;
    takes ||= await quickAddOf(l.workspace_id);
  }
  if (sends && (await mayExplain(activityKey, from.conversationId))) await sendTeams(request, from.conversationId, teamsWords(takes ? TEAMS_EXPLAIN_TAKES : TEAMS_EXPLAIN_ASKS));
}
