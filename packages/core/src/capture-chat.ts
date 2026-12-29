// What the chats that take values unasked share (spec 0077, "Capture" and "Ways in"; GLOSSARY: Quick add, Connection,
// Kept Message): the answer to each value with its Undo, its choices or the offer of a new Metric (metric-offer.ts) as
// buttons, and what a press of one does. A Connector proves who wrote or pressed, then sends what is made here
// (telegram-capture.ts, slack-capture.ts, teams-capture.ts). An account that may stand for people in several
// Workspaces is settled here too: a message that more than one could take records nothing.
// Visibility: the answer is made from the capture's outcome alone (capture-words.ts) and from the offer, which name
// only what this person may be told. A button carries ids, a date and a check of the words, never a value, a name or a
// word of the message, and gives no right: what a press carries is untrusted and is checked again against the acting
// person. A choice or a yes is offered only for a Kept Message and is taken only while that message is claimed, so
// that no value is recorded twice and one Metric is made once. Where Quick add is off, neither records nor makes
// anything; Undo still takes a value back.
import { createHash } from "node:crypto";
import { Refused, type Actor } from "./actor";
import type { AskProposal } from "./ask-chat";
import { answerUnasked, forgetAmong } from "./chat-route";
import { cancelWaitingAmong } from "./chat-waiting-cancel";
import type { ActingChat } from "./chat-waiting";
import { awayAmong, pressAway } from "./chat-away";
import type { AwayRange } from "./away";
import { candidatesOf, captureValue, capturedWords, contextOf, figuresOf, type CapturedPart } from "./capture";
import { takeCaptureTurn } from "./capture-limit";
import { helpText } from "./chat-answers";
import { languageOf, routeWords, thanksReply } from "./chat-router";
import { chatWish, howToSay } from "./chat-say";
import { captureAnswer } from "./capture-words";
import { formatExact } from "./format";
import { finishKeptMessage } from "./kept-message-finish";
import { claimKeptMessage, discardKeptMessage, listKeptMessages, type KeptMessage } from "./kept-messages";
import { acceptMetricOffer, metricOffer, NO_LONGER_OFFERED } from "./metric-offer";
import { periodLabel, periodStart, JANUARY } from "./periods";
import { mayAnswer } from "./practice";
import type { SubmissionEffects } from "./submissions";
import { trialEnded } from "./trials";
import { undoValue } from "./undo-value";
import { personBlockedIn } from "./user-block";
import { getMetrics } from "./workspace-data";
import { numberStyleOf, quickAddOf } from "./workspace-settings";

/** A chat that takes values unasked. */
export type CaptureChat = "telegram" | "slack" | "teams";

/** A choice: the Kept Message, the part's place, the Metric's id and the period's first day where chosen, and a check
 * of the part's words. At most 64 bytes, as Telegram allows. */
const CHOICE = /^k:([A-Za-z0-9_-]{22}):(\d):(\d{0,15}):(\d{8})?:([0-9a-f]{8})$/;
/** An Undo: the Metric's id, the period's first day and the recording to take back. */
const UNDO = /^u:(\d{1,15}):(\d{8}):(\d{1,15})$/;
/** A yes to a new Metric: the Kept Message, the part's place and a check of the words it was offered for. */
const CREATE = /^n:([A-Za-z0-9_-]{22}):(\d{1,2}):([0-9a-f]{8})$/;

/** A no to "Did you mean to record 42 for Revenue?": the Kept Message, which is let go, and nothing is recorded. */
const DISMISS = /^x:([A-Za-z0-9_-]{22})$/;

