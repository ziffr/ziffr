// What a chat app does with an open question (spec 0119, Phase 2, ticket "channel wiring"; GLOSSARY: Ask Ziffr, Model Key, Chat
// Connection): step 5 of the router, for a direct message of a linked person, in Slack, Telegram, Teams and WhatsApp alike. Where
// the Workspace has the add-on and a working key switched on, the person is told at once ("One moment, I am looking…"), the model
// loop runs in the background and its composed answer is sent as a normal reply through the channel's own send function (so every
// reply limit, Outbox and held-back rule applies); otherwise the caller gives the fixed "I cannot answer that here" reply.
// Visibility: the hook gets only the Actor, the Workspace, the question (cut to 300 characters) and the app; nothing of the Model
// Key or of a provider's error text is logged or sent here: failures are said in our own fixed words.
import type { Actor } from "./actor";
import { askAvailableFor, askWithOwnKey, type AskOwnKeyResult, type AskSource } from "./ask-ziffr-hook";
import type { CaptureChat, CaptureReply } from "./capture-chat";
import { CHAT_QUESTION_CHARS, languageOf } from "./chat-router";
import { cannotAnswerFor } from "./chat-say-for";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { markChatProposalNotShown } from "./chat-proposals";
import { sendingHeldBack } from "./user-block";

/** The hard limit of one question, in milliseconds: the loop's own 30 s cap plus a short margin; past it the person gets the plain slow-provider line. */
export const ASK_HARD_LIMIT_MS = 35_000;
/** How long a person's place is held if nobody gives it back (a crashed process): longer than the hard limit. */
export const ASK_LEASE_SECONDS = 45;

type Lang = "en" | "de";
const say = (language: Lang, en: string, de: string): string => (language === "de" ? de : en);

/** The short line sent at once, before the model loop runs. */
export const askAcknowledged = (language: Lang): string => say(language, "One moment, I am looking…", "Einen Moment, ich schaue nach…");
/** Said to a second question while the first of the same person still runs; it is neither queued nor counted. */
export const askStillBusy = (language: Lang): string => say(language, "I am still on your last question.", "Ich bin noch bei deiner letzten Frage.");
/** Said where the loop cannot answer in time or fails: never a word of the provider's. */
export const askSlow = (language: Lang): string =>
  say(language, "Your provider is slow right now; try again in a minute.", "Dein Anbieter antwortet gerade langsam; versuche es in einer Minute noch einmal.");

type Later = (work: () => Promise<void>) => void;
const KEY = Symbol.for("ziffr.chat-later");
const slot = (): { later?: Later } => {
  const g = globalThis as Record<symbol, unknown>;
  return (g[KEY] ??= {}) as { later?: Later };
};

/** Registers how background work is started after a webhook has been answered (`after()` of the web app), once at start. Without it the work is awaited. */
export function registerChatLater(later: Later): void {
  slot().later = later;
}

/** Takes the person's one place; the time it was taken (to give back with), or null where a question of theirs is running or it cannot be told. */
async function takePlace(actor: Actor): Promise<string | null> {
  const { data, error } = await db().rpc("ask_take_slot", { p_workspace: actor.workspaceId, p_person: actor.personId, p_lease_seconds: ASK_LEASE_SECONDS });
  return !error && typeof data === "string" ? data : null;
}

/** Gives back the place taken at `started`; a later run's place (after this one's lease ran out) stays. A failure only means the lease runs out. */
async function givePlaceBack(actor: Actor, started: string): Promise<void> {
  try {
    await db().rpc("ask_release_slot", { p_workspace: actor.workspaceId, p_person: actor.personId, p_started: started });
  } catch {
    // The lease ends it.
  }
}

/** What a chat app gives to let the model prepare a change (spec 0123, ticket 5 wires it): the message of this turn, and how to show a prepared proposal. */
export type AskProposal = { source: AskSource; show: (prepared: Extract<AskOwnKeyResult, { kind: "proposal" }>) => Promise<void> };

/** Whether a composed answer is only "Part of this I could not check, so please look at it in Ziffr before relying on it." (no figure, the reading fully blanked): useless on its own. The words are those of ee/ask-ziffr compose.ts, pinned by a test there. */
export function isOnlyUnchecked(text: string): boolean {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && l !== "My reading (the assistant's words, not Ziffr's):");
  return lines.length > 0 && lines.every((l) => l === "Part of this I could not check, so please look at it in Ziffr before relying on it.");
}

