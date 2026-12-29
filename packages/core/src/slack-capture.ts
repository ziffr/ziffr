// Values sent to the Slack app without being asked (spec 0077, "Capture" and "Ways in", ticket #1552; GLOSSARY: Quick
// add, Connector, Kept Message): a person's own message in their direct message with the app, outside a thread, goes to
// the capture operation, and the app answers each value with what became of it, an Undo button, buttons to choose
// with, or the offer of a new Metric where it matches none. Which events and presses come here is settled in slack-inbound.ts, after Slack's signature, the connected Slack
// workspace and the once-only claim; replies in a thread are not taken here.
// The sender is proven as for a reply, by the Slack user Slack names, and the match must still hold (slackSenderOf);
// a button proves its presser again. A connected Slack workspace belongs to one Ziffr Workspace, so there is no guess.
// Visibility: the answers and their buttons are those of every chat way in (capture-chat.ts), which names only what
// this person may be told, and goes only to the direct message of the one who wrote or pressed. A button gives no
// right: what a press carries is untrusted and is checked again against the acting person.
import type { Actor } from "./actor";
import { captureValue } from "./capture";
import { CAPTURE_FAILED, CAPTURE_LIMITED, captureBarred, captureReplies, captureWent, pressKept, pressUndo, readCapturePress, type CaptureReply, smallTalkReply } from "./capture-chat";
import type { AskProposal } from "./ask-chat";
import { isProposalPress, pressProposal, proposalButtons, proposalNotSetUp, readProposalPress, showChatProposal } from "./chat-proposal-press";
import { answerUnasked, forgetAmong } from "./chat-route";
import { cancelWaitingAmong } from "./chat-waiting-cancel";
import { awayAmong, pressAway } from "./chat-away";
import { languageOf, routeWords } from "./chat-router";
import { takeCaptureTurn } from "./capture-limit";
import { chatWorkspaceAnswer, chooseWorkspaceHint, chosenChatWorkspace, inWorkspace, ofOnePerson } from "./chat-workspace-command";
import { slackEscape } from "./connectors/slack";
import { roundupBlocks } from "./slack-roundup-blocks";
import { claimKeptMessage, discardKeptMessage, listKeptMessages } from "./kept-messages";
import { mayAnswer } from "./practice";
import { callSlack, SlackError } from "./slack-api";
import type { SlackBot } from "./slack-connection";
import { senderWorkspaceOf, slackSenderOf } from "./slack-people";
import { slackIdentityOf } from "./slack-identity";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspaceNameValue } from "./workspace-name-value";
import { quickAddOf } from "./workspace-settings";
import { getMetrics } from "./workspace-data";

/** What became of a message or press taken here. */
export type SlackCaptureOutcome = "captured" | "asked" | "undone" | "limited" | "hint" | "refused" | "expired" | "wrong_user" | "ignored";

/** The action ids of these buttons begin so; each button of a message needs an id of its own. */
const ACTION = "ziffr_capture_";

/** Whether a button press is one of this module's. */
export const isSlackCapturePress = (actionId: string) => actionId.startsWith(ACTION);

// Plain text, which Slack formats in no way: a Metric's name or the sender's words cannot mention anyone.
/** The most a Slack message carries here (a block's text and the plain text beside it); a proposal longer than this is not shown. */
const SLACK_ROOM = 3000;
const words = (text: string) => ({ type: "section", text: { type: "plain_text", text: text.slice(0, 3000), emoji: false } });

/** Says something in the person's direct message, outside any thread, with buttons below it. A lost answer fails
 * nothing. */
async function say(bot: SlackBot, channel: string, user: string, reply: CaptureReply): Promise<void> {
  await post(bot, channel, user, reply);
}

