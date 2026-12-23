// Routing a reply to a Delivery (spec 0004, spec 0007, spec 0016, spec 0064; GLOSSARY: Delivery, Prompt, Thread,
// Correction), whichever real Connector it came back through. The Connector has already checked that the reply is from
// the person the Delivery went to; this takes it where it belongs: a reply to a request, for one figure or several, to
// the reply reading (prompt-reply.ts), a reply about a question or task into its Thread, a "Correction:" line as a
// proposed Correction.
import { takeApprovalsReply } from "./approval-digest";
import { correctionHelp, parseReply } from "./connectors/index";
import { db } from "./db";
import { formatExact } from "./format";
import { questionsSentAs } from "./note-question";
import { takePromptReply, withoutFormLinks, type OfferChoice, type PromptReplyOutcome } from "./prompt-reply";
import { quotedSentence } from "./quoted-words";
import { isSentFrom } from "./reply-cleaning";
import { offerAnsweredAs } from "./reply-offers";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { postReply } from "./threads";
import { personBlockedIn } from "./user-block";
import { getMetrics } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** How long a reply address works, in days. */
export const REPLY_DAYS = 30;

/** A Delivery a reply came back for, as stored. */
export type RepliedDelivery = { id: number; workspace_id: string; recipient_id: string; kind: string; action_id: number | null; prompt_id: number | null; combined?: boolean | null };

/** Where a reply came from: its Source, the sender as that Source knows them, and how to answer them there. */
export type ReplyChannel = {
  source: "mail" | "slack" | "teams" | "telegram" | "whatsapp";
  sender: string;
  /** The recipient, when the Connector proved who wrote (Slack signs it, Telegram sends it with the webhook's
   * secret); else they are recognised by `sender`. */
  provenPersonId?: string;
  /** The answer is read on the page that confirms a Held Reply, not sent: it is given also where an email would not
   * be, and asks for no note, since that page had a field for it. */
  onPage?: boolean;
  /** The notes typed on that page, by figure number: untrusted. */
  notes?: Record<number, string>;
  /** The Prompts of the question this reply answers, where the way says which message it replies to. */
  about?: number[];
  /** By email: the offer mark of the address the reply was sent to, or null for an address without one. */
  offerTag?: string | null;
  /** `link` is the address Ziffr put at the end of its answer, which an email draws as its button. `bare` says a chat
   * shows the words alone, `invites` that they ask for a further reply (an email then carries the reply address), and
   * `ask` that they end with the question for a note, which a chat gives its reply box or buttons. A chat may answer
   * with the id of the message it sent, where a reply or a button can name it. */
  answer: (subject: string, text: string, link?: string, how?: { bare?: boolean; invites?: boolean; ask?: boolean; offerTag?: string }) => Promise<number | string | void>;
};

/** What became of a reply. */
export type RouteOutcome = PromptReplyOutcome | "replied" | "corrected";

/** Whether a Delivery asks for one figure or several, so that a reply to it is read as values and notes. */
export const asksForValues = (d: Pick<RepliedDelivery, "kind" | "prompt_id" | "combined">): boolean => d.kind === "prompt" && Boolean(d.prompt_id || d.combined);

