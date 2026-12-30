// What a linked person's WhatsApp message does (spec 0075, ticket 6; GLOSSARY: Prompt, Delivery, Reply, Connection). A
// quoted reply or a button press names the Delivery it answers by the id Meta gave it; the reply is taken only for a
// sent Delivery of this Workspace that went to this very person, within 30 days and at most twenty times, and goes
// through the shared `routeReply` as a Telegram reply does. A plain number without a quote is taken only where exactly
// one Prompt to them is open by WhatsApp; otherwise Ziffr asks them to reply to the message they mean and records
// nothing. "Stop these" stops Prompts and reminders on WhatsApp for that person (no other way). An Approval is never
// decided from WhatsApp, whatever is said: the answer points to Ziffr and nothing changes (stricter than Telegram,
// whose button is vouched for by the chat). Security: the sender is the signed message's own `from`, linked to a
// person in this Workspace; the words are untrusted and cut to size; nothing from them is a query filter.
import { channelTestThanks, takeChannelTestReply } from "./channel-test";
import { db } from "./db";
import { tellOwnersOfStop } from "./email-opt-out";
import { questionsIn } from "./note-question";
import { repliesAllowed } from "./prompt-reply";
import { REPLY_DAYS, routeReply, type RepliedDelivery } from "./reply-routing";
import { trialEnded } from "./trials";
import { whatsAppSends, sendWhatsAppText, sendWhatsAppAnswer, whatsAppSafe, WHATSAPP_WINDOW_MS } from "./whatsapp-send";
import { whatsAppLinkOf } from "./whatsapp-people";
import { cannotAnswerHere, languageOf, routeWords, thanksReply } from "./chat-router";
import type { AskProposal } from "./ask-chat";
import { answerUnasked, askOfOffer, forgetAmong } from "./chat-route";
import { cancelWaitingAmong } from "./chat-waiting-cancel";
import { proposalNotSetUp, showChatProposal, typedProposalPress, whatsAppAnswerLine } from "./chat-proposal-press";
import { takeCaptureTurn } from "./capture-limit";
import { personBlockedIn, sendingHeldBack } from "./user-block";
import type { Actor, WorkspaceRoleName } from "./actor";
import { DEMO_WORKSPACE_ID } from "./team";

/** The most replies one Delivery takes from WhatsApp. */
export const MAX_WHATSAPP_REPLIES_PER_DELIVERY = 20;
/** The least time between two hints to one person, so a flood of messages is not answered message by message. */
const HINT_MINUTES = 10;
const DAY = 86_400_000;

/** What became of a message, kept with it. */
export type WhatsAppOutcome =
  | "recorded" | "replied" | "corrected" | "refused" | "empty" | "unknown_token" | "partial" | "held" | "offered" | "noted" | "other"
  | "unknown_message" | "expired" | "too_many" | "approval_refused" | "stopped" | "hint" | "ignored";

/** A linked person's message as the webhook read it: `text` is what they typed, `pressed` the words of a button they
 * pressed, `quoted` the id of the message they replied to. */
export type WhatsAppMessage = { waId: string; type: string; text: string | null; pressed: string | null; quoted: string | null; /** The id Meta gave the message; a typed yes to a Chat Proposal is claimed once by it (spec 0123). */ id?: string; /** When it was sent, where known: an old message is not matched to a Prompt by its number alone. */ at?: Date };
/** What a message led to: its outcome and the Delivery it was a reply to, when it was one. */
export type WhatsAppHandled = { outcome: WhatsAppOutcome; deliveryId: number | null };

