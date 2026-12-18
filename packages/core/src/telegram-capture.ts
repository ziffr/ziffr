// Values sent to the bot without being asked (spec 0077, "Capture" and "Ways in", tickets #1550 and #1551; GLOSSARY:
// Quick add, Connector, Kept Message): a person's own message in their private chat that replies to nothing goes to the
// capture operation, and the bot answers each value with what became of it, an Undo button, buttons to choose with, or
// the offer of a new Metric where it matches none. Replies are not taken here (telegram-inbound.ts).
// The sender is proven as for a reply: the Telegram account a person connected, in the very chat it is connected with,
// while they are still in that Workspace and it has Telegram on. An account connected in several Workspaces that could
// take a value records nothing: which one is meant would be a guess.
// Visibility: the answers and their buttons are those of every chat way in (capture-chat.ts), which names only what
// this person may be told. A button gives no right: what a press carries is untrusted and is checked again against the
// acting person.
import type { Actor, WorkspaceRoleName } from "./actor";
import { chatWorkspaceAnswer, chooseWorkspaceHint, chosenChatWorkspace, inWorkspace, ofOnePerson } from "./chat-workspace-command";
import { pressAmong, readCapturePress, takeAmong, type CaptureFrom, type CaptureReply } from "./capture-chat";
import { db } from "./db";
import { mayAnswer } from "./practice";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { callTelegram } from "./telegram-api";
import { telegramOnIn } from "./telegram-connection";
import { personOfTelegramUser } from "./telegram-people";
import { DEMO_WORKSPACE_ID } from "./team";

/** What became of a message or press taken here. */
export type TelegramCaptureOutcome = "captured" | "asked" | "undone" | "limited" | "hint" | "refused" | "expired" | "wrong_user" | "ignored";
/** The outcome, and the Workspace it was about where one was settled. */
export type TelegramCaptured = { outcome: TelegramCaptureOutcome; workspaceId: string | null; deliveryId: null };

/** Whether a button press is one of this module's. */
export const isCapturePress = (data: string) => /^[kunx]:/.test(data);

const done = (outcome: TelegramCaptureOutcome, workspaceId: string | null = null): TelegramCaptured => ({ outcome, workspaceId, deliveryId: null });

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
export async function sendersOf(userId: number, chatId: number): Promise<Actor[]> {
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

/** How this account and chat are named to the shared answers. */
const named = (userId: number, chatId: number): CaptureFrom => ({ chat: "telegram", destination: String(chatId), sender: `telegram:${userId}` });

/** Sends each answer as a message of its own, its buttons one below another. */
async function answer(actor: Actor, chatId: number, replyTo: number | undefined, replies: CaptureReply[]) {
  for (const reply of replies) {
    await say(actor, chatId, reply.text, replyTo, reply.buttons.map((b) => [{ text: b.label.slice(0, 64), callback_data: b.data }]));
  }
}

/** Whether any Workspace has this Telegram account linked to a person who is still a member, so a stranger can be told apart. */
export async function telegramKnows(userId: number, chatId: number): Promise<boolean> {
  return (await sendersOf(userId, chatId)).length > 0;
}

/** A person's own message in a private chat that replies to nothing. Null where this account has no Workspace that
 * takes it, so the bot answers as to any other message. */
export async function takeUnaskedTelegram(input: { userId: number; chatId: number; messageId: number | undefined; text: string; quiet: () => Promise<boolean> }, effects: SubmissionEffects = submissionEffects): Promise<TelegramCaptured | null> {
  const { userId, chatId, messageId, text, quiet } = input;
  let senders = await sendersOf(userId, chatId);
  // An account in several Workspaces sends to the one the person chose with /workspace (spec 0112); none chosen, none guessed.
  let where: string | null = null;
  if (senders.length > 1 && ofOnePerson(senders).length) {
    const chosen = await chosenChatWorkspace(senders[0], { app: "telegram", within: senders.map((a) => a.workspaceId) });
    if (chosen) { senders = senders.filter((a) => a.workspaceId === chosen.id); where = chosen.name; }
  }
  const taken = await takeAmong(senders, {
    ...named(userId, chatId), text, quiet,
    several: chooseWorkspaceHint("Send the value in Ziffr, or reply to a request."),
    say: (actor, replies) => answer(actor, chatId, messageId, where ? replies.map((r) => ({ ...r, text: inWorkspace(where!, r.text) })) : replies),
  }, effects);
  return taken && done(taken.outcome, taken.workspaceId);
}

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

  const press = readCapturePress(data);
  if (!press) return end("ignored");
  const { outcome, actor, replies, notice } = await pressAmong(await sendersOf(userId, chatId), press, named(userId, chatId), effects);
  if (!replies || !actor) return end(outcome, actor, notice);
  await clear();
  await answer(actor, chatId, messageId, replies);
  return end(outcome, actor, outcome === "undone" ? "Undone." : undefined);
}

/** The /workspace command in a private chat: says which Workspace the next value goes to, or switches it. The Workspaces
 * offered are those this very account is connected in and that have Telegram on (sendersOf); nothing else is named.
 * False where this account has no Workspace here, so the bot answers as to any other message. */
export async function takeWorkspaceCommandTelegram(input: { userId: number; chatId: number; argument: string; messageId: number | undefined; quiet: () => Promise<boolean> }): Promise<boolean> {
  const senders = ofOnePerson(await sendersOf(input.userId, input.chatId));
  if (!senders.length) return false;
  if (await input.quiet()) return true;
  const answered = await chatWorkspaceAnswer(senders[0], { app: "telegram", within: senders.map((a) => a.workspaceId) }, input.argument);
  await say(senders[0], input.chatId, answered.text, input.messageId);
  return true;
}
