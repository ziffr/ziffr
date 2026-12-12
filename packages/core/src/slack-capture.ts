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
import { CAPTURE_FAILED, CAPTURE_LIMITED, captureBarred, captureReplies, captureWent, pressKept, pressUndo, readCapturePress, type CaptureReply } from "./capture-chat";
import { takeCaptureTurn } from "./capture-limit";
import { slackEscape } from "./connectors/slack";
import { listKeptMessages } from "./kept-messages";
import { mayAnswer } from "./practice";
import { callSlack } from "./slack-api";
import type { SlackBot } from "./slack-connection";
import { senderWorkspaceOf, slackSenderOf } from "./slack-people";
import { slackIdentityOf } from "./slack-identity";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { DEMO_WORKSPACE_ID } from "./team";
import { quickAddOf } from "./workspace-settings";

/** What became of a message or press taken here. */
export type SlackCaptureOutcome = "captured" | "asked" | "undone" | "limited" | "refused" | "expired" | "wrong_user" | "ignored";

/** The action ids of these buttons begin so; each button of a message needs an id of its own. */
const ACTION = "ziffr_capture_";

/** Whether a button press is one of this module's. */
export const isSlackCapturePress = (actionId: string) => actionId.startsWith(ACTION);

// Plain text, which Slack formats in no way: a Metric's name or the sender's words cannot mention anyone.
const words = (text: string) => ({ type: "section", text: { type: "plain_text", text: text.slice(0, 3000), emoji: false } });

/** Says something in the person's direct message, outside any thread, with buttons below it. A lost answer fails
 * nothing. */
async function say(bot: SlackBot, channel: string, user: string, reply: CaptureReply) {
  try {
    if (!(await mayAnswer(bot.workspaceId, "slack", `${bot.teamId}:${user}`))) return;
    const elements = reply.buttons.map((b, i) => ({ type: "button", action_id: `${ACTION}${i}`, text: { type: "plain_text", text: b.label.slice(0, 75) }, value: b.data }));
    await callSlack("chat.postMessage", {
      channel, ...(await slackIdentityOf(bot.workspaceId, bot.scopes)),
      text: slackEscape(reply.text).slice(0, 3000),
      blocks: [words(reply.text), ...(elements.length ? [{ type: "actions", block_id: "ziffr", elements }] : [])],
      unfurl_links: false, unfurl_media: false,
    }, bot.token);
  } catch {
    // The message itself was handled.
  }
}

const plainly = (text: string): CaptureReply => ({ text, buttons: [] });

/** A person's own message in the direct message, outside a thread. Null where this Slack user may send nothing so
 * (not matched to anyone here now, the demo, or Quick add off), so the app answers as to any other message. */
export async function takeUnaskedSlack(
  bot: SlackBot, input: { user: string; channel: string; text: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects,
): Promise<SlackCaptureOutcome | null> {
  const { user, channel, text, quiet } = input;
  if (bot.workspaceId === DEMO_WORKSPACE_ID) return null;
  const ws = await senderWorkspaceOf(bot, user);
  if (!ws) return null;
  bot = { ...bot, workspaceId: ws };
  const actor = await slackSenderOf(ws, bot.teamId, user);
  if (!actor || !(await quickAddOf(actor.workspaceId))) return null;
  const no = await captureBarred(actor, "slack", `${bot.teamId}:${user}`);
  if (no) return no;
  if (!(await takeCaptureTurn(actor, "slack"))) {
    if (!(await quiet())) await say(bot, channel, user, plainly(CAPTURE_LIMITED));
    return "limited";
  }
  try {
    const { parts } = await captureValue(actor, { message: text, source: "slack", sender: `slack:${user}` }, effects);
    for (const reply of await captureReplies(actor, text, parts)) await say(bot, channel, user, reply);
    return captureWent(parts) ? "captured" : "asked";
  } catch (error) {
    console.error("Slack capture:", error);
    await say(bot, channel, user, plainly(CAPTURE_FAILED));
    return "refused";
  }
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
  bot: SlackBot, input: { user: string; channel: string; ts: string; data: string; said: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects,
): Promise<SlackCaptureOutcome> {
  const { user, channel, ts, data, said, quiet } = input;
  // Only in a direct message, whose ids begin with D: never answered into a channel or group.
  const press = channel.startsWith("D") ? readCapturePress(data) : null;
  if (!press || bot.workspaceId === DEMO_WORKSPACE_ID) return "ignored";
  const ws = await senderWorkspaceOf(bot, user);
  if (!ws) return "wrong_user";
  bot = { ...bot, workspaceId: ws };
  const actor: Actor | null = await slackSenderOf(ws, bot.teamId, user);
  if (!actor) return "wrong_user";
  const destination = `${bot.teamId}:${user}`;
  const notice = async (outcome: SlackCaptureOutcome, text: string) => {
    if (!(await quiet())) await say(bot, channel, user, plainly(text));
    return outcome;
  };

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
  const taken = await pressKept(actor, "slack", press, kept, `slack:${user}`, effects);
  if (!("replies" in taken)) return notice(taken.outcome, taken.notice);
  await clear(bot, channel, ts, said);
  for (const reply of taken.replies) await say(bot, channel, user, reply);
  return taken.outcome;
}
