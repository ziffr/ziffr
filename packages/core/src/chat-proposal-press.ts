// The press of Yes or No on a Chat Proposal in a chat app (spec 0123, "Confirm"; GLOSSARY: Chat Proposal, Actor, Connection).
// Slack, Telegram and Teams show a proposal with two buttons; WhatsApp has none and takes a typed yes that quotes the proposal.
// This module is what the four adapters share: the button's data, how a press is read, how a proposal is shown (and ended as "not
// shown" where the send fails) and how a press is answered. It decides nothing about who may confirm: the Actor is always the
// PROVEN sender of the press (each adapter's own identity check), and the core's one conditional claim (chat-proposals.ts) binds the
// press to that person, Workspace, app, conversation and message. What a button carries is untrusted: the id and the choice are
// looked at again by the claim, and the language letter changes the wording of the answer only.
import type { Actor } from "./actor";
import { db } from "./db";
import { confirmChatProposal, declineChatProposal, markChatProposalNotShown, openChatProposal, type ChatPress, type ChatPressAnswer } from "./chat-proposals";
import type { SummaryLanguage } from "./chat-proposal-summary";
import { packId, unpackId, type CaptureButton } from "./capture-chat";

/** What a press of a proposal's button carries: `p:<id>:<y|n><e|d>`, 28 characters, inside Telegram's 64 bytes and Teams' limit. */
const PRESS = /^p:([A-Za-z0-9_-]{22}):([yn])([ed])$/;

/** Whether a button's data is one of a proposal's (the gate of each adapter, before the data is read). */
export const isProposalPress = (data: string): boolean => data.startsWith("p:");

/** What a proposal's button said once read: the proposal, the choice and the language of the words to answer in. */
export type ProposalPress = { id: string; choice: "yes" | "no"; language: SummaryLanguage };

/** The Yes and No buttons of a proposal; their words come from the summary the core composed. */
export function proposalButtons(proposalId: string, words: { yes: string; no: string }, language: SummaryLanguage): CaptureButton[] {
  const l = language === "de" ? "d" : "e";
  return [{ label: words.yes, data: `p:${packId(proposalId)}:y${l}` }, { label: words.no, data: `p:${packId(proposalId)}:n${l}` }];
}

/** Reads a button's data strictly: null for anything that is not exactly one of the two buttons of a proposal. */
export function readProposalPress(data: string): ProposalPress | null {
  const m = PRESS.exec(data);
  if (!m) return null;
  const id = unpackId(m[1]);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { id, choice: m[2] === "y" ? "yes" : "no", language: m[3] === "d" ? "de" : "en" };
}

/** Takes a press for the person it came from. `senders` are the Actors the adapter has PROVEN for the presser (one for each
 * Workspace they are linked in, always the same person); the claim finds the one whose person and Workspace the proposal
 * belongs to. Null where none does: the press is ignored and tells the presser nothing about the proposal. */
export async function pressProposal(senders: Actor[], press: ProposalPress, binding: ChatPress): Promise<(ChatPressAnswer & { actor: Actor }) | null> {
  // Loaded here, not at the top: chat-proposal-run reaches ./api, which needs ./workflows, and ./workflows reaches the capture
  // adapters that import this file, so a top-level import is a cycle ("Class extends value undefined").
  const { chatProposalExecutor } = await import("./chat-proposal-run");
  for (const actor of senders) {
    const answer = press.choice === "no"
      ? await declineChatProposal(actor, press.id, binding)
      : await confirmChatProposal(actor, press.id, binding, { executor: chatProposalExecutor({ app: binding.app, language: press.language }) });
    if (!answer.ignored) return { ...answer, actor };
  }
  return null;
}

/** What Ziffr says when a proposal is too long to show whole: it is never cut, as a Yes to a cut summary would confirm more than was read. */
export const proposalTooLong = (language: SummaryLanguage): string => language === "de"
  ? "Das ist zu viel für eine Nachricht, ich habe nichts getan. Schick mir bitte weniger auf einmal oder mach es in Ziffr."
  : "That is too much for one message, so I did nothing. Please ask for fewer at once, or do it in Ziffr.";

/** What Ziffr says when a chat app would change the proposal's words (WhatsApp drops marks and web-address-like words): it is not shown. */
export const proposalWouldChange = (language: SummaryLanguage): string => language === "de"
  ? "Diesen Namen kann ich hier nicht unverändert zeigen, deshalb habe ich nichts eingetragen. Benenne die Kennzahl bitte um oder trag den Wert in Ziffr ein."
  : "I cannot show that name here exactly as it is, so I recorded nothing. Please rename the Metric or enter the value in Ziffr.";