const STOP = /^stop these[.!]?$/i;
// A plain number: digits with the usual separators and an optional sign, percent or currency mark; nothing else.
const PLAIN_NUMBER = /^[-+−]?\s*[$€£]?\s*\d[\d.,'’ \s]*\s*(?:%|[$€£])?$/;
const COLUMNS = "id, workspace_id, recipient_id, kind, action_id, prompt_id, combined, created_at, status";

type Row = RepliedDelivery & { created_at: string; status: string };

/** Says something to the person in the open chat; never throws. */
async function say(ws: string, personId: string, text: string): Promise<void> {
  if (await heldBack(ws, personId)) return; // a blocked person gets nothing at all, not even a fixed hint
  const link = await whatsAppLinkOf(ws, personId);
  if (link) await sendWhatsAppText(ws, link, text.slice(0, 1500));
}

/** A hint to the person, at most once in ten minutes: claimed in one write, so messages at once get one. */
async function hint(ws: string, personId: string, text: string): Promise<void> {
  if (await heldBack(ws, personId)) return;
  const since = new Date(Date.now() - HINT_MINUTES * 60_000).toISOString();
  const { data } = await db().from("whatsapp_links").update({ last_hint_at: new Date().toISOString() }).eq("workspace_id", ws).eq("person_id", personId).or(`last_hint_at.is.null,last_hint_at.lt.${since}`).select("person_id");
  if (data?.length) await say(ws, personId, text);
}

const REPLY_TO_MESSAGE = "Which request is this for? Reply to the message you mean (hold it and choose Reply) and nothing is lost.";

/** The Delivery a quote names: sent by WhatsApp in this Workspace to this person, else null. Other people's and other
 * Workspaces' messages find nothing, and say nothing about whether they exist. */
export async function quotedDelivery(ws: string, personId: string, quoted: string): Promise<Row | null> {
  const { data } = await db().from("deliveries").select(COLUMNS).eq("workspace_id", ws).eq("recipient_id", personId).eq("connector", "whatsapp").eq("whatsapp_message_id", quoted).maybeSingle();
  return (data as Row | null) ?? null;
}

/** The one open Prompt message to this person by WhatsApp, or how many there are instead. */
async function openPromptDeliveries(ws: string, personId: string): Promise<Row[]> {
  const since = new Date(Date.now() - REPLY_DAYS * DAY).toISOString();
  const { data } = await db().from("deliveries").select(COLUMNS).eq("workspace_id", ws).eq("recipient_id", personId).eq("connector", "whatsapp").eq("kind", "prompt").eq("mail_state", "sent").neq("status", "answered").gt("created_at", since).limit(50);
  const rows = (data ?? []) as Row[];
  const ids = rows.map((r) => r.prompt_id).filter((x): x is number => x !== null);
  const { data: open } = ids.length ? await db().from("prompts").select("id").eq("workspace_id", ws).in("id", ids).is("answered_at", null) : { data: [] };
  const stillOpen = new Set((open ?? []).map((p) => p.id as number));
  return rows.filter((r) => (r.prompt_id === null ? Boolean(r.combined) : stillOpen.has(r.prompt_id)));
}

/** "Stop these": Prompts and reminders no longer come by WhatsApp for this person here; the owners of what they were
 * asked are told, as for Telegram. Questions, tasks and replies keep coming. */
async function stopThese(ws: string, personId: string, delivery: number | null): Promise<WhatsAppHandled> {
  const { data: added } = await db().from("whatsapp_opt_outs").upsert({ workspace_id: ws, person_id: personId }, { onConflict: "workspace_id,person_id", ignoreDuplicates: true }).select("person_id");
  if (added?.length) await tellOwnersOfStop(ws, personId, "whatsapp");
  await say(ws, personId, "Stopped: no more requests for numbers or reminders on WhatsApp from this workspace. Questions and replies in your threads still come here.");
  return { outcome: "stopped", deliveryId: delivery };
}

/** Whether a reply to this Delivery would decide an Approval, which WhatsApp never does. */
async function decidesApproval(d: Row): Promise<boolean> {
  if (d.kind === "approvals") return true;
  if (!d.action_id) return false;
  const { data } = await db().from("actions").select("purpose").eq("id", d.action_id).eq("workspace_id", d.workspace_id).maybeSingle();
  return data?.purpose === "approval";
}

/** Takes a reply to one Delivery of this person. */
async function reply(ws: string, personId: string, d: Row, text: string, waId: string): Promise<WhatsAppHandled> {
  const at = (outcome: WhatsAppOutcome): WhatsAppHandled => ({ outcome, deliveryId: d.id });
  // An ended trial takes no reply and answers none, as if the message were too old.
  if (Date.now() - new Date(d.created_at).getTime() > REPLY_DAYS * DAY || (await trialEnded(ws))) return at("expired");
  const { count } = await db().from("whatsapp_messages").select("message_id", { count: "exact", head: true }).eq("workspace_id", ws).eq("delivery_id", d.id).not("outcome", "in", "(expired,too_many,unknown_message,approval_refused,ignored)");
  if ((count ?? 0) >= (await repliesAllowed(d.id, MAX_WHATSAPP_REPLIES_PER_DELIVERY))) return at("too_many");
  if (!text) return at("empty");
  if (await decidesApproval(d)) {
    await say(ws, personId, "Approvals are decided in Ziffr, not here. Open the link in the message you got and decide there; nothing was changed.");
    return at("approval_refused");
  }
  const about = (await questionsIn(ws, d.id, "")).map((q) => q.promptId);
  const outcome = await routeReply(d, text.slice(0, 5000), {
    source: "whatsapp", sender: `whatsapp:${waId}`, provenPersonId: d.recipient_id, about,
    answer: async (subject, detail, _link, how) => { await say(ws, personId, how?.bare ? detail : `${subject}: ${detail}`); },
  });
  return at(outcome === "unknown_token" ? "unknown_message" : (outcome as WhatsAppOutcome));
}

/** True where nothing may be sent to this person now: they are blocked, or in an Organisation that blocks them, or it cannot
 * be told (fails closed), as for every Delivery (sendingHeldBack). */
async function heldBack(ws: string, personId: string): Promise<boolean> {
  return (await sendingHeldBack(ws, personId)) !== null;
}

/** Says the answer of Ask Ziffr in the person's own chat, with its follow-up asks, and keeps the id of the message and the
 * structured offer (never a name) so that a quoted number or a pressed button of it is read as the ask. Only inside the 24
 * hours after the person last wrote, and not to a person who is held back. */
async function sayAnswer(ws: string, personId: string, replies: { text: string; buttons: { label: string; data: string }[] }[]): Promise<void> {
  for (const r of replies) {
    if (await heldBack(ws, personId)) return;
    const link = await whatsAppLinkOf(ws, personId);
    if (!link) return;
    const asks = r.buttons.slice(0, 9);
    const sent = await sendWhatsAppAnswer(ws, link, r.text.slice(0, 1500), asks.map((b) => b.label));
    if (sent.status !== "sent") return;
    const offers = asks.map((b) => b.data).filter((d) => /^[a-z_]+(=[0-9a-zA-Z-]{1,64})?(:de)?$/.test(d));
    await db().from("whatsapp_links").update({ answer_message_id: offers.length === asks.length && asks.length ? sent.id : null, answer_asks: offers.length === asks.length && asks.length ? offers.join("\n") : null }).eq("workspace_id", ws).eq("person_id", personId);
  }
}

/** The person as an Actor: their role in the Workspace, as for Telegram; a Contact has no membership, so the least role. */
async function actorOf(ws: string, personId: string): Promise<Actor> {
  const member = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  return { personId, workspaceId: ws, role: (member.data?.role as WorkspaceRoleName | undefined) ?? "guest" };
}

/** What a message that picks an ask of the newest answer names: a quoted number, or a pressed button. */
type Pick = { quoted: string; number?: number; pressed?: string };

/** The words of the ask the person picked, rebuilt from the structured offer and what they may see now; null where the
 * message is not the newest answer, offered nothing there, or the Metric is not visible to them any more. */
async function pickedAsk(actor: Actor, pick: Pick): Promise<string | null> {
  const { data } = await db().from("whatsapp_links").select("answer_message_id, answer_asks").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId!).maybeSingle();
  if (!data?.answer_message_id || data.answer_message_id !== pick.quoted || !data.answer_asks) return null;
  const offers = String(data.answer_asks).split("\n");
  if (pick.number !== undefined) return offers[pick.number - 1] ? askOfOffer(actor, offers[pick.number - 1]) : null;
  for (const o of offers) {
    const words = await askOfOffer(actor, o);
    if (words && words.slice(0, 20) === pick.pressed) return words;
  }
  return null;
}