/** A uuid as 22 URL-safe characters, so a button's data stays short. */
export const packId = (uuid: string) => Buffer.from(uuid.replaceAll("-", ""), "hex").toString("base64url");
/** The uuid a packed id stands for, or null when it is not one. */
export const unpackId = (packed: string) => {
  const hex = Buffer.from(packed, "base64url").toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const checkOf = (words: string) => createHash("sha256").update(words).digest("hex").slice(0, 8);
const packDay = (day: string) => day.replaceAll("-", "");
const unpackDay = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;

// The Undo of an Away change (chat-away.ts): the dates it made and the ones before, "0" for none.
const AWAY = /^w:(0|\d{8}-\d{8}):(0|\d{8}-\d{8})(:de)?$/;
const unpackRange = (r: string): AwayRange => (r === "0" ? null : { starts: unpackDay(r.slice(0, 8)), ends: unpackDay(r.slice(9)) });

/** What a pressed button asks for. `metricId` is empty and `day` null where the button chooses neither. */
export type CapturePress =
  | { kind: "undo"; metricId: number; period: string; recording: number }
  | { kind: "choice"; keptId: string; part: number; metricId: string; day: string | null; check: string }
  | { kind: "create"; keptId: string; part: number; check: string }
  | { kind: "dismiss"; keptId: string }
  | { kind: "away"; now: AwayRange; before: AwayRange; language: "en" | "de" };

/** Reads what a button carries, which is untrusted: null for anything that is not exactly one of these buttons. */
export function readCapturePress(data: string): CapturePress | null {
  const away = AWAY.exec(data);
  if (away) return { kind: "away", now: unpackRange(away[1]), before: unpackRange(away[2]), language: away[3] ? "de" : "en" };
  const undo = UNDO.exec(data);
  if (undo) return { kind: "undo", metricId: Number(undo[1]), period: unpackDay(undo[2]), recording: Number(undo[3]) };
  const dismiss = DISMISS.exec(data);
  if (dismiss) return { kind: "dismiss", keptId: unpackId(dismiss[1]) };
  const create = CREATE.exec(data);
  if (create) return { kind: "create", keptId: unpackId(create[1]), part: Number(create[2]), check: create[3] };
  const choice = CHOICE.exec(data);
  if (!choice) return null;
  const [, packed, place, metricId, day, check] = choice;
  return { kind: "choice", keptId: unpackId(packed), part: Number(place), metricId, day: day ?? null, check };
}

/** The Yes and No buttons of "Did you mean to record ...?": a Yes is the ordinary choice button for the Kept Message
 * holding `words` (a Metric's name and a number, which reads as one value), so it records only through the same checks. */
export function didYouMeanButtons(keptId: string, metricId: number, words: string, labels: { yes: string; no: string }): CaptureButton[] {
  return [
    { label: labels.yes, data: `k:${packId(keptId)}:0:${metricId}::${checkOf(words)}` },
    { label: labels.no, data: `x:${packId(keptId)}` },
  ];
}

/** One button below an answer: what it says and what it carries. */
export type CaptureButton = { label: string; data: string };
/** One message of an answer. */
export type CaptureReply = { text: string; buttons: CaptureButton[]; /** A link button to a page in Ziffr, for apps that can show one (Slack); the others carry the address in the text. */ link?: { label: string; url: string };
  /** A structured form of the same answer for apps that can show one (Slack); `text` stays the plain form for the others and as the fallback. */
  rich?: { kind: "roundup"; roundup: import("./roundup").Roundup; language: "en" | "de"; site: string } };
/** What the sender chose already, as a button writes it: the Metric's id and the period's day, empty where not. */
type Chosen = { metric: string; period: string };

/** The answer about each part, a message of its own, with its buttons. `message` is what was captured; a further choice
 * keeps what was `chosen` before. */
export async function captureReplies(actor: Actor, message: string, parts: CapturedPart[], chosen: Chosen = { metric: "", period: "" }): Promise<CaptureReply[]> {
  const [metrics, style, kept] = await Promise.all([
    getMetrics(actor.workspaceId),
    numberStyleOf(actor.workspaceId),
    // Without it no choice is offered, and the answer says what to do instead.
    listKeptMessages(actor).then((all) => all.find((k) => k.message === message), () => undefined),
  ]);
  const bySlug = new Map(metrics.map((m) => [m.slug, m]));
  const format = (slug: string, value: number) => {
    const m = bySlug.get(slug);
    return m ? formatExact(m, value, style) : String(value);
  };
  // Where the words were not taken, the answer ends with the exact message to send (chat-say.ts).
  const stuck = (p: CapturedPart) => p.kind === "no_match" || p.kind === "unclear" || p.kind === "which_value" || (p.kind === "which_period" && !p.choices.length);
  const sayable = parts.some(stuck)
    ? await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]).then(([{ mine }, context]) => ({ figures: figuresOf(mine), context }), () => null)
    : null;
  return Promise.all(parts.map(async (part) => {
    const { text, choices, undo } = captureAnswer(part, format);
    const buttons: CaptureButton[] = [];
    let more = "";
    if (sayable && stuck(part)) {
      const words = part.words || message;
      // A correction is often a second sentence ("... pls correct"), so the whole message is read for what it asks.
      const say = howToSay(chatWish(message) ? message : words, sayable.figures, sayable.context, languageOf(message));
      if (say) more = `\n${say}`;
    }
    if (part.kind === "no_match" && kept) {
      // Without an offer the answer stands as it is.
      const offer = await metricOffer(actor, kept.id, part.part).catch(() => null);
      if (offer) {
        more += `\n${offer.text}`;
        buttons.push({ label: "Yes, create it", data: `n:${packId(kept.id)}:${part.part}:${checkOf(offer.words)}` });
      }
    }
    if (choices.length) {
      // Only what is kept and not sent yet can be chosen: anything else could be recorded a second time.
      if (kept && !kept.done.includes(part.part)) {
        for (const c of choices) {
          const metric = c.metric ? bySlug.get(c.metric)?.id ?? "" : chosen.metric;
          const period = c.period ? packDay(c.period) : chosen.period;
          buttons.push({ label: c.label, data: `k:${packId(kept.id)}:${part.part}:${metric}:${period}:${checkOf(part.words)}` });
        }
      } else more += "\nTo choose, send this value again on its own.";
    }
    const undone = undo ? bySlug.get(undo.metric) : undefined;
    if (undo && undone) buttons.push({ label: "Undo", data: `u:${undone.id}:${packDay(undo.period)}:${undo.recording}` });
    return { text: text + more, buttons };
  }));
}

