// A Prompt on several ways at once (#613; GLOSSARY: Prompt, Delivery, Delivery Preference). One Prompt, one Delivery per
// way, all with the same prompt_id. The first accepted value closes the Prompt; the other Deliveries are told where it was
// answered, where the way allows (Slack and Telegram messages are edited, an email cannot be: its form link says so).
// Internal to the core: the caller has read the Prompt and the value was accepted for its Submitter.
import { markAnswered } from "./update-request-notice";
import { db } from "./db";
import { answerWait, channelWord, track } from "./analytics";
import { CONNECTORS } from "./connectors/index";
import { slackEscape } from "./connectors/slack";
import { callSlack } from "./slack-api";
import { slackBot } from "./slack-connection";
import { callTelegram } from "./telegram-api";
import { telegramOnIn } from "./telegram-connection";
import { SOURCE_LABEL } from "./format";
import type { SourceId } from "./types";
import { isPracticeWorkspace } from "./practice";
import { combinedAsItStands, combinedListing, withCombinedLink } from "./internal/combined-delivery";
import { enterAllButton } from "./slack-buttons";
import { replaceTeamsCard, type SentTeamsCard } from "./teams-replace";
import { sendingHeldBack } from "./user-block";

/** What a reply on this Delivery may answer: the Source it was offered on, or `web_form` when only a form link answers.
 * Deliveries made before several ways existed hold none and answer where their Prompt does. */
export async function answerSourceOf(d: { id: number; workspace_id: string }, promptSource: string): Promise<string> {
  const { data } = await db().from("deliveries").select("answer_source").eq("id", d.id).eq("workspace_id", d.workspace_id).maybeSingle();
  return (data?.answer_source as string | null | undefined) ?? promptSource;
}

/** The first accepted value closes a Prompt: claimed in one write, so two answers at once never both count as first.
 * Returns whether this one was first. Only then are the Prompt's other Deliveries marked answered and, where the way
 * allows, edited to say where and what ("Answered on Telegram: 3"). `said` holds only the person's own value and the
 * Metric they were asked about, and goes only to their own chats. */
export async function closePrompt(ws: string, promptId: number, source: SourceId, said: string): Promise<boolean> {
  const { data: claimed } = await db().from("prompts").update({ answered_at: new Date().toISOString(), answered_source: source }).eq("id", promptId).eq("workspace_id", ws).is("answered_at", null).select("id, sent_at");
  if (!claimed?.length) return false;
  // How long it waited, as a word; who answered and what is never sent.
  const channel = channelWord(source);
  // Without a send time there is no wait to bucket, so the event goes without it.
  const sentAt = claimed[0].sent_at ? new Date(String(claimed[0].sent_at)).getTime() : NaN;
  if (channel) track({ personId: null, workspaceId: ws }, "prompt_answered", Number.isFinite(sentAt) ? { channel, minutes_to_answer: answerWait((Date.now() - sentAt) / 60000) } : { channel });
  const { data: siblings } = await db().from("deliveries").select("id, connector, mail_state, status, recipient_id, provider_id, slack_channel, slack_ts, telegram_chat_id, telegram_message_id")
    .eq("workspace_id", ws).eq("prompt_id", promptId).eq("kind", "prompt");
  const text = `Answered on ${SOURCE_LABEL[source]}: ${said}`;
  for (const d of siblings ?? []) {
    await db().from("deliveries").update({ status: "answered" }).eq("id", d.id).eq("workspace_id", ws).eq("status", "sent");
    // The Delivery the answer came on is told in the reply itself.
    if (CONNECTORS[d.connector as keyof typeof CONNECTORS].sourceId === source || d.mail_state !== "sent") continue;
    // An edit that fails changes nothing about the answer: the old message stays, and the form says it is answered.
    await editSentMessage(ws, d, text);
  }
  for (const l of await combinedListing(ws, [promptId])) await markCombined(ws, l.deliveryId, (_, own) => source !== own);
  return true;
}

/** A Combined Prompt after one of its figures was answered: the Delivery counts as answered once every figure in it is,
 * and a sent chat message is edited, where `tell` says so, to mark each figure that needs nothing more. The message is
 * never replaced as a whole, and no value is put in it. */
