// What the Teams app says about itself, so a private chat is not met with silence (tickets #2169, #2170, spec 0076;
// GLOSSARY: Connector, Quick add): when it is added, where its organisation is not connected, where it does not know the
// account, and to a greeting or a call for help.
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
export const TEAMS_EXPLAIN_UNKNOWN = "Hello! I don’t know yet who you are in Ziffr. In Ziffr, open Connectors and, under Microsoft Teams, choose “Open Teams and send”. If you only have a personal form link, choose “Link my Teams account” on that form.";

/** The greeting: what the app can and cannot do. `takes` says a value may be sent unasked. */
export const teamsGreeting = (takes: boolean): string => [
  "Hi, I’m Ziffr. I collect your numbers. I’m not a chat assistant.",
  "I can:",
  "• ask you for a number and record your answer",
  ...(takes ? ["• record one you send me, like Orders 128"] : []),
  "• send you reminders, questions and tasks",
  "I can’t answer questions about your numbers. For that, open Ziffr, or connect Claude or ChatGPT to it.",
].join("\n");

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

/** The Workspaces an organisation is connected to that send by Teams; null when it is connected to none. */
async function sendingFor(tenantId: string): Promise<string[] | null> {
  const { data, error } = await db().from("teams_connections").select("workspace_id").eq("tenant_id", tenantId).limit(100);
  if (error) throw new Error("The Teams connection could not be read.");
  if (!data.length) return null;
  const ids = data.map((c) => c.workspace_id as string);
  const held = await Promise.all(ids.map((id) => heldBack(id, "teams")));
  return ids.filter((_, i) => !held[i]);
}

/** Greets a chat the app was just added to. Nothing where every connected Workspace holds messages back. */
export async function greetTeamsInstall(request: TeamsRequest, from: TeamsFrom, activityKey: string): Promise<void> {
  const sending = await sendingFor(from.tenantId);
  if (sending && !sending.length) return;
  const takes = !sending || (await Promise.all(sending.map(quickAddOf))).some(Boolean);
  if (await mayExplain(activityKey, from.conversationId)) await sendTeams(request, from.conversationId, teamsWords(teamsGreeting(takes)));
}

/** Answers an account nobody is linked to: the organisation is not connected, or the account is not known; a call for
 * help gets the greeting first. Nothing where every Workspace connected to the organisation holds messages back. */
export async function explainTeamsToStranger(request: TeamsRequest, from: TeamsFrom, activityKey: string, text = ""): Promise<void> {
  const sending = await sendingFor(from.tenantId);
  if (sending && !sending.length) return;
  const next = sending ? TEAMS_EXPLAIN_UNKNOWN : TEAMS_EXPLAIN_NOT_CONNECTED;
  const words = isTeamsGreeting(text) && /help/i.test(text) ? `${teamsGreeting(true)}\n\n${next}` : next;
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
  if (sends && (await mayExplain(activityKey, from.conversationId))) await sendTeams(request, from.conversationId, teamsWords(teamsGreeting(takes)));
}