/** The same, and the `ts` Slack gave the message (null where nothing was sent): a Chat Proposal is tied to the message that holds its buttons. */
async function post(bot: SlackBot, channel: string, user: string, reply: CaptureReply): Promise<string | null> {
  try {
    if (!(await mayAnswer(bot.workspaceId, "slack", `${bot.teamId}:${user}`))) return null;
    const elements: Record<string, unknown>[] = reply.buttons.map((b, i) => ({ type: "button", action_id: `${ACTION}${i}`, text: { type: "plain_text", text: b.label.slice(0, 75) }, value: b.data }));
    // A link button opens a page in Ziffr; it carries no data and a press of it changes nothing (Slack only opens the address).
    if (reply.link && /^https:\/\//.test(reply.link.url)) elements.push({ type: "button", action_id: "ziffr_open_link", text: { type: "plain_text", text: reply.link.label.slice(0, 75) }, url: reply.link.url.slice(0, 3000) });
    const identity = await slackIdentityOf(bot.workspaceId, bot.scopes);
    const send = (body: Record<string, unknown>[]) => callSlack("chat.postMessage", {
      channel, ...identity,
      text: slackEscape(reply.text).slice(0, 3000),
      blocks: [...body, ...(elements.length ? [{ type: "actions", block_id: "ziffr", elements }] : [])],
      unfurl_links: false, unfurl_media: false,
    }, bot.token);
    const plain = [words(reply.text)];
    const rich = reply.rich?.kind === "roundup" ? roundupBlocks(reply.rich.roundup, reply.rich.language, reply.rich.site) : null;
    // Slack refuses the whole message over one bad block, so the person would get nothing: send the plain text then.
    // Only on that refusal: after a timeout the first message may have arrived.
    const sent = await send(rich ?? plain).catch((error) => {
      if (rich && error instanceof SlackError && error.code === "invalid_blocks") return send(plain);
      throw error;
    });
    return typeof sent.ts === "string" && /^\d{1,12}\.\d{1,9}$/.test(sent.ts) ? sent.ts : null;
  } catch {
    // The message itself was handled.
    return null;
  }
}

const plainly = (text: string): CaptureReply => ({ text, buttons: [] });

/** The people this Slack user stands for in the Workspaces that use this Slack team, one for each Workspace they are
 * linked in now (slackSenderOf proves each again). Only where the bot serves several Workspaces; else empty. */
async function sendersAmong(bot: SlackBot, user: string): Promise<Actor[]> {
  const ids = bot.workspaceIds ?? [bot.workspaceId];
  if (ids.length < 2) return [];
  const found = await Promise.all(ids.filter((id) => id !== DEMO_WORKSPACE_ID).map((id) => slackSenderOf(id, bot.teamId, user)));
  return ofOnePerson(found.filter((a): a is Actor => a !== null));
}

/** Cancels the waiting change of this Slack user in every Workspace of the Slack team they are linked in, for any inbound turn (a thread
 * reply, a button press), before anything else answers it. Never throws; a plain yes cancels nothing. */
export async function cancelWaitingSlack(bot: SlackBot, user: string, text: string): Promise<void> {
  const ids = (bot.workspaceIds ?? [bot.workspaceId]).filter((id) => id !== DEMO_WORKSPACE_ID);
  const found = await Promise.all(ids.map((id) => slackSenderOf(id, bot.teamId, user).catch(() => null)));
  await cancelWaitingAmong(found.filter((a): a is Actor => a !== null), "slack", text).catch(() => undefined);
}

/** Of the proven senders, those whose Workspace takes values unasked (Quick add on). */
async function quickAddOpen(among: Actor[]): Promise<Actor[]> {
  const on = await Promise.all(among.map((a) => quickAddOf(a.workspaceId)));
  return among.filter((_, i) => on[i]);
}

/** The place the chat Workspace choice is kept for: this Slack team, within the Workspaces proven for the person. */
const slackPlace = (bot: SlackBot, open: Actor[]) => ({ app: "slack", teamKey: bot.teamId, within: open.map((a) => a.workspaceId) }) as const;

/** Where a value sent without being asked goes (spec 0112, section e): the one Workspace the Slack user is linked in, or
 * where they are linked in several the one they chose with /workspace and may still use. Never guessed: with none chosen
 * (`several`) nothing is recorded and the person is told how to choose. `name` is set only where a choice decided it, so
 * the answers can say where the value went. Null where no Workspace that takes values unasked fits. */
async function unaskedWorkspace(bot: SlackBot, user: string): Promise<{ ws: string; name: string | null } | "several" | null> {
  const ws = await senderWorkspaceOf(bot, user);
  if (ws) return { ws, name: null };
  const among = await sendersAmong(bot, user);
  // A link left over from a Workspace the person has since left proves nothing: one that still holds is the only one.
  if (among.length === 1) return { ws: among[0].workspaceId, name: null };
  if (among.length < 2) return null;
  const open = await quickAddOpen(among);
  if (open.length < 2) return null;
  const chosen = await chosenChatWorkspace(open[0], slackPlace(bot, open));
  return chosen ? { ws: chosen.id, name: chosen.name } : "several";
}

/** A person's own message in the direct message, outside a thread. Null where this Slack user may send nothing so
 * (not matched to anyone here now, the demo, or Quick add off), so the app answers as to any other message. */
export async function takeUnaskedSlack(
  bot: SlackBot, input: { user: string; channel: string; text: string; /** The `ts` of the person's own message, which a Chat Proposal is tied to. */ messageTs?: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects,
): Promise<SlackCaptureOutcome | null> {
  const { user, channel, text, quiet } = input;
  if (bot.workspaceId === DEMO_WORKSPACE_ID) return null;
  // The word `workspace` (Slack swallows a slash typed in a message): read before anything is routed or recorded, only
  // for a person proven in several Workspaces here; the answer names only those and goes to them alone.
  // The router (chat-router.ts) reads the words, as for Teams.
  // Resolved as the away and forget branches do, so the cancel reaches the same actors they do.
  const earlyProven = await senderWorkspaceOf(bot, user);
  await cancelWaitingAmong(earlyProven ? [await slackSenderOf(earlyProven, bot.teamId, user)].filter((x): x is Actor => x !== null) : await sendersAmong(bot, user), "slack", text);
  const routedWords = routeWords("slack", text, false);
  const command = routedWords.step === 2 && routedWords.command === "workspace" ? routedWords : null;
  if (command && !(await senderWorkspaceOf(bot, user))) {
    const open = await quickAddOpen(await sendersAmong(bot, user));
    if (open.length > 1) {
      // Counted like any other turn, before anything is switched: a refused command changes no choice.
      if (!(await takeCaptureTurn(open[0], "slack"))) {
        if (!(await quiet())) await say({ ...bot, workspaceId: open[0].workspaceId }, channel, user, plainly(CAPTURE_LIMITED));
        return "limited";
      }
      const answered = await chatWorkspaceAnswer(open[0], slackPlace(bot, open), command.argument);
      if (!(await quiet())) await say({ ...bot, workspaceId: open[0].workspaceId }, channel, user, plainly(answered.text));
      return "asked";
    }
  }
  // "Forget this" comes before the Workspace choice and the Quick add and turn gates, for every Workspace the person is proven in here: no model, not counted, always possible (spec 0128).
  if (routedWords.step === 2 && routedWords.command === "forget") {
    const proven = await senderWorkspaceOf(bot, user);
    const mine = proven ? [await slackSenderOf(proven, bot.teamId, user)].filter((x): x is Actor => x !== null) : await sendersAmong(bot, user);
    const forgot = await forgetAmong(mine, "slack", text);
    if (forgot) {
      if (forgot.replies) for (const reply of forgot.replies) await say({ ...bot, workspaceId: mine[0].workspaceId }, channel, user, reply);
      return "asked";
    }
  }
  // Away (chat-away.ts), before the Workspace choice and Quick add: it is one for the person.
  const proven = await senderWorkspaceOf(bot, user);
  const theirs = proven ? [await slackSenderOf(proven, bot.teamId, user)].filter((x): x is Actor => x !== null) : await sendersAmong(bot, user);
  const away = await awayAmong(theirs, "slack", `${bot.teamId}:${user}`, text);
  if (away) {
    if (away.replies) for (const reply of away.replies) await say({ ...bot, workspaceId: away.actor.workspaceId }, channel, user, reply);
    return "asked";
  }
  const where = await unaskedWorkspace(bot, user);
  if (!where) return null;
  // Thanks and greetings are no value: answered without a choice of Workspace or a capture turn.
  const talk = smallTalkReply("slack", text);
  if (where === "several") {
    // Nothing is written; neither answer names a Workspace.
    if (!(await quiet())) await say(bot, channel, user, plainly(talk ?? chooseWorkspaceHint("Reply in the thread of a request.", "slack")));
    // "hint" either way: the quiet limit (slack-inbound.ts) counts it.
    return "hint";
  }
  const ws = where.ws;
  bot = { ...bot, workspaceId: ws };
  const actor = await slackSenderOf(ws, bot.teamId, user);
  if (!actor) return null;
  const said = (reply: CaptureReply): CaptureReply => {
    if (!where.name) return reply;
    const name = workspaceNameValue(where.name);
    // The blocks are built from the Round-up and not from the text, so the Workspace's name goes into both.
    const rich = reply.rich && { ...reply.rich, roundup: { ...reply.rich.roundup, workspace: name } };
    return { ...reply, text: inWorkspace(name, reply.text), ...(rich ? { rich } : {}) };
  };
  if (!(await quickAddOf(actor.workspaceId))) return null;
  const no = await captureBarred(actor, "slack", `${bot.teamId}:${user}`);
  if (no) return no;
  if (talk) {
    if (await quiet()) return "limited";
    await say(bot, channel, user, plainly(talk));
    return "hint";
  }
  if (!(await takeCaptureTurn(actor, "slack"))) {
    if (!(await quiet())) await say(bot, channel, user, said(plainly(CAPTURE_LIMITED)));
    return "limited";
  }
  try {
    // The router decides first (spec 0119): a question is never recorded as a value.
    const routed = await answerUnasked(actor, "slack", text, async (later) => { for (const reply of later) await say(bot, channel, user, said(reply)); },
      input.messageTs ? proposalOf(actor, bot, { user, channel, sourceTs: input.messageTs, question: text, said }) : undefined);
    if (routed) {
      for (const reply of routed) await say(bot, channel, user, said(reply));
      return "asked";
    }
    const { parts } = await captureValue(actor, { message: text, source: "slack", sender: `slack:${user}` }, effects);
    for (const reply of await captureReplies(actor, text, parts)) await say(bot, channel, user, said(reply));
    return captureWent(parts) ? "captured" : "asked";
  } catch (error) {
    console.error("Slack capture:", error);
    await say(bot, channel, user, said(plainly(CAPTURE_FAILED)));
    return "refused";
  }
}

/** How a Chat Proposal is shown to this person (spec 0123): its summary with Yes and No buttons, in their direct message. */
function proposalOf(actor: Actor, bot: SlackBot, at: { user: string; channel: string; sourceTs: string; question: string; said: (r: CaptureReply) => CaptureReply }): AskProposal {
  const language = languageOf(at.question);
  return {
    source: { app: "slack", conversationId: at.channel, messageId: at.sourceTs },
    show: async (prepared) => {
      // The FINAL message (a Workspace's name goes in front when one was picked): its text is what is measured and what is posted.
      const message = at.said({ text: prepared.summary.text, buttons: proposalButtons(prepared.proposalId, prepared.summary, language) });
      await showChatProposal(actor, prepared.proposalId, { text: message.text, room: SLACK_ROOM, language, tell: (w) => post(bot, at.channel, at.user, at.said({ text: w, buttons: [] })) },
        () => post(bot, at.channel, at.user, message),
        (ts) => clear(bot, at.channel, ts, proposalNotSetUp(language)));
    },
  };
}

/** Takes the buttons away from the message pressed, once they have done their work: its own words stay, as Slack sent
 * them back with the press. */
async function clear(bot: SlackBot, channel: string, ts: string, said: string) {
  if (!said) return;
  try {
    await callSlack("chat.update", { channel, ts, text: slackEscape(said).slice(0, 3000), blocks: [words(said)] }, bot.token);
  } catch {
    // The press was taken either way.
  }
}

/** A press of a choice, Yes or Undo button, taken only from the Slack user who may send here now, and only for their own
 * value or Kept Message. `said` is the pressed message's words; `quiet` holds back notices about refusals. */
export async function pressedSlackCapture(
  bot: SlackBot, input: { user: string; channel: string; ts: string; data: string; said: string; /** What claimed this press once (a hash of Slack's trigger id). */ pressId?: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects,
): Promise<SlackCaptureOutcome> {
  const { user, channel, ts, data, said, quiet } = input;
  if (isProposalPress(data)) return pressedSlackProposal(bot, { user, channel, ts, data, said, pressId: input.pressId });
  // Only in a direct message, whose ids begin with D: never answered into a channel or group.
  const press = channel.startsWith("D") ? readCapturePress(data) : null;
  if (!press || bot.workspaceId === DEMO_WORKSPACE_ID) return "ignored";
  let ws = await senderWorkspaceOf(bot, user);
  if (!ws) {
    // Linked in several Workspaces: the button names a Metric or a Kept Message, which belongs to one of them. Only
    // that one answers; a press that fits none is refused as from the wrong user.
    for (const a of await sendersAmong(bot, user)) {
      // An Away Undo is about the person, so any of their Workspaces answers (sendersAmong is empty unless they are one).
      const mine = press.kind === "away" ? true : press.kind === "undo" ? (await getMetrics(a.workspaceId)).some((m) => m.id === press.metricId) : (await listKeptMessages(a)).some((k) => k.id === press.keptId);
      if (mine) { ws = a.workspaceId; break; }
    }
  }
  if (!ws) return "wrong_user";
  bot = { ...bot, workspaceId: ws };
  const actor: Actor | null = await slackSenderOf(ws, bot.teamId, user);
  if (!actor) return "wrong_user";
  const destination = `${bot.teamId}:${user}`;
  const notice = async (outcome: SlackCaptureOutcome, text: string) => {
    if (!(await quiet())) await say(bot, channel, user, plainly(text));
    return outcome;
  };

  if (press.kind === "away") {
    const no = await captureBarred(actor, "slack", destination);
    if (no) return no;
    const undone = await pressAway(actor, press);
    if (undone.outcome === "refused") return notice("refused", undone.notice);
    await clear(bot, channel, ts, said);
    await say(bot, channel, user, plainly(undone.said));
    return "undone";
  }

  if (press.kind === "undo") {
    const no = await captureBarred(actor, "slack", destination);
    if (no) return no;
    const undone = await pressUndo(actor, "slack", press);
    if (undone.outcome === "refused") return notice("refused", undone.notice);
    await clear(bot, channel, ts, said);
    await say(bot, channel, user, plainly(undone.said));
    return "undone";
  }

  // Only the person's own Kept Messages are looked at.
  const kept = (await listKeptMessages(actor)).find((k) => k.id === press.keptId);
  const no = await captureBarred(actor, "slack", destination);
  if (no) return no;
  if (!kept) return notice("refused", "That message is no longer kept.");
  if (press.kind === "dismiss") {
    // A Yes may be recording this message right now: then stay silent and leave it be.
    if ((await claimKeptMessage(actor, kept.id)) === "busy") return "ignored";
    await discardKeptMessage(actor, kept.id);
    await clear(bot, channel, ts, said);
    await say(bot, channel, user, plainly("Nothing was recorded."));
    return "asked";
  }
  const taken = await pressKept(actor, "slack", press, kept, `slack:${user}`, effects);
  if (!("replies" in taken)) return notice(taken.outcome, taken.notice);
  await clear(bot, channel, ts, said);
  for (const reply of taken.replies) await say(bot, channel, user, reply);
  return taken.outcome;
}

/** The press of a Chat Proposal's Yes or No in a direct message. The Actor is whoever Slack proves the presser to be (never what the
 * button says); the claim binds the press to the channel and message the proposal was shown in and to that person. A press by
 * anyone else, in another channel, on another message, or one that finds no open proposal is ignored without a word. */
async function pressedSlackProposal(bot: SlackBot, input: { user: string; channel: string; ts: string; data: string; said: string; pressId?: string }): Promise<SlackCaptureOutcome> {
  const { user, channel, ts, data, said } = input;
  const asked = channel.startsWith("D") && input.pressId && bot.workspaceId !== DEMO_WORKSPACE_ID ? readProposalPress(data) : null;
  if (!asked || !input.pressId) return "ignored";
  const ws = await senderWorkspaceOf(bot, user);
  const senders = ws ? [await slackSenderOf(ws, bot.teamId, user)].filter((a): a is Actor => a !== null) : await sendersAmong(bot, user);
  if (!senders.length) return "wrong_user";
  const answered = await pressProposal(senders, asked, { app: "slack", conversationId: channel, messageId: ts, eventId: input.pressId });
  if (!answered) return "ignored";
  const here = { ...bot, workspaceId: answered.actor.workspaceId };
  await clear(here, channel, ts, said);
  await say(here, channel, user, plainly(answered.sentence));
  return answered.ran ? "captured" : "asked";
}
