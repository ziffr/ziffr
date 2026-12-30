// Values sent to the Teams app without being asked (spec 0077, "Capture" and "Ways in", ticket #1553; spec 0076;
// GLOSSARY: Quick add, Connection, Kept Message): a person's own message in their private chat with the app that answers
// no request goes to the capture operation, and the app answers each value with what became of it, with Undo, choices
// or the offer of a new Metric as buttons on a card. Which activities come here is settled in teams-inbound.ts, after
// the Bot Connector's token and the once-only claim, and in teams-replies.ts, which takes an answer to a request first.
// The token does not sign the body, so who the body names proves nothing about a person: a sender counts only where the
// chat is the one kept for their link, the organisation is the one their Workspace connected, and the account is theirs
// now (teamsAccountFor), as a member or a Contact. An account that could send in several Workspaces records nothing.
// Nothing is taken for the demo, a Practice Workspace or a person messages are held back from.
// Visibility: the answers and their buttons are those of every chat way in (capture-chat.ts), which names only what
// this person may be told. They go only to the proven chat, at the service address the token names; nothing goes into
// the HTTP answer. A button gives no right: what a press carries is untrusted and is checked again against the acting
// person.
import type { Actor, WorkspaceRoleName } from "./actor";
import { chatWorkspaceAnswer, chooseWorkspaceHint, chosenChatWorkspace, inWorkspace, ofOnePerson } from "./chat-workspace-command";
import { pressAmong, readCapturePress, takeAmong, type CaptureFrom, type CaptureReply } from "./capture-chat";
import { forgetAmong } from "./chat-route";
import { cancelWaitingAmong } from "./chat-waiting-cancel";
import type { AskProposal } from "./ask-chat";
import { db } from "./db";
import { isProposalPress, pressProposal, proposalButtons, proposalNotSetUp, readProposalPress, showChatProposal } from "./chat-proposal-press";
import { languageOf } from "./chat-router";
import { mayAnswer } from "./practice";
import type { SubmissionEffects } from "./submissions";
import type { TeamsEvent } from "./teams-activity";
import { teamsAppNow, TeamsError, updateTeamsActivity } from "./teams-api";
import { TEAMS_CARD_ROOM, teamsAnsweredCard, teamsCaptureCard } from "./teams-card";
import { teamsTenantOf } from "./teams-confirm";
import type { TeamsRequest } from "./teams-inbound";
import { teamsAccountFor } from "./teams-people";
import { sendTeams, sendTeamsWithId, teamsToldEnough, teamsWords, type TeamsFrom } from "./teams-say";
import { DEMO_WORKSPACE_ID } from "./team";
import { sendingHeldBack } from "./user-block";

/** A Workspace and person an account's private chat is linked to. */
export type TeamsLink = { workspace_id: string; person_id: string };

/** The links kept for this account in this very chat. */
export async function teamsLinksOf(from: TeamsFrom): Promise<TeamsLink[]> {
  const { data, error } = await db().from("teams_links").select("workspace_id, person_id")
    .eq("tenant_id", from.tenantId).eq("teams_user_id", from.userId).eq("conversation_id", from.conversationId).limit(100);
  if (error) throw new Error("The Teams links could not be read.");
  return (data ?? []) as TeamsLink[];
}

/** Cancels the waiting change of this Teams account in every Workspace it is linked in, for any inbound turn (a card or capture press,
 * a typed reply), before anything else answers it. Never throws; a plain yes cancels nothing. */
export async function cancelWaitingTeams(event: TeamsFrom, text: string): Promise<void> {
  await cancelWaitingAmong(await sendersOf(await teamsLinksOf(event), event), "teams", text).catch(() => undefined);
}

/** The people this account stands for in this chat now, one for each Workspace that may answer them. */
export async function sendersOf(links: TeamsLink[], from: TeamsFrom): Promise<Actor[]> {
  const proven = await provenOf(links, from);
  const held = await Promise.all(proven.map((a) => sendingHeldBack(a.workspaceId, a.personId)));
  return proven.filter((_, i) => !held[i]);
}

/** "Forget this" (spec 0128): erases in every Workspace the account is proven in, held back or not, before any narrowing. Nothing is said where one holds them
 * back. False where the message is not it, so it goes its usual way. */