/** What Ask Ziffr did with a message: "answered", "no" where it is not an Ask Ziffr message (a value without a Prompt, a
 * greeting: today's rules), "refused" for a person held back (blocked), "limited" where the person has no turn left or
 * nothing can be sent now. */
type Asked = "answered" | "no" | "refused" | "limited";

/** Answers one message of Ask Ziffr: the router decides (chat-route.ts) and the answers hold only what the person may see.
 * Before any answer is worked out: a blocked person gets nothing (a failure to tell is a refusal), the 24 hours must be open,
 * and the person has a turn of their own on this way, so no work is done for an answer that cannot or may not be sent. */
async function askZiffr(ws: string, personId: string, how: { text: string; waId?: string; messageId?: string } | Pick): Promise<Asked> {
  if (ws === DEMO_WORKSPACE_ID) return "no";
  if ((await personBlockedIn(personId, ws)) || (await heldBack(ws, personId))) return "refused";
  const actor = await actorOf(ws, personId);
  let text: string;
  if ("text" in how) text = how.text;
  else {
    const words = await pickedAsk(actor, how);
    if (!words) return "no";
    text = words;
  }
  const link = await whatsAppLinkOf(ws, personId);
  if (!link || Date.now() - link.lastInboundAt.getTime() >= WHATSAPP_WINDOW_MS) return "limited";
  if (!(await takeCaptureTurn(actor, "whatsapp"))) return "limited";
  const proposal = "text" in how && how.waId && how.messageId ? proposalOf(actor, ws, how.waId, how.messageId, text) : undefined;
  const replies = await answerUnasked(actor, "whatsapp", text.slice(0, 5000), undefined, proposal);
  if (!replies) return "no";
  await sayAnswer(ws, personId, replies);
  return "answered";
}