/** Takes one reply to a Delivery from the person it went to. `offers` says what becomes of an offer a note makes. */
export async function routeReply(d: RepliedDelivery, reply: string, via: ReplyChannel, submission: SubmissionEffects = submissionEffects, offers: OfferChoice = "keep"): Promise<RouteOutcome> {
  const text = withoutFormLinks(reply);
  // A Blocked User's reply changes nothing and is not answered (spec 0066).
  if (await personBlockedIn(d.recipient_id, d.workspace_id)) return "refused";
  // An Alert is never answerable (spec 0032): nothing said back to it is a value, a reply or a Correction.
  if (d.kind === "alert" || d.kind === "heads_up") {
    await via.answer("Not recorded", d.kind === "alert" ? "Alerts cannot be answered; open the Metric in Ziffr." : "Heads-ups cannot be answered; open Ziffr.");
    return "refused";
  }
  // The one message that lists the values waiting for an Approver is answered by line (spec 0080 ticket 16), and by nothing
  // else: no value, "yes" offer or note is read from it.
  if (d.kind === "approvals") return takeApprovalsReply(d, text, via);
  // Nor is a Checklist Item's message (spec 0045).
  if (d.kind === "checklist") {
    await via.answer("Not recorded", "A checklist message cannot be answered; open the Workflow in Ziffr.");
    return "refused";
  }
  // Nor is a Test Message (spec 0052): it asks for nothing.
  if (d.kind === "test") {
    await via.answer("Not recorded", "This was a test message; nothing is recorded from a reply.");
    return "refused";
  }
  // Nor is the message that tells someone a value was entered for them (spec 0046): they replace it in Ziffr.
  if (d.kind === "filled_in") {
    await via.answer("Not recorded", "This message cannot be answered; to replace the value, open the Metric in Ziffr.");
    return "refused";
  }
  if (asksForValues(d)) {
    const done = await takePromptReply(d, text, via, { submission, offers, ask: !via.onPage && via.source !== "teams", typed: via.notes });
    // A message with several figures counts as answered once each is in, which closing its Prompts sees to.
    if (done.outcome === "recorded" && !d.combined) await db().from("deliveries").update({ status: "answered" }).eq("id", d.id);
    // The person learns what became of their reply. A saved note with nothing else to say sends no email back.
    if (done.text && !(via.source === "mail" && done.noEmail && !via.onPage)) {
      const sent = await via.answer(done.subject, done.text, done.link, { bare: done.bare, invites: done.invites, ask: Boolean(done.asked), offerTag: done.offerTag });
      if (done.offered && typeof sent === "number") await offerAnsweredAs(d.workspace_id, d.id, sent);
      if (done.asked && sent !== undefined && sent !== null) await questionsSentAs(d.workspace_id, d.id, done.asked, String(sent));
    }
    return done.outcome;
  }
  if (d.action_id) {
    const { body, correction, unclear } = parseReply(text, await numberStyleOf(d.workspace_id));
    if ((!body || body.split("\n").every((l) => !l.trim() || isSentFrom(l.trim()))) && correction === null) {
      // A mailed reply that was taken is always answered, with the reply address so the next try works the same. Automatic
      // mail never gets here (receiveEmail drops it first) and the reply limits still count.
      if (via.source === "mail" && !via.onPage) await via.answer("Nothing was added", "Nothing was added: your reply had no text above the quoted message.", undefined, { invites: true });
      return "empty";
    }
    const { did, metricId, said } = await postReply(d.workspace_id, d.action_id, d.recipient_id, body, correction, { type: via.source === "mail" ? "email" : via.source },
      // A Correction that could not be read decides nothing: "approved" above it must not approve the figure it disputes.
      !unclear);
    await db().from("deliveries").update({ status: "answered" }).eq("id", d.id);
    // The person reads back what was added, their own words only (quoted-words.ts). By email it carries no reply
    // address, and like all of Ziffr's mail it is marked automatic, so two machines cannot keep each other talking.
    // A Correction's answer names the number, exactly; a reply that decided the task says that, not that it was added.
    const metric = correction === null ? undefined : (await getMetrics(d.workspace_id)).find((m) => m.id === metricId);
    const number = correction === null ? "" : metric ? formatExact(metric, correction, await numberStyleOf(d.workspace_id)) : String(correction);
    // A decision is told in the engine's own words, so nothing reads as published or decided that was not.
    const added = { approved: "Approval given", sent_back: "Sent back", done: "Marked done", confirmed: "Confirmed", passed_on: "Passed to an Approver", corrected: `Corrected to ${number}`, posted: correction === null ? "Added to the Thread" : `Proposed ${number} as a Correction in the Thread` }[did];
    const words = quotedSentence(body || text);
    // The words are posted either way; a number that could not be read is said, so it is not thought to be proposed.
    if (unclear) await via.answer("No correction proposed", `${added}: ${words} ${correctionHelp(unclear)}`, undefined, { bare: true, invites: via.source === "mail" && !via.onPage });
    else await via.answer(added, said !== undefined ? `${did === "corrected" ? `${added}. ` : ""}${sentence(said)} Your words: ${words}` : `${added}: ${words}`, undefined, { bare: true });
    return correction === null ? "replied" : "corrected";
  }
  return "unknown_token";
}

/** The engine's words as a sentence of their own; nothing for none. */
const sentence = (said: string) => (said ? `${said.charAt(0).toUpperCase()}${said.slice(1).replace(/\.?$/, ".")}` : "");