/** Whether any part was recorded, or proposed as a Correction. */
export const captureWent = (parts: CapturedPart[]) => parts.some((p) => p.kind === "recorded" || p.kind === "proposed");

/** What the sender is told when they send more than the limit allows. */
export const CAPTURE_LIMITED = "Nothing was recorded: that was a lot at once. Try again later.";
/** What the sender is told when something failed and a value may or may not be in. */
export const CAPTURE_FAILED = "Something went wrong. Check in Ziffr whether the value is in before you send it again.";

/** Why nothing is taken from this person now, if so: as for a reply, and silently. */
export async function captureBarred(actor: Actor, chat: CaptureChat, destination: string): Promise<"expired" | "refused" | "ignored" | null> {
  if (await trialEnded(actor.workspaceId)) return "expired";
  if (await personBlockedIn(actor.personId, actor.workspaceId)) return "refused";
  // Where no answer may go, nothing is recorded: its sender could not know of it.
  return (await mayAnswer(actor.workspaceId, chat, destination)) ? null : "ignored";
}

/** Takes an Undo button's press for the Metric it names, which the caller found in the actor's Workspace: `said` is the
 * message to send once the value is taken back, `notice` why it was not. */
export async function pressUndo(actor: Actor, chat: CaptureChat, press: Extract<CapturePress, { kind: "undo" }>): Promise<{ outcome: "undone"; said: string } | { outcome: "refused"; notice: string }> {
  const metric = (await getMetrics(actor.workspaceId)).find((m) => m.id === press.metricId);
  if (!metric) return { outcome: "refused", notice: "That Metric is no longer there." };
  const { period, recording } = press;
  try {
    // Undo checks the value is this person's own latest one, and that they may still take it back.
    const result = await undoValue(actor, { metric: metric.slug, period, recording }, { type: chat });
    const style = await numberStyleOf(actor.workspaceId);
    const when = periodStart(period, metric.period, JANUARY) === period ? periodLabel(period, metric.period, JANUARY) : period;
    const now = result.empty || result.value === null || result.value === undefined ? "has no value" : `holds ${formatExact(metric, result.value, style)}`;
    return { outcome: "undone", said: `Undone: ${metric.name}, ${when} ${now} again.` };
  } catch (error) {
    if (!(error instanceof Refused)) console.error(`Undo from ${chat}:`, error);
    return { outcome: "refused", notice: error instanceof Refused ? error.message : "That could not be undone. Try again in Ziffr." };
  }
}