async function markCombined(ws: string, deliveryId: number, tell: (answeredOn: (string | null)[], own: string | undefined) => boolean): Promise<void> {
  const { data: d } = await db().from("deliveries").select("id, connector, mail_state, sent_at, recipient_id, provider_id, slack_channel, slack_ts, telegram_chat_id, telegram_message_id").eq("id", deliveryId).eq("workspace_id", ws).maybeSingle();
  if (!d) return;
  // An edit that fails changes nothing about the answer: the old message stays, and the form says what is answered.
  try {
    const now = await combinedAsItStands(ws, deliveryId, (s) => (s && s in SOURCE_LABEL ? SOURCE_LABEL[s as SourceId] : "another way"));
    if (!now) return;
    if (now.allAnswered) await db().from("deliveries").update({ status: "answered" }).eq("id", d.id).eq("workspace_id", ws).eq("status", "sent");
    if (d.mail_state !== "sent" || !tell(now.answeredOn, CONNECTORS[d.connector as keyof typeof CONNECTORS].sourceId)) return;
    // An edit is a message too: none to a person who is held back.
    if (await sendingHeldBack(ws, d.recipient_id as string)) return;
    // An edited chat message keeps a way to its form. The earlier code is not kept, so it gets a further one with the same end.
    const linked = () => withCombinedLink(now.text, { id: d.id as number, workspace_id: ws, sent_at: d.sent_at as string | null }, String(process.env.ZIFFR_SITE_URL ?? ""));
    // **Enter all** stays while a figure is still open.
    if (d.connector === "slack" && d.slack_channel && d.slack_ts) await editSlack(ws, d.slack_channel, d.slack_ts, await linked(), now.allAnswered ? undefined : d.id as number);
    else if (d.connector === "telegram" && d.telegram_chat_id && d.telegram_message_id) await editTelegram(ws, Number(d.telegram_chat_id), Number(d.telegram_message_id), await linked());
    // A card cannot keep its fields with other words, so it changes only once nothing in it is left to answer.
    else if (d.connector === "teams" && now.allAnswered) await replaceTeamsCard(ws, d as SentTeamsCard, await linked());
  } catch {
    // Nothing more to do here.
  }
}

/** The message as Slack shows it after the Prompt is answered: its text, no attachment, and no buttons but **Enter
 * all** on a Combined Prompt with a figure still open (`entering` names its Delivery). */
async function editSlack(ws: string, channel: string, ts: string, text: string, entering?: number): Promise<void> {
  // Never from a Practice Workspace (spec 0063): the account it went to may no longer be the one switched on.
  if (await isPracticeWorkspace(ws)) return;
  const bot = await slackBot(ws);
  if (!bot) return;
  const plain = slackEscape(text).slice(0, 2900);
  const more = entering === undefined ? [] : [{ type: "actions", block_id: "ziffr", elements: [enterAllButton(entering)] }];
  await callSlack("chat.update", { channel, ts, text: plain, blocks: [{ type: "section", text: { type: "mrkdwn", text: plain } }, ...more], attachments: [] }, bot.token);
}

/** The message as Telegram shows it after the Prompt is answered: plain text, and no keyboard (none is sent with it). */
async function editTelegram(ws: string, chatId: number, messageId: number, text: string): Promise<void> {
  if (!(await telegramOnIn(ws)) || (await isPracticeWorkspace(ws))) return;
  await callTelegram("editMessageText", { chat_id: chatId, message_id: messageId, text: text.slice(0, 4000), link_preview_options: { is_disabled: true } });
}

/** A value that came without naming a Prompt (typed on the form link, which belongs to no message) answers the
 * Submitter's open Prompts for that Metric and period too, so the first answer by any way counts. */
export async function closeOpenPrompts(ws: string, metricId: number, personId: string | null, period: string, source: SourceId, said: string): Promise<void> {
  const query = db().from("prompts").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).is("answered_at", null);
  const { data: open } = await (personId ? query.eq("submitter_id", personId) : query);
  for (const p of open ?? []) await closePrompt(ws, p.id as number, source, said);
}