/** What a message says after its buttons were taken away because the proposal could not be opened. */
export const proposalNotSetUp = (language: SummaryLanguage): string => language === "de"
  ? "Das konnte nicht vorbereitet werden, ich habe nichts eingetragen. Schick es bitte noch einmal."
  : "That could not be set up, so I recorded nothing. Please send it again.";

/** Shows a prepared proposal: `send` puts it in the chat and returns the id of the message that carries it, or null where it could
 * not be sent. Only a sent message makes the proposal open (confirmable for ten minutes); else it ends as "not shown" and what it
 * held against the cap is given back. `shown.text` is EXACTLY the text the chat will carry, with the room the chat has for it: a
 * text that does not fit, or that the chat would change (`changed`), is never cut or altered, since a person could say yes to what
 * they did not read; the proposal ends as not shown and `tell` says so in Ziffr's own words. `withdraw` takes the buttons off a
 * message that was sent but whose proposal could not be opened, so no dead Yes stays in the chat. */
export async function showChatProposal(
  actor: Actor, proposalId: string,
  shown: { text: string; room: number; language: SummaryLanguage; changed?: boolean; tell: (words: string) => Promise<unknown> },
  send: () => Promise<string | null>, withdraw?: (messageId: string) => Promise<unknown>,
): Promise<boolean> {
  if (shown.text.length > shown.room || shown.changed) {
    await markChatProposalNotShown(actor, proposalId).catch(() => false);
    await shown.tell(shown.changed ? proposalWouldChange(shown.language) : proposalTooLong(shown.language)).catch(() => undefined);
    return false;
  }
  let messageId: string | null = null;
  try { messageId = await send(); } catch { messageId = null; }
  if (messageId && messageId.length <= 200 && (await openChatProposal(actor, proposalId, messageId).catch(() => false))) return true;
  await markChatProposalNotShown(actor, proposalId).catch(() => false);
  if (messageId && withdraw) await withdraw(messageId).catch(() => undefined);
  return false;
}

/** The only words that answer a proposal in WhatsApp: no "yes, but 43", no other sentence. */
const TYPED: Record<string, { choice: "yes" | "no"; language: SummaryLanguage }> = {
  yes: { choice: "yes", language: "en" }, y: { choice: "yes", language: "en" }, no: { choice: "no", language: "en" },
  ja: { choice: "yes", language: "de" }, nein: { choice: "no", language: "de" },
};

/** Reads typed words as an answer to a proposal: exactly one of the words, in any case, with at most one full stop or mark. */
export function readTypedAnswer(text: string | null | undefined): { choice: "yes" | "no"; language: SummaryLanguage } | null {
  if (!text || text.length > 12) return null;
  return TYPED[text.trim().replace(/[.!]$/, "").toLowerCase()] ?? null;
}

/** WhatsApp (no buttons): a typed yes or no counts only if it quotes the message that shows the proposal, comes from the sender
 * of the proposal in the same conversation, and finds the proposal open. Null where the words are no answer to one (the message
 * then goes through the ordinary ladder untouched); else the answer to say. The event id is the WhatsApp message id of the reply. */
export async function typedProposalPress(actor: Actor, input: { text: string | null | undefined; quoted: string | null | undefined; conversationId: string; eventId: string | undefined }): Promise<(ChatPressAnswer & { actor: Actor }) | null> {
  const said = readTypedAnswer(input.text);
  if (!said || !input.quoted || input.quoted.length > 200 || !input.eventId || input.eventId.length > 200) return null;
  // Exact equality filters only; a quote of any other message finds nothing.
  const { data } = await db().from("chat_proposals").select("id").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId)
    .eq("app", "whatsapp").eq("conversation_id", input.conversationId).eq("message_id", input.quoted).eq("state", "open").gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!data) return null;
  const binding: ChatPress = { app: "whatsapp", conversationId: input.conversationId, messageId: input.quoted, eventId: input.eventId };
  return pressProposal([actor], { id: String(data.id), choice: said.choice, language: said.language }, binding);
}

/** The line that tells a WhatsApp reader how to answer, added under the summary (no buttons there). */
export const whatsAppAnswerLine = (language: SummaryLanguage): string => (language === "de" ? "Antworte mit JA auf diese Nachricht, oder mit NEIN." : "Reply YES to this message, or NO.");