/** What finishing a Kept Message says when it refuses, and what a yes is refused with once the offer no longer
 * stands; anything else is told in one general sentence. */
const KEPT_REFUSALS = new Set(["That message is no longer kept.", "That message is being sent. Try again in a moment.", "That value was sent already.", NO_LONGER_OFFERED]);

/** What a choice or a yes is refused with where the Workspace has Quick add off. */
export const CAPTURE_OFF = "Nothing was recorded: sending a value without being asked is switched off.";

/** What a press on a Kept Message came to: the answers to send once it was taken, or why it was not. */
export type KeptPressed = { outcome: "captured" | "asked"; replies: CaptureReply[] } | { outcome: "refused" | "limited"; notice: string };

/** Takes the press of a choice or Yes button on one of the actor's own Kept Messages (`kept`, which the caller found
 * among them). Only the way in can know that the press, and so a yes, is theirs. */
export async function pressKept(
  actor: Actor, chat: CaptureChat, press: Extract<CapturePress, { kind: "choice" | "create" }>, kept: KeptMessage, sender: string, effects: SubmissionEffects,
): Promise<KeptPressed> {
  const refused = (notice: string) => ({ outcome: "refused" as const, notice });
  const { part, check } = press;
  // A button outlives the switch: where Quick add is off now, it does nothing.
  if (!(await quickAddOf(actor.workspaceId))) return refused(CAPTURE_OFF);
  if (kept.done.includes(part)) return refused("That value was sent already.");
  if (!(await takeCaptureTurn(actor, chat))) return { outcome: "limited", notice: "That was a lot at once. Try again later." };
  if (press.kind === "create") {
    try {
      const offer = await metricOffer(actor, kept.id, part);
      if (!offer || checkOf(offer.words) !== check) return refused(NO_LONGER_OFFERED);
      const { metric, parts } = await acceptMetricOffer(actor, { keptId: kept.id, part, words: offer.words, source: chat, sender }, effects);
      const created: CaptureReply = { text: `Created the Metric “${metric.name}”.`, buttons: [] };
      return { outcome: captureWent(parts) ? "captured" : "asked", replies: [created, ...(await captureReplies(actor, kept.message, parts))] };
    } catch (error) {
      const known = error instanceof Error && KEPT_REFUSALS.has(error.message);
      if (!known) console.error(`New Metric from ${chat}:`, error);
      return refused(known ? (error as Error).message : "Something went wrong. Check in Ziffr before you send the value again.");
    }
  }
  const { metricId, day } = press;
  const words = (await capturedWords(actor, kept.message))[part];
  if (words === undefined || checkOf(words) !== check) return refused("This message reads differently now. Send it again.");
  const metric = metricId ? (await getMetrics(actor.workspaceId)).find((m) => m.id === Number(metricId)) : undefined;
  // A Metric that is gone is refused rather than left out: the pick would mean something else without it.
  if (metricId && !metric) return refused("That Metric is no longer there.");
  try {
    const pick = { part, words, ...(metric ? { metric: metric.slug } : {}), ...(day ? { period: unpackDay(day) } : {}) };
    const { parts } = await finishKeptMessage(actor, kept.id, { source: chat, sender, pick }, effects);
    const replies = await captureReplies(actor, kept.message, parts, { metric: metricId, period: day ?? "" });
    return { outcome: captureWent(parts) ? "captured" : "asked", replies };
  } catch (error) {
    const known = error instanceof Error && KEPT_REFUSALS.has(error.message);
    if (!known) console.error(`Choice from ${chat}:`, error);
    return refused(known ? (error as Error).message : "Something went wrong. Check in Ziffr before you choose again.");
  }
}