/** How a Chat Proposal is shown here (spec 0123): WhatsApp has no buttons, so the summary says "Reply YES to this message", and a typed
 * yes that quotes THIS message confirms it (typedProposalPress). The id Meta gives the message is what that quote is matched to. */
function proposalOf(actor: Actor, ws: string, waId: string, sourceMessageId: string, question: string): AskProposal {
  const language = languageOf(question);
  return {
    source: { app: "whatsapp", conversationId: waId, messageId: sourceMessageId },
    show: async (prepared) => {
      const full = `${prepared.summary.text}\n\n${whatsAppAnswerLine(language)}`;
      // WhatsApp's own cleaning (whatsapp-text.ts) drops marks, hidden characters and web-address-like words: where it would change
      // ANY of the text, the proposal is not shown (never sent changed, never cut), as a name might differ from a near-identical one.
      const changed = (await whatsAppSafe())(full) !== full;
      const tell = async (words: string) => {
        if (await heldBack(ws, actor.personId)) return;
        const link = await whatsAppLinkOf(ws, actor.personId);
        if (link) await sendWhatsAppAnswer(ws, link, words, []);
      };
      await showChatProposal(actor, prepared.proposalId, { text: full, room: 4000, language, changed, tell }, async () => {
        const link = await whatsAppLinkOf(ws, actor.personId);
        if (!link || (await heldBack(ws, actor.personId))) return null;
        const sent = await sendWhatsAppAnswer(ws, link, full, []);
        return sent.status === "sent" ? sent.id : null;
      }, async () => { await tell(proposalNotSetUp(language)); });
    },
  };
}

/** What the outcome of an ask is, for the message record. */
function askedOutcome(a: Asked): WhatsAppOutcome {
  return a === "answered" ? "replied" : a === "refused" ? "refused" : "ignored";
}

const LONE_NUMBER_MS = 6 * 3_600_000; // older than this, a number with no quote is not matched to the one waiting Prompt

/** "Forget this" (spec 0128): erases in every place the account is linked, before a held-back person, a switched-off Workspace or the Workspace choice can stop
 * it. One reply, only where nothing holds the person back and the 24 hours are open. Null where the message is not it (or quotes another). */
export async function forgetWhatsApp(places: readonly { ws: string; personId: string }[], m: WhatsAppMessage): Promise<WhatsAppHandled | null> {
  if (m.text === null || m.quoted) return null;
  const said = m.text.trim().slice(0, 5000);
  const routed = routeWords("whatsapp", said, false);
  if (!(routed.step === 2 && routed.command === "forget")) return null;
  const linked = places.filter((p) => p.ws !== DEMO_WORKSPACE_ID);
  const actors = await Promise.all(linked.map((p) => actorOf(p.ws, p.personId)));
  const forgot = await forgetAmong(actors, "whatsapp", said);
  if (!forgot) return null;
  await cancelWaitingAmong(actors, "whatsapp", said);
  if (!forgot.replies) return { outcome: "refused", deliveryId: null };
  for (const { ws, personId } of linked) {
    const link = (await whatsAppSends(ws)) ? await whatsAppLinkOf(ws, personId) : null;
    if (!link || Date.now() - link.lastInboundAt.getTime() >= WHATSAPP_WINDOW_MS) continue;
    await sayAnswer(ws, personId, forgot.replies);
    return { outcome: "replied", deliveryId: null };
  }
  return { outcome: "ignored", deliveryId: null };
}

