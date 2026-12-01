// Values sent to the bot without being asked (spec 0077, "Capture" and "Ways in", tickets #1550 and #1551; GLOSSARY:
// Quick add, Connector, Kept Message): a person's own message in their private chat that replies to nothing goes to the
// capture operation, and the bot answers each value with what became of it, an Undo button, or buttons to choose with.
// Where a value matches no Metric, it may offer a new one (metric-offer.ts), made only by pressing its Yes button.
// Replies are not taken here (telegram-inbound.ts).
// The sender is proven as for a reply: the Telegram account a person connected, in the very chat it is connected with,
// while they are still in that Workspace and it has Telegram on. An account connected in several Workspaces that could
// take a value records nothing: which one is meant would be a guess.
// Visibility: the answer is made from the capture's outcome alone (capture-words.ts), which names only what this person
// may be told. A button carries ids, a date and a check of the words, never a value, a name or a word of the message,
// and gives no right: what a press carries is untrusted and is checked again against the acting person. A choice is
// offered only for a Kept Message and is taken only through finishing it, so that no value is recorded twice.
import { createHash } from "node:crypto";
import { Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { captureValue, capturedWords, type CapturedPart } from "./capture";
import { takeCaptureTurn } from "./capture-limit";
import { captureAnswer } from "./capture-words";
import { db } from "./db";
import { formatValue } from "./format";
import { finishKeptMessage } from "./kept-message-finish";
import { listKeptMessages } from "./kept-messages";
import { acceptMetricOffer, metricOffer, NO_LONGER_OFFERED } from "./metric-offer";
import { periodLabel, periodStart, JANUARY } from "./periods";
import { mayAnswer } from "./practice";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { callTelegram } from "./telegram-api";
import { telegramOnIn } from "./telegram-connection";
import { personOfTelegramUser } from "./telegram-people";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { undoValue } from "./undo-value";
import { personBlocked } from "./user-block";
import { getMetrics } from "./workspace-data";
import { numberStyleOf, quickAddOf } from "./workspace-settings";

/** What became of a message or press taken here. */
export type TelegramCaptureOutcome = "captured" | "asked" | "undone" | "limited" | "hint" | "refused" | "expired" | "wrong_user" | "ignored";
/** The outcome, and the Workspace it was about where one was settled. */
export type TelegramCaptured = { outcome: TelegramCaptureOutcome; workspaceId: string | null; deliveryId: null };

/** A choice: the Kept Message, the part's place, the Metric's id and the period's first day where chosen, and a check
 * of the part's words. At most 64 bytes, as Telegram allows. */
const CHOICE = /^k:([A-Za-z0-9_-]{22}):(\d):(\d{0,15}):(\d{8})?:([0-9a-f]{8})$/;
/** An Undo: the Metric's id, the period's first day and the recording to take back. */
const UNDO = /^u:(\d{1,15}):(\d{8}):(\d{1,15})$/;

/** A yes to a new Metric: the Kept Message, the part's place and a check of the words it was offered for. */
const CREATE = /^n:([A-Za-z0-9_-]{22}):(\d):([0-9a-f]{8})$/;

/** Whether a button press is one of this module's. */
export const isCapturePress = (data: string) => /^[kun]:/.test(data);

const done = (outcome: TelegramCaptureOutcome, workspaceId: string | null = null): TelegramCaptured => ({ outcome, workspaceId, deliveryId: null });

const packId = (uuid: string) => Buffer.from(uuid.replaceAll("-", ""), "hex").toString("base64url");
const unpackId = (packed: string) => {
  const hex = Buffer.from(packed, "base64url").toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const checkOf = (words: string) => createHash("sha256").update(words).digest("hex").slice(0, 8);
const packDay = (day: string) => day.replaceAll("-", "");
const unpackDay = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;

type Button = { text: string; callback_data: string };

/** Says something in the person's chat, as plain text, with buttons below it. A lost answer fails nothing. */
async function say(actor: Actor, chatId: number, text: string, replyTo?: number, rows: Button[][] = []) {
  if (!(await mayAnswer(actor.workspaceId, "telegram", String(chatId)))) return;
  try {
    await callTelegram("sendMessage", {
      chat_id: chatId, text: text.slice(0, 4096), link_preview_options: { is_disabled: true },
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
    });
  } catch {
    // The update itself was handled.
  }
}

/** The people this Telegram account stands for in this very chat, one for each Workspace that has Telegram on. */
async function sendersOf(userId: number, chatId: number): Promise<Actor[]> {
  const { data, error } = await db().from("telegram_links").select("workspace_id").eq("telegram_user_id", userId).eq("chat_id", chatId);
  if (error) throw new Error("The Telegram connection could not be read.");
  const found = await Promise.all((data ?? []).map(async (link): Promise<Actor | null> => {
    const workspaceId = link.workspace_id as string;
    if (workspaceId === DEMO_WORKSPACE_ID || !(await telegramOnIn(workspaceId))) return null;
    // The same proof as a reply's: linked now, and still a member or Contact there.
    const personId = await personOfTelegramUser(workspaceId, userId);
    if (!personId) return null;
    const member = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
    // A Contact has no membership: the least role there is.
    return { personId, workspaceId, role: (member.data?.role as WorkspaceRoleName | undefined) ?? "guest" };
  }));
  return found.filter((a): a is Actor => a !== null);
}

/** Why nothing is taken from this person now, if so: as for a reply, and silently. */
async function barred(actor: Actor, chatId: number): Promise<TelegramCaptureOutcome | null> {
  if (await trialEnded(actor.workspaceId)) return "expired";
  if (await personBlocked(actor.personId)) return "refused";
  // Where no answer may go, nothing is recorded: its sender could not know of it.
  return (await mayAnswer(actor.workspaceId, "telegram", String(chatId))) ? null : "ignored";
}

/** What the sender chose already, as a button writes it: the Metric's id and the period's day, empty where not. */
type Chosen = { metric: string; period: string };

/** Answers each part in a message of its own, with its buttons. `message` is what was captured; a further choice keeps
 * what was `chosen` before. */
async function answer(actor: Actor, chatId: number, replyTo: number | undefined, message: string, parts: CapturedPart[], chosen: Chosen = { metric: "", period: "" }) {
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
  for (const part of parts) {
    const { text, choices, undo } = captureAnswer(part, format);
    const rows: Button[][] = [];
    let more = "";
    if (part.kind === "no_match" && kept) {
      // Without an offer the answer stands as it is.
      const offer = await metricOffer(actor, kept.id, part.part).catch(() => null);
      if (offer) {
        more = `\n${offer.text}`;
        rows.push([{ text: "Yes, create it", callback_data: `n:${packId(kept.id)}:${part.part}:${checkOf(offer.words)}` }]);
      }
    }
    if (choices.length) {
      // Only what is kept and not sent yet can be chosen: anything else could be recorded a second time.
      if (kept && !kept.done.includes(part.part)) {
        for (const c of choices) {
          const metric = c.metric ? bySlug.get(c.metric)?.id ?? "" : chosen.metric;
          const period = c.period ? packDay(c.period) : chosen.period;
          rows.push([{ text: c.label.slice(0, 64), callback_data: `k:${packId(kept.id)}:${part.part}:${metric}:${period}:${checkOf(part.words)}` }]);
        }
      } else more = "\nTo choose, send this value again on its own.";
    }
    const undone = undo ? bySlug.get(undo.metric) : undefined;
    if (undo && undone) rows.push([{ text: "Undo", callback_data: `u:${undone.id}:${packDay(undo.period)}:${undo.recording}` }]);
    await say(actor, chatId, text + more, replyTo, rows);
  }
}

const went = (parts: CapturedPart[]) => parts.some((p) => p.kind === "recorded" || p.kind === "proposed");

/** A person's own message in a private chat that replies to nothing. Null where this account has no Workspace that
 * takes it, so the bot answers as to any other message. */
export async function takeUnaskedTelegram(input: { userId: number; chatId: number; messageId: number | undefined; text: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects): Promise<TelegramCaptured | null> {
  const { userId, chatId, messageId, text, quiet } = input;
  const senders = await sendersOf(userId, chatId);
  const on = await Promise.all(senders.map((a) => quickAddOf(a.workspaceId)));
  const open = senders.filter((_, i) => on[i]);
  if (!open.length) return null;
  if (open.length > 1) {
    if (await quiet()) return done("limited");
    for (const a of open) if (!(await mayAnswer(a.workspaceId, "telegram", String(chatId)))) return done("ignored");
    await say(open[0], chatId, "Nothing was recorded: this account is connected in more than one workspace, so Ziffr cannot tell which one this is for. Send the value in Ziffr, or reply to a request.", messageId);
    return done("hint");
  }
  const [actor] = open;
  const at = (outcome: TelegramCaptureOutcome) => done(outcome, actor.workspaceId);
  const no = await barred(actor, chatId);
  if (no) return at(no);
  if (!(await takeCaptureTurn(actor, "telegram"))) {
    if (!(await quiet())) await say(actor, chatId, "Nothing was recorded: that was a lot at once. Try again later.", messageId);
    return at("limited");
  }
  try {
    const { parts } = await captureValue(actor, { message: text, source: "telegram", sender: `telegram:${userId}` }, effects);
    await answer(actor, chatId, messageId, text, parts);
    return at(went(parts) ? "captured" : "asked");
  } catch (error) {
    console.error("Telegram capture:", error);
    await say(actor, chatId, "Something went wrong. Check in Ziffr whether the value is in before you send it again.", messageId);
    return at("refused");
  }
}

/** What finishing a Kept Message says when it refuses; anything else is told in one general sentence. */
const KEPT_REFUSALS = new Set(["That message is no longer kept.", "That message is being sent. Try again in a moment.", "That value was sent already."]);

/** A press of a choice, Yes or Undo button, taken only in the private chat the pressing account is connected with. */
export async function pressedCapture(cq: { pressId: string; data: string; userId: number; chatId: number; messageId: number }, effects: SubmissionEffects = submissionEffects): Promise<TelegramCaptured> {
  const { pressId, data, userId, chatId, messageId } = cq;
  /** Ends the press, so Telegram stops showing it as pending; `notice` shows as a short note. */
  const end = async (outcome: TelegramCaptureOutcome, actor?: Actor, notice?: string) => {
    const may = actor && notice && (await mayAnswer(actor.workspaceId, "telegram", String(chatId)));
    await callTelegram("answerCallbackQuery", { callback_query_id: pressId, ...(may ? { text: notice.slice(0, 200) } : {}) }).catch(() => {});
    return done(outcome, actor?.workspaceId ?? null);
  };
  /** Takes the buttons away from the message pressed, once they have done their work. */
  const clear = () => callTelegram("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});

  const choice = CHOICE.exec(data);
  const undo = UNDO.exec(data);
  const create = CREATE.exec(data);
  if (!choice && !undo && !create) return end("ignored");
  const senders = await sendersOf(userId, chatId);
  if (!senders.length) return end("wrong_user");

  if (undo) {
    // The button names a Metric by its id, which belongs to one Workspace.
    for (const actor of senders) {
      const metric = (await getMetrics(actor.workspaceId)).find((m) => m.id === Number(undo[1]));
      if (!metric) continue;
      const no = await barred(actor, chatId);
      if (no) return end(no, actor);
      const period = unpackDay(undo[2]);
      try {
        // Undo checks the value is this person's own latest one, and that they may still take it back.
        const result = await undoValue(actor, { metric: metric.slug, period, recording: Number(undo[3]) }, { type: "telegram" });
        const style = await numberStyleOf(actor.workspaceId);
        const when = periodStart(period, metric.period, JANUARY) === period ? periodLabel(period, metric.period, JANUARY) : period;
        const now = result.empty || result.value === null || result.value === undefined ? "has no value" : `holds ${formatValue(metric, result.value, style)}`;
        await clear();
        await say(actor, chatId, `Undone: ${metric.name}, ${when} ${now} again.`, messageId);
        return end("undone", actor, "Undone.");
      } catch (error) {
        if (!(error instanceof Refused)) console.error("Telegram undo:", error);
        return end("refused", actor, error instanceof Refused ? error.message : "That could not be undone. Try again in Ziffr.");
      }
    }
    return end("wrong_user");
  }

  const id = unpackId((choice ?? create)![1]);
  const part = Number((choice ?? create)![2]);
  for (const actor of senders) {
    // Only the person's own Kept Messages are looked at.
    const kept = (await listKeptMessages(actor)).find((k) => k.id === id);
    if (!kept) continue;
    const no = await barred(actor, chatId);
    if (no) return end(no, actor);
    if (kept.done.includes(part)) return end("refused", actor, "That value was sent already.");
    if (!(await takeCaptureTurn(actor, "telegram"))) return end("limited", actor, "That was a lot at once. Try again later.");
    if (create) {
      try {
        // The press is by the account connected with this chat, so the yes is this person's own.
        const offer = await metricOffer(actor, id, part);
        if (!offer || checkOf(offer.words) !== create[3]) return end("refused", actor, NO_LONGER_OFFERED);
        const { metric, parts } = await acceptMetricOffer(actor, { keptId: id, part, words: offer.words, source: "telegram", sender: `telegram:${userId}` }, effects);
        await clear();
        await say(actor, chatId, `Created the Metric “${metric.name}”.`, messageId);
        await answer(actor, chatId, messageId, kept.message, parts);
        return end(went(parts) ? "captured" : "asked", actor);
      } catch (error) {
        const known = error instanceof Error && (KEPT_REFUSALS.has(error.message) || error.message === NO_LONGER_OFFERED);
        if (!known) console.error("Telegram new Metric:", error);
        return end("refused", actor, known ? (error as Error).message : "Something went wrong. Check in Ziffr before you send the value again.");
      }
    }
    const [, , , metricId, day, check] = choice!;
    const words = (await capturedWords(actor, kept.message))[part];
    if (words === undefined || checkOf(words) !== check) return end("refused", actor, "This message reads differently now. Send it again.");
    const metric = metricId ? (await getMetrics(actor.workspaceId)).find((m) => m.id === Number(metricId)) : undefined;
    // A Metric that is gone is refused rather than left out: the pick would mean something else without it.
    if (metricId && !metric) return end("refused", actor, "That Metric is no longer there.");
    try {
      const pick = { part, words, ...(metric ? { metric: metric.slug } : {}), ...(day ? { period: unpackDay(day) } : {}) };
      const { parts } = await finishKeptMessage(actor, id, { source: "telegram", sender: `telegram:${userId}`, pick }, effects);
      await clear();
      await answer(actor, chatId, messageId, kept.message, parts, { metric: metricId, period: day ?? "" });
      return end(went(parts) ? "captured" : "asked", actor);
    } catch (error) {
      const known = error instanceof Error && KEPT_REFUSALS.has(error.message);
      if (!known) console.error("Telegram choice:", error);
      return end("refused", actor, known ? (error as Error).message : "Something went wrong. Check in Ziffr before you choose again.");
    }
  }
  return end("refused", senders[0], "That message is no longer kept.");
}