/** The fixed answer to thanks, a greeting or a call for help, or null for anything else. None of them is a value, so it
 * takes no capture turn and needs no choice of Workspace; it names nothing of any Workspace. */
export function smallTalkReply(chat: CaptureChat, text: string): string | null {
  const routed = routeWords(chat, text, false);
  if (routed.step !== 2) return null;
  if (routed.command === "thanks") return thanksReply(languageOf(text));
  return routed.command === "greeting" || routed.command === "help" ? helpText(languageOf(text)) : null;
}

/** How a chat names an account that may stand for several people, one for each Workspace. */
export type CaptureFrom = {
  chat: CaptureChat;
  /** Where an answer would go, as practice.ts compares it. */
  destination: string;
  /** Who a recorded value names as its sender. */
  sender: string;
};

/** What became of a message taken among Workspaces, and the Workspace it was about where one was settled. */
export type CaptureTaken = { outcome: "captured" | "asked" | "limited" | "hint" | "refused" | "expired" | "ignored"; workspaceId: string | null };

/** Takes a person's own message for the one Workspace of `senders` that takes values unasked, and says each answer
 * through `say`. Null where none does. Where several do, nothing is recorded and `several` says so: which one is meant
 * would be a guess. `quiet` holds back notices about refusals. */
export async function takeAmong(
  senders: Actor[], from: CaptureFrom & { /** How a Chat Proposal is shown here, for the person it is for (spec 0123); none where the app cannot confirm. */ proposal?: (actor: Actor) => AskProposal; text: string; several: string; say: (actor: Actor, replies: CaptureReply[]) => Promise<void>; quiet: () => Promise<boolean> }, effects: SubmissionEffects,
): Promise<CaptureTaken | null> {
  const { chat, destination, sender, text, say, quiet } = from;
  // A change waiting for a plain yes lapses with any other message, before any branch (away, forget, Workspace choice, turn limit) can answer it.
  await cancelWaitingAmong(senders, chat as ActingChat, text);
  // Away (chat-away.ts) is not a value: read before Quick add, so it works with Quick add off and is never recorded.
  const away = await awayAmong(senders, chat, destination, text);
  if (away) {
    if (away.replies) await say(away.actor, away.replies);
    return { outcome: "asked", workspaceId: away.actor.workspaceId };
  }
  // "Forget this" comes before the Quick add and turn gates, in every Workspace of the person: no model, not counted, always possible (spec 0128).
  const forgot = await forgetAmong(senders, chat, text);
  if (forgot) {
    if (forgot.replies) await say(senders[0], forgot.replies);
    return { outcome: "asked", workspaceId: senders[0].workspaceId };
  }
  const on = await Promise.all(senders.map((a) => quickAddOf(a.workspaceId)));
  const open = senders.filter((_, i) => on[i]);
  if (!open.length) return null;
  const plainly = (actor: Actor, said: string) => say(actor, [{ text: said, buttons: [] }]);
  const talk = smallTalkReply(chat, text);
  if (open.length > 1) {
    if (await quiet()) return { outcome: "limited", workspaceId: null };
    for (const a of open) if (!(await mayAnswer(a.workspaceId, chat, destination))) return { outcome: "ignored", workspaceId: null };
    await plainly(open[0], talk ?? from.several);
    // "hint" also for small talk: the quiet limit of a chat app counts that outcome, so repeats end in silence.
    return { outcome: "hint", workspaceId: null };
  }
  const [actor] = open;
  const at = (outcome: CaptureTaken["outcome"]) => ({ outcome, workspaceId: actor.workspaceId });
  const no = await captureBarred(actor, chat, destination);
  if (no) return at(no);
  if (talk) {
    if (await quiet()) return at("limited");
    await plainly(actor, talk);
    return at("hint");
  }
  if (!(await takeCaptureTurn(actor, chat))) {
    if (!(await quiet())) await plainly(actor, CAPTURE_LIMITED);
    return at("limited");
  }
  try {
    // The router decides first (spec 0119): a question is never recorded as a value.
    const routed = await answerUnasked(actor, chat, text, (later) => say(actor, later), from.proposal?.(actor));
    if (routed) {
      await say(actor, routed);
      return at("asked");
    }
    const { parts } = await captureValue(actor, { message: text, source: chat, sender }, effects);
    await say(actor, await captureReplies(actor, text, parts));
    return at(captureWent(parts) ? "captured" : "asked");
  } catch (error) {
    console.error(`Capture from ${chat}:`, error);
    await plainly(actor, CAPTURE_FAILED);
    return at("refused");
  }
}