/** What one message from a person linked in this Workspace does. */
export async function handleWhatsAppMessage(ws: string, personId: string, m: WhatsAppMessage): Promise<WhatsAppHandled> {
  const none: WhatsAppHandled = { outcome: "ignored", deliveryId: null };
  const forgot = await forgetWhatsApp([{ ws, personId }], m);
  if (forgot) return forgot;
  if (!(await whatsAppSends(ws))) return none;
  const said = (m.text ?? "").trim();
  // A change waiting for a plain yes lapses with any other message before anything can answer it; a quoted message or a button press is no plain yes.
  await cancelWaitingAmong([await actorOf(ws, personId)], "whatsapp", m.quoted || m.text === null ? "" : said);
  const quoted = m.quoted ? await quotedDelivery(ws, personId, m.quoted) : null;
  if (STOP.test(said) || (m.pressed !== null && STOP.test(m.pressed.trim()))) return stopThese(ws, personId, quoted?.id ?? null);
  // A reply to the person's own Channel Test (spec 0129): quoting the test message, or a plain message soon after it. Thanked once, read no further.
  // A quote of some other message is never the test's reply.
  if (m.text !== null && (!m.quoted || quoted?.kind === "test") && (await takeChannelTestReply({ workspaceId: ws, personId, channel: "whatsapp", deliveryId: quoted ? quoted.id : undefined }))) {
    await say(ws, personId, await channelTestThanks(ws));
    return { outcome: "replied", deliveryId: null };
  }
  // A typed yes or no that quotes the message showing a Chat Proposal (spec 0123), before anything else is read: only exactly yes, y, ja,
  // no or nein, quoting that very message, from the person it was shown to. Anything else, "yes, but 43" too, is no answer to it: the
  // proposal stays open and the message goes through the ordinary ladder.
  if (m.text !== null && m.quoted && m.id && !quoted) {
    const actor = await actorOf(ws, personId);
    if (!(await personBlockedIn(personId, ws)) && !(await heldBack(ws, personId))) {
      const decided = await typedProposalPress(actor, { text: m.text, quoted: m.quoted, conversationId: m.waId, eventId: m.id });
      if (decided) {
        await sayAnswer(ws, personId, [{ text: decided.sentence, buttons: [] }]);
        return { outcome: "replied", deliveryId: null };
      }
    }
  }
  // A reply button of the newest answer is the ask it names; a press of any other button is not read.
  if (m.text === null && m.pressed !== null && m.quoted) {
    const done = await askZiffr(ws, personId, { quoted: m.quoted, pressed: m.pressed.trim() });
    if (done !== "no") return { outcome: askedOutcome(done), deliveryId: null };
  }
  // Any other button, and anything that is not words: one short answer, not one for every message.
  if (m.text === null) {
    if (m.pressed === null) await hint(ws, personId, "I can only read text. Please reply with words or a number.");
    return { outcome: m.pressed === null ? "hint" : "ignored", deliveryId: null };
  }
  if (m.quoted && quoted) return reply(ws, personId, quoted, said, m.waId);
  if (m.quoted) {
    // A "1", "2" or "3" quoting the newest answer of Ask Ziffr is the ask it offered under that number; nothing else is read.
    const number = /^[1-9]$/.exec(said)?.[0];
    const done = number ? await askZiffr(ws, personId, { quoted: m.quoted, number: Number(number) }) : "no";
    if (done !== "no") return { outcome: askedOutcome(done), deliveryId: null };
    return { outcome: "unknown_message", deliveryId: null };
  }
  // Not a reply to anything: a plain number is for the one Prompt that waits for it, if there is only one.
  const stale = m.at !== undefined && Date.now() - m.at.getTime() > LONE_NUMBER_MS;
  const open = PLAIN_NUMBER.test(said) && !stale ? await openPromptDeliveries(ws, personId) : [];
  if (open.length === 1) return reply(ws, personId, open[0], said, m.waId);
  // The router (chat-router.ts) names what the message is; Ask Ziffr answers what it can (steps 2, 4 and 5). WhatsApp takes
  // no value unasked, so a value and a greeting keep today's hint.
  const routed = routeWords("whatsapp", said, false);
  if (!(routed.step === 2 && routed.command === "greeting")) {
    const done = await askZiffr(ws, personId, { text: said, waId: m.waId, ...(m.id ? { messageId: m.id } : {}) });
    // A person held back or without a turn gets nothing, not even the hint.
    if (done !== "no") return { outcome: askedOutcome(done), deliveryId: null };
  }
  const words = routed.step === 2 && routed.command === "thanks" ? thanksReply(languageOf(said))
    : routed.step === 4 || routed.step === 5 || (routed.step === 2 && routed.command !== "greeting" && routed.command !== "help") ? cannotAnswerHere(languageOf(said))
    : REPLY_TO_MESSAGE;
  await hint(ws, personId, words);
  return { outcome: "hint", deliveryId: null };
}
