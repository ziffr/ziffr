// What the chats that take values unasked share (spec 0077, "Capture" and "Ways in"; GLOSSARY: Quick add, Connector,
// Kept Message): the answer to each value with its Undo or its choices as buttons, and what a press of one does. A
// Connector proves who wrote or pressed, then sends what is made here (telegram-capture.ts, slack-capture.ts).
// Visibility: the answer is made from the capture's outcome alone (capture-words.ts), which names only what this person
// may be told. A button carries ids, a date and a check of the words, never a value, a name or a word of the message,
// and gives no right: what a press carries is untrusted and is checked again against the acting person. A choice is
// offered only for a Kept Message and is taken only through finishing it, so that no value is recorded twice.
import { createHash } from "node:crypto";
import { Refused, type Actor } from "./actor";
import { capturedWords, type CapturedPart } from "./capture";
import { takeCaptureTurn } from "./capture-limit";
import { captureAnswer } from "./capture-words";
import { formatValue } from "./format";
import { finishKeptMessage } from "./kept-message-finish";
import { listKeptMessages, type KeptMessage } from "./kept-messages";
import { periodLabel, periodStart, JANUARY } from "./periods";
import { mayAnswer } from "./practice";
import type { SubmissionEffects } from "./submissions";
import { trialEnded } from "./trials";
import { undoValue } from "./undo-value";
import { personBlocked } from "./user-block";
import { getMetrics } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** A chat that takes values unasked. */
export type CaptureChat = "telegram" | "slack";

/** A choice: the Kept Message, the part's place, the Metric's id and the period's first day where chosen, and a check
 * of the part's words. At most 64 bytes, as Telegram allows. */
const CHOICE = /^k:([A-Za-z0-9_-]{22}):(\d):(\d{0,15}):(\d{8})?:([0-9a-f]{8})$/;
/** An Undo: the Metric's id, the period's first day and the recording to take back. */
const UNDO = /^u:(\d{1,15}):(\d{8}):(\d{1,15})$/;

const packId = (uuid: string) => Buffer.from(uuid.replaceAll("-", ""), "hex").toString("base64url");
const unpackId = (packed: string) => {
  const hex = Buffer.from(packed, "base64url").toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const checkOf = (words: string) => createHash("sha256").update(words).digest("hex").slice(0, 8);
const packDay = (day: string) => day.replaceAll("-", "");
const unpackDay = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;

/** What a pressed button asks for. `metricId` is empty and `day` null where the button chooses neither. */
export type CapturePress =
  | { kind: "undo"; metricId: number; period: string; recording: number }
  | { kind: "choice"; keptId: string; part: number; metricId: string; day: string | null; check: string };

/** Reads what a button carries, which is untrusted: null for anything that is not exactly one of these buttons. */
export function readCapturePress(data: string): CapturePress | null {
  const undo = UNDO.exec(data);
  if (undo) return { kind: "undo", metricId: Number(undo[1]), period: unpackDay(undo[2]), recording: Number(undo[3]) };
  const choice = CHOICE.exec(data);
  if (!choice) return null;
  const [, packed, place, metricId, day, check] = choice;
  return { kind: "choice", keptId: unpackId(packed), part: Number(place), metricId, day: day ?? null, check };
}

/** One button below an answer: what it says and what it carries. */
export type CaptureButton = { label: string; data: string };
/** One message of an answer. */
export type CaptureReply = { text: string; buttons: CaptureButton[] };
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
    return m ? formatValue(m, value, style) : String(value);
  };
  return parts.map((part) => {
    const { text, choices, undo } = captureAnswer(part, format);
    const buttons: CaptureButton[] = [];
    let more = "";
    if (choices.length) {
      // Only what is kept and not sent yet can be chosen: anything else could be recorded a second time.
      if (kept && !kept.done.includes(part.part)) {
        for (const c of choices) {
          const metric = c.metric ? bySlug.get(c.metric)?.id ?? "" : chosen.metric;
          const period = c.period ? packDay(c.period) : chosen.period;
          buttons.push({ label: c.label, data: `k:${packId(kept.id)}:${part.part}:${metric}:${period}:${checkOf(part.words)}` });
        }
      } else more = "\nTo choose, send this value again on its own.";
    }
    const undone = undo ? bySlug.get(undo.metric) : undefined;
    if (undo && undone) buttons.push({ label: "Undo", data: `u:${undone.id}:${packDay(undo.period)}:${undo.recording}` });
    return { text: text + more, buttons };
  });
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
  if (await personBlocked(actor.personId)) return "refused";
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
    const now = result.empty || result.value === null || result.value === undefined ? "has no value" : `holds ${formatValue(metric, result.value, style)}`;
    return { outcome: "undone", said: `Undone: ${metric.name}, ${when} ${now} again.` };
  } catch (error) {
    if (!(error instanceof Refused)) console.error(`Undo from ${chat}:`, error);
    return { outcome: "refused", notice: error instanceof Refused ? error.message : "That could not be undone. Try again in Ziffr." };
  }
}

/** What finishing a Kept Message says when it refuses; anything else is told in one general sentence. */
const KEPT_REFUSALS = new Set(["That message is no longer kept.", "That message is being sent. Try again in a moment.", "That value was sent already."]);

/** Takes a choice button's press on one of the actor's own Kept Messages (`kept`, which the caller found among them):
 * the answers to send once the choice was taken, or why it was not. */
export async function pressChoice(
  actor: Actor, chat: CaptureChat, press: Extract<CapturePress, { kind: "choice" }>, kept: KeptMessage, sender: string, effects: SubmissionEffects,
): Promise<{ outcome: "captured" | "asked"; replies: CaptureReply[] } | { outcome: "refused" | "limited"; notice: string }> {
  const refused = (notice: string) => ({ outcome: "refused" as const, notice });
  const { part, metricId, day, check } = press;
  if (kept.done.includes(part)) return refused("That value was sent already.");
  if (!(await takeCaptureTurn(actor, chat))) return { outcome: "limited", notice: "That was a lot at once. Try again later." };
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