/** What an accepted value does to the Prompts it answers. One that names its Prompt closes it, and when that Prompt was
 * already answered on another way the value is still taken by the Metric's rule as any other, and the words say it came
 * second: never dropped without a word (returned to append to what the sender is told, empty when nothing is to add). A
 * value typed on the form link names no Prompt and answers the Submitter's open ones for that Metric and period, and so
 * does one sent without being asked (`captured`, spec 0077), by whichever way: only the sender's own are closed. */
export async function settlePrompts(i: { ws: string; prompt: { id: number; answered_source: string | null } | null; metricId: number; senderId: string | null; source: SourceId; captured?: boolean; period: string; said: string; second: string }): Promise<string> {
  // The Update Requests (spec 0149) waiting for this number have it.
  await markAnswered(i.ws, i.metricId, i.period);
  let note = "";
  if (i.prompt) {
    if (!(await closePrompt(i.ws, i.prompt.id, i.source, i.said))) {
      const where = i.prompt.answered_source && i.prompt.answered_source in SOURCE_LABEL ? ` on ${SOURCE_LABEL[i.prompt.answered_source as SourceId]}` : "";
      note = ` This request was already answered${where}: ${i.second}`;
    }
  } else if (i.senderId && (i.source === "web_form" || i.captured)) await closeOpenPrompts(i.ws, i.metricId, i.senderId, i.period, i.source, i.said);
  // A number is in, from anyone (a Feed's included): nobody is asked for it any more, so every Prompt still open for this Metric
  // and period closes, a Stand-in's too. Their words say only that it is in, never the number (they may not see it).
  await closeOpenPrompts(i.ws, i.metricId, null, i.period, i.source, "the number is already in.");
  return note;
}

type SentDelivery = { connector: string; recipient_id: string; slack_channel: string | null; slack_ts: string | null; telegram_chat_id: number | string | null; telegram_message_id: number | string | null };

/** Edits the message of one sent Delivery to `text`, on its own chat. An edit that fails changes nothing: the old message stays. */
async function editSentMessage(ws: string, d: SentDelivery, text: string): Promise<void> {
  try {
    // An edit is a message too: none to a person who is held back.
    if (await sendingHeldBack(ws, d.recipient_id)) return;
    if (d.connector === "slack" && d.slack_channel && d.slack_ts) await editSlack(ws, d.slack_channel, d.slack_ts, text);
    else if (d.connector === "telegram" && d.telegram_chat_id && d.telegram_message_id) await editTelegram(ws, Number(d.telegram_chat_id), Number(d.telegram_message_id), text);
    else if (d.connector === "teams") await replaceTeamsCard(ws, d as unknown as SentTeamsCard, text);
  } catch {
    // Nothing more to do here.
  }
}

/** A message sent after its Prompt was answered on another way (it waited for quiet hours or a retry, and the answer came
 * in between the check before sending and the send) is edited at once, as the others were. Best effort, like closePrompt. */
export async function tellIfAnswered(ws: string, deliveryId: number): Promise<void> {
  const { data: d } = await db().from("deliveries").select("id, connector, kind, prompt_id, recipient_id, provider_id, slack_channel, slack_ts, telegram_chat_id, telegram_message_id").eq("id", deliveryId).eq("workspace_id", ws).maybeSingle();
  if (!d || d.kind !== "prompt") return;
  // A Combined Prompt names no single Prompt.
  if (!d.prompt_id) return markCombined(ws, deliveryId, (answeredOn, own) => answeredOn.some((s) => s !== own));
  const { data: p } = await db().from("prompts").select("answered_source").eq("id", d.prompt_id).eq("workspace_id", ws).not("answered_at", "is", null).maybeSingle();
  if (!p?.answered_source || CONNECTORS[d.connector as keyof typeof CONNECTORS].sourceId === p.answered_source) return;
  const text = `Answered on ${SOURCE_LABEL[p.answered_source as SourceId] ?? "another way"}.`;
  await editSentMessage(ws, d, text);
}