/** What a press among Workspaces came to. `replies` are the messages to send where it did its work, so the buttons
 * pressed are spent; `notice` says why it did not, where the sender may be told. */
export type CapturePressed = {
  outcome: "captured" | "asked" | "undone" | "limited" | "refused" | "expired" | "ignored" | "wrong_user";
  actor?: Actor;
  replies?: CaptureReply[];
  notice?: string;
};

/** Takes a press for whichever of `senders` it is about: the one whose Workspace holds the Metric an Undo names, or
 * whose own Kept Message a choice or yes is for. */
export async function pressAmong(senders: Actor[], press: CapturePress, from: CaptureFrom, effects: SubmissionEffects): Promise<CapturePressed> {
  const { chat, destination, sender } = from;
  if (!senders.length) return { outcome: "wrong_user" };
  if (press.kind === "away") {
    // Away is one person's: an account that stands for more than one changes nobody's (as awayAmong).
    if (new Set(senders.map((a) => a.personId)).size !== 1) return { outcome: "ignored" };
    for (const actor of senders) {
      if (await captureBarred(actor, chat, destination)) continue;
      const undone = await pressAway(actor, press);
      return undone.outcome === "refused" ? { ...undone, actor } : { outcome: "undone", actor, replies: [{ text: undone.said, buttons: [] }] };
    }
    return { outcome: "ignored" };
  }
  if (press.kind === "undo") {
    // The button names a Metric by its id, which belongs to one Workspace.
    for (const actor of senders) {
      if (!(await getMetrics(actor.workspaceId)).some((m) => m.id === press.metricId)) continue;
      const no = await captureBarred(actor, chat, destination);
      if (no) return { outcome: no, actor };
      const undone = await pressUndo(actor, chat, press);
      return undone.outcome === "refused" ? { ...undone, actor } : { outcome: "undone", actor, replies: [{ text: undone.said, buttons: [] }] };
    }
    return { outcome: "wrong_user" };
  }
  if (press.kind === "dismiss") {
    for (const actor of senders) {
      if (!(await listKeptMessages(actor)).some((k) => k.id === press.keptId)) continue;
      const no = await captureBarred(actor, chat, destination);
      if (no) return { outcome: no, actor };
      // A Yes may be recording this message right now: then stay silent and leave it be.
      if ((await claimKeptMessage(actor, press.keptId)) === "busy") return { outcome: "ignored", actor };
      await discardKeptMessage(actor, press.keptId);
      return { outcome: "asked", actor, replies: [{ text: "Nothing was recorded.", buttons: [] }] };
    }
    return { outcome: "refused", actor: senders[0], notice: "That message is no longer kept." };
  }
  for (const actor of senders) {
    // Only the person's own Kept Messages are looked at.
    const kept = (await listKeptMessages(actor)).find((k) => k.id === press.keptId);
    if (!kept) continue;
    const no = await captureBarred(actor, chat, destination);
    if (no) return { outcome: no, actor };
    return { actor, ...(await pressKept(actor, chat, press, kept, sender, effects)) };
  }
  return { outcome: "refused", actor: senders[0], notice: "That message is no longer kept." };
}