/** Runs the loop once, as the asker, within the hard limit; the text to send, in our own words where it fails. */
async function answer(actor: Actor, chat: CaptureChat | "whatsapp", question: string, language: Lang, proposal?: AskProposal): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The model call itself is not cancelled from here: the loop's own 30 s cap (CAPS.wallMs) is what ends the run; this limit only frees the person.
    const slow = new Promise<"slow">((resolve) => { timer = setTimeout(() => resolve("slow"), ASK_HARD_LIMIT_MS); });
    const result = await Promise.race([askWithOwnKey({ actor, workspaceId: actor.workspaceId, question: question.slice(0, CHAT_QUESTION_CHARS), app: chat, ...(proposal ? { source: proposal.source } : {}) }), slow]);
    if (result === "slow") return askSlow(language);
    // A prepared Chat Proposal is shown by the chat app's own function (with its Yes and No); nothing else is sent for it.
    if (result.kind === "proposal") {
      if (!proposal) return cannotAnswerFor(actor, chat, question, language);
      // Asked again BEFORE showing: the person may have been blocked while the model worked. A proposal that is not shown ends as "not shown", so its reservation is given back.
      if ((await sendingHeldBack(actor.workspaceId, actor.personId)) !== null) {
        await markChatProposalNotShown(actor, result.proposalId).catch(() => false);
        return null;
      }
      await proposal.show(result);
      return null;
    }
    // Only the "could not check" line is no answer: the fixed words say what does work (never a cause is stated).
    return result.kind === "answered" && !isOnlyUnchecked(result.text) ? result.text : cannotAnswerFor(actor, chat, question, language);
  } catch {
    // Nothing of the error is kept: it could repeat a key's start or a request id.
    return askSlow(language);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Step 5 for one open question of a linked person in a direct message. Returns the replies to send now, or null where the caller gives the
 * fixed "I cannot answer that here" reply (no way to send later, the person is blocked or held back, the add-on, a key or the Installation's
 * switch is missing). With `later` (a way to send a message to this person) it acknowledges, runs the loop in the background and sends the
 * answer through `later`, returning no replies of its own; WhatsApp passes none and gets the answer back to send itself, inside its window. */
export async function askInChat(actor: Actor, chat: CaptureChat | "whatsapp", text: string, later?: (replies: CaptureReply[]) => Promise<void>, proposal?: AskProposal): Promise<CaptureReply[] | null> {
  if (actor.workspaceId === DEMO_WORKSPACE_ID || actor.key || !actor.personId) return null;
  if (!later && chat !== "whatsapp") return null;
  const language = languageOf(text);
  // Fails closed: a person who is blocked, paused by their Organisation or whose state cannot be read gets nothing, as for every Delivery.
  if ((await sendingHeldBack(actor.workspaceId, actor.personId)) !== null) return null;
  if (!(await askAvailableFor(actor))) return null;
  const started = await takePlace(actor);
  if (!started) return [{ text: askStillBusy(language), buttons: [] }];
  const question = text.slice(0, CHAT_QUESTION_CHARS);
  // A message that had to be cut is not read whole: the numbers and the Metric are checked against the cut text, so no change is proposed for it.
  if (text.length > CHAT_QUESTION_CHARS) proposal = undefined;
  if (!later) {
    try {
      const said = await answer(actor, chat, question, language, proposal);
      return said === null ? [] : [{ text: said, buttons: [] }];
    } finally {
      await givePlaceBack(actor, started);
    }
  }
  const work = async () => {
    try {
      const said = await answer(actor, chat, question, language, proposal);
      // Asked again just before sending: the person may have been blocked while the model worked.
      if (said !== null && (await sendingHeldBack(actor.workspaceId, actor.personId)) === null) await later([{ text: said, buttons: [] }]);
    } catch {
      console.error("Ask Ziffr: the answer could not be sent.");
    } finally {
      await givePlaceBack(actor, started);
    }
  };
  try {
    await later([{ text: askAcknowledged(language), buttons: [] }]);
  } catch {
    await givePlaceBack(actor, started);
    throw new Error("The acknowledgement could not be sent.");
  }
  const defer = slot().later;
  if (defer) {
    try {
      defer(work);
      return [];
    } catch {
      // Not in a request that can defer (or already deferred): the work runs here.
    }
  }
  await work();
  return [];
}