export async function forgetTeams(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "typed" }>, links: TeamsLink[]): Promise<boolean> {
  if (!event.own) return false;
  const proven = await provenOf(links, event);
  const forgot = await forgetAmong(proven, "teams", event.text);
  if (!forgot) return false;
  if (forgot.replies) await answer(request, proven[0], event, forgot.replies);
  return true;
}

/** Every Workspace and person this account and chat are proven for, whether or not they may be answered. */
async function provenOf(links: TeamsLink[], from: TeamsFrom): Promise<Actor[]> {
  const found = await Promise.all(links.map(async ({ workspace_id: workspaceId, person_id: personId }): Promise<Actor | null> => {
    if (workspaceId === DEMO_WORKSPACE_ID || (await teamsTenantOf(workspaceId)) !== from.tenantId) return null;
    const now = await teamsAccountFor(workspaceId, personId);
    if (now.userId !== from.userId || now.tenantId !== from.tenantId || now.conversationId !== from.conversationId) return null;
    const { data, error } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
    if (error) throw new Error("The person could not be read.");
    // A Contact has no membership: the least role there is.
    return { personId, workspaceId, role: (data?.role as WorkspaceRoleName | undefined) ?? "guest" };
  }));
  return found.filter((a): a is Actor => a !== null);
}

/** How this account is named to the shared answers. */
function named(from: TeamsFrom): CaptureFrom {
  const destination = `${from.tenantId}:${from.userId}`;
  // The Practice guard compares the lowercased destination recorded at the code link (spec 0063); the sender key stays as it was.
  return { chat: "teams", destination: destination.toLowerCase(), sender: `teams:${destination}` };
}

/** Sends each answer as a message of its own, a card where it has buttons. Whether the Workspace may send is asked
 * before each one. A lost answer fails nothing. */
async function answer(request: TeamsRequest, actor: Actor, from: TeamsFrom, replies: CaptureReply[]): Promise<void> {
  for (const reply of replies) {
    if (!(await mayAnswer(actor.workspaceId, "teams", named(from).destination)) || (await sendingHeldBack(actor.workspaceId, actor.personId))) return;
    try {
      await sendTeams(request, from.conversationId, reply.buttons.length ? teamsCaptureCard(reply.text, reply.buttons) : teamsWords(reply.text));
    } catch (e) {
      console.error(`Teams: an answer to a value sent unasked could not be sent (${e instanceof TeamsError ? e.code : "error"})`);
    }
  }
}

/** How a Chat Proposal is shown to this person (spec 0123): its summary on a card with Yes and No, in their private chat. The id Teams
 * gives the card is what the press is later bound to (as its `replyToId`). */
function proposalOf(request: TeamsRequest, actor: Actor, from: TeamsFrom, sourceActivityId: string, question: string): AskProposal {
  const language = languageOf(question);
  return {
    source: { app: "teams", conversationId: from.conversationId, messageId: sourceActivityId },
    show: async (prepared) => {
      const may = async () => (await mayAnswer(actor.workspaceId, "teams", named(from).destination)) && !(await sendingHeldBack(actor.workspaceId, actor.personId));
      await showChatProposal(actor, prepared.proposalId, { text: prepared.summary.text, room: TEAMS_CARD_ROOM, language, tell: async (w) => { if (await may()) await sendTeams(request, from.conversationId, teamsWords(w)); } }, async () => {
        if (!(await may())) return null;
        return sendTeamsWithId(request, from.conversationId, teamsCaptureCard(prepared.summary.text, proposalButtons(prepared.proposalId, prepared.summary, language)));
      }, async (id) => {
        // Sent but not open: the card loses its buttons and says why.
        const app = await teamsAppNow();
        if (app) await updateTeamsActivity(app, { serviceUrl: request.serviceUrl, conversationId: from.conversationId, activityId: id }, teamsAnsweredCard(proposalNotSetUp(language)));
      });
    },
  };
}

/** A person's own message that answers no request. False where no Workspace takes it from this account in this chat,
 * so the app answers as to any other message. */
export async function takeUnaskedTeams(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "typed" }>, links: TeamsLink[], activityKey: string, effects: SubmissionEffects): Promise<boolean> {
  if (!event.own) return false;
  let senders = await sendersOf(links, event);
  // Before the Workspace is narrowed: a waiting change lapses in every Workspace of the person.
  await cancelWaitingAmong(senders, "teams", event.text);
  // An account in several Workspaces sends to the one the person chose with /workspace (spec 0112); none chosen, none guessed.
  let where: string | null = null;
  if (senders.length > 1 && ofOnePerson(senders).length) {
    const chosen = await chosenChatWorkspace(senders[0], { app: "teams", within: senders.map((a) => a.workspaceId) });
    if (chosen) { senders = senders.filter((a) => a.workspaceId === chosen.id); where = chosen.name; }
  }
  const taken = await takeAmong(senders, {
    ...named(event), text: event.text, quiet: () => teamsToldEnough(activityKey, event),
    // Only where the person's own activity has an id: the proposal is tied to it.
    ...(event.activityId ? { proposal: (actor: Actor) => proposalOf(request, actor, event, event.activityId!, event.text) } : {}),
    several: chooseWorkspaceHint("Send the value in Ziffr, or answer on a request’s card."),
    say: (actor, replies) => answer(request, actor, event, where ? replies.map((r) => ({ ...r, text: inWorkspace(where!, r.text) })) : replies),
  }, effects);
  return taken !== null;
}

/** A press of a choice, Yes or Undo button, taken only from the account and chat it is proven for, and only for that
 * person's own value or Kept Message. */
export async function pressedTeamsCapture(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "capture" }>, activityKey: string, effects: SubmissionEffects): Promise<void> {
  await cancelWaitingTeams(event, "");
  if (isProposalPress(event.data)) return pressedTeamsProposal(request, event, activityKey);
  const press = readCapturePress(event.data);
  if (!press) return;
  const senders = await sendersOf(await teamsLinksOf(event), event);
  const { actor, replies, notice } = await pressAmong(senders, press, named(event), effects);
  if (!actor) return;
  if (replies) await answer(request, actor, event, replies);
  else if (notice && !(await teamsToldEnough(activityKey, event))) await answer(request, actor, event, [{ text: notice, buttons: [] }]);
}

/** The /workspace word in the private chat: says which Workspace the next value goes to, or switches it. The Workspaces
 * offered are those this very account and chat are linked in, in the connected organisation (sendersOf); nothing else is
 * named. False where there are none, so the app answers as to any other message. */
export async function takeWorkspaceCommandTeams(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "typed" }>, links: TeamsLink[], activityKey: string, argument: string): Promise<boolean> {
  const senders = ofOnePerson(await sendersOf(links, event));
  if (!senders.length) return false;
  await cancelWaitingAmong(await sendersOf(links, event), "teams", "workspace");
  if (await teamsToldEnough(activityKey, event)) return true;
  const answered = await chatWorkspaceAnswer(senders[0], { app: "teams", within: senders.map((a) => a.workspaceId) }, argument);
  await answer(request, senders[0], event, [{ text: answered.text, buttons: [] }]);
  return true;
}

/** The press of a Chat Proposal's Yes or No. The Actor is the account Teams proved (tenant, user, conversation: sendersOf); the press
 * must carry the id of the card's activity (`replyToId`), and the claim binds it to the conversation and card the proposal was shown
 * in. Without that id nothing is confirmed. The card is then replaced by the answer, so its buttons are gone. */
async function pressedTeamsProposal(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "capture" }>, activityKey: string): Promise<void> {
  const asked = readProposalPress(event.data);
  if (!asked || !event.replyToId) return;
  const senders = await sendersOf(await teamsLinksOf(event), event);
  if (!senders.length) return;
  const answered = await pressProposal(senders, asked, { app: "teams", conversationId: event.conversationId, messageId: event.replyToId, eventId: activityKey });
  if (!answered) return;
  try {
    const app = await teamsAppNow();
    if (app) await updateTeamsActivity(app, { serviceUrl: request.serviceUrl, conversationId: event.conversationId, activityId: event.replyToId }, teamsAnsweredCard(answered.sentence));
  } catch {
    // The card could not be replaced: the answer is sent as a message instead.
    await answer(request, answered.actor, event, [{ text: answered.sentence, buttons: [] }]);
  }
}
