// What a chat app says to a message of a person it knows, once the router has decided what the message is (spec 0119;
// GLOSSARY: Ask Ziffr, Quick add, Kept Message, Chat Connection). chat-router.ts decides, purely; this file reads the
// person's own Metric names for it and makes the answer for every step Quick add does not take. The adapters (Slack,
// Telegram, Teams, WhatsApp) only call it, so none of them decides the order.
// Visibility: the Metrics read are those the person submits to and may name in Quick add (candidatesOf), as Quick add
// reads them; no value is read, and the answer names only a Metric the person's own words already named. Nothing is
// recorded here: "Did you mean to record 42 for Revenue?" keeps the words as a Kept Message of the person, and only a
// press of Yes records, through the same choice button and checks as any Quick add choice. Step 4 is answered by
// chat-answers.ts from the Metrics the person sees (never a hidden one); step 5 gets the one fixed reply of the spec.
import type { Actor } from "./actor";
import { candidatesOf, capturedWords, contextOf, figuresOf } from "./capture";
import { didYouMeanButtons, type CaptureChat, type CaptureReply } from "./capture-chat";
import { askInChat, type AskProposal } from "./ask-chat";
import { chatWish, howToSay } from "./chat-say";
import { cannotAnswerFor } from "./chat-say-for";
import { helpText, myMetricsAnswer, siteOf, namedSeveral, notAnsweredAnswer, oneMetricAnswer, roundupAnswer, severalMetrics, looksLikeLookup, undoAnswer, unknownMetric, visibleFigures, weekAnswer, whyAnswer } from "./chat-answers";
import { askPersonInChat } from "./chat-ask-person";
import type { ActingChat } from "./chat-waiting";
// chat-home and chat-waiting reach the workflow and delivery modules, which reach this one: they are loaded when needed, not at the top, to avoid an import cycle.
import { cancelWaitingChange } from "./chat-waiting-cancel";
const waiting = () => import("./chat-waiting");
const home = () => import("./chat-home");
import { forgetDialog, rememberTurn } from "./ask-dialog";
import { CHAT_QUESTION_CHARS, createMetricReply, didYouMeanWords, forgottenReply, languageOf, notForgottenReply, routeMessage, routeWords, thanksReply } from "./chat-router";
import { listKeptMessages, settleKeptMessage } from "./kept-messages";
import { getMetrics } from "./workspace-data";
import { sendingHeldBack } from "./user-block";

const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];

/** "Forget this" asked in words (the router decides), for every Workspace of the person that is given: null for any other message. It deletes in each
 * Workspace, and the success words are the answer only when EVERY deletion worked (else the failure words). `replies` is null where nothing may be
 * said: a blocked or held-back person may still erase their own turns, but is not messaged (a check that fails counts as blocked). The adapters call it
 * before Quick add, capture, turn and Workspace gates, because the notice promises a person can erase at any time; no model, no turn counted. */
export async function forgetAmong(actors: readonly Actor[], chat: CaptureChat | "whatsapp", text: string): Promise<{ replies: CaptureReply[] | null } | null> {
  const routed = routeWords(chat, text, false);
  if (routed.step !== 2 || routed.command !== "forget" || !actors.length) return null;
  const language = languageOf(text);
  const done = await Promise.all(actors.map(async (a) => {
    try { await forgetDialog(a, chat); return true; } catch { return false; }
  }));
  const mute = (await Promise.all(actors.map(async (a) => { try { return Boolean(await sendingHeldBack(a.workspaceId, a.personId)); } catch { return true; } }))).some(Boolean);
  return { replies: mute ? null : plain(done.every(Boolean) ? forgottenReply(language) : notForgottenReply(language)) };
}

/** The answers to a message that Quick add does not take, or null where Quick add takes it (a value nobody asked for,
 * as today). A question is never taken as a value. */
export async function answerUnasked(actor: Actor, chat: CaptureChat | "whatsapp", text: string, later?: (replies: CaptureReply[]) => Promise<void>, proposal?: AskProposal): Promise<CaptureReply[] | null> {
  const startedAt = new Date();
  // A change waiting for a plain yes (spec 0119) is cancelled by any other message.
  await cancelWaitingChange(actor, chat as ActingChat, text);
  const replies = await answerByRules(actor, chat, text, later, proposal);
  // A turn a rule answered about one named Metric is remembered too (spec 0128); a Round-up, week or owed list names its Metrics nowhere, so it is not (fail closed). Not a greeting, thanks, help, a list, an
  // undo, "forget this", a Quick add question or the model's own answer (the loop remembers that itself).
  if (replies?.length && ruleAnswered.has(replies)) await rememberTurn(actor, chat, { metricIds: ruleAnswered.get(replies), question: text.slice(0, CHAT_QUESTION_CHARS), answer: replies.map((r) => r.text).join("\n"), startedAt });
  return replies;
}

/** The reply lists a rule made that are worth remembering; a list is marked here when the rule that made it is one of the remembered ones. */
const ruleAnswered = new WeakMap<CaptureReply[], number[]>();
/** Marks a reply as one to remember, with the ids of the Metrics it used; a rule that cannot name them is not marked, so its turn is not stored. */
const remembered = (replies: CaptureReply[], metricIds: number[]): CaptureReply[] => { ruleAnswered.set(replies, metricIds); return replies; },
  withMetric = (replies: CaptureReply[], metricId: number | null): CaptureReply[] => (metricId === null ? replies : remembered(replies, [metricId]));

async function answerByRules(actor: Actor, chat: CaptureChat | "whatsapp", text: string, later?: (replies: CaptureReply[]) => Promise<void>, proposal?: AskProposal): Promise<CaptureReply[] | null> {
  // WhatsApp has no Quick add (spec 0077): its step 3 stays the rule of whatsapp-reply.ts, so it is never answered here, and
  // it has nothing of its own to undo (a value there only answers a Prompt). Its answers carry follow-up asks as `buttons`
  // (label only), which whatsapp-send.ts offers as reply buttons or numbered words.
  const app = chat as CaptureChat;
  const whatsapp = chat === "whatsapp";
  // `data` is the structured offer (ask kind, with the Metric id for a why); only that is kept by WhatsApp, never a name.
  const de = languageOf(text) === "de" ? ":de" : "";
  const asks = (...offers: [string, string][]) => (replies: CaptureReply[]): CaptureReply[] => (whatsapp && replies.length ? [...replies.slice(0, -1), { ...replies[replies.length - 1], buttons: offers.map(([label, data]) => ({ label, data: data + de })) }] : replies);
  const L = (en: string, ger: string): string => (languageOf(text) === "de" ? ger : en);
  const MY_WEEK: [string, string] = [L("My week", "Meine Woche"), "my_week"];
  const HOW: [string, string] = [L("How are we doing?", "Wie läuft es?"), "how"];
  const WAITING: [string, string] = [L("What is waiting for me", "Was wartet auf mich"), "waiting"];
  const NOT_ANSWERED: [string, string] = [L("Who has not answered", "Wer hat nicht geantwortet"), "who_not_answered"];
  const [{ mine }, context] = await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]);
  const figures = figuresOf(mine);
  const routed = routeMessage({ app: chat, text, reply: false, figures, context });
  const language = languageOf(text);
  const cannot = async () => plain(await cannotAnswerFor(actor, chat, text, language));
  if (routed.step === 1) return null;
  if (routed.step === 3 && routed.kind === "unasked_value") return null;
  if (routed.step === 3 && whatsapp) return null;
  if (routed.step === 3) {
    const metric = (await getMetrics(actor.workspaceId)).find((m) => m.id === routed.metricId);
    if (!metric) return await cannot();
    // Kept so that a yes can record it: the words read as one value for this Metric, which capture checks again.
    await settleKeptMessage(actor, { message: routed.keep, way: app, picked: false, values: 1 }, [{ kind: "which_metric", choices: [], part: 0, words: routed.keep }]);
    const kept = (await listKeptMessages(actor)).find((k) => k.message === routed.keep);
    const words = (await capturedWords(actor, routed.keep))[0];
    if (!kept || words === undefined) return await cannot();
    return [{
      text: didYouMeanWords(language, routed.number, metric.name),
      buttons: didYouMeanButtons(kept.id, metric.id, words, language === "de" ? { yes: "Ja, erfassen", no: "Nein, nicht erfassen" } : { yes: "Yes, record it", no: "No, do not record it" }),
    }];
  }
  // Asking a person by typing (spec 0123): a request that names no person we know goes on to the model like any open question.
  if (routed.step === 2 && routed.command === "ask_person") {
    const asked = await askPersonInChat(actor, chat as "slack" | "teams" | "telegram" | "whatsapp", text, language);
    if (asked) return asked;
    return (routed.step === 2 ? await askInChat(actor, chat, text, later, proposal) : null) ?? await cannot();
  }
  if (routed.step === 2 && routed.command === "thanks") return plain(thanksReply(language));
  if (routed.step === 2) {
    // A greeting or a call for help ("how can you help me") gets what works, with or without a model key.
    if (routed.command === "help" || routed.command === "greeting") return plain(helpText(language));
    if (routed.command === "create_metric") return plain(createMetricReply(language, await siteOf()));
    if (routed.command === "my_metrics") {
      const list = await myMetricsAnswer(actor, language);
      return routed.argument === "help" ? [...list, ...plain(helpText(language))] : list;
    }
    if (routed.command === "undo") return whatsapp ? plain(language === "de" ? "Ich finde keinen Wert von dir von hier, der sich jetzt zurücknehmen lässt." : "I find no value of yours from here that can be taken back now.") : undoAnswer(actor, app, language);
    if (routed.command === "forget") {
      // Normally answered before this (forgetAmong); kept for a way that reaches here.
      const r = await forgetAmong([actor], chat, text);
      return r?.replies ?? plain(notForgottenReply(language));
    }
    if (routed.command === "round_up") return asks(MY_WEEK, NOT_ANSWERED)(await roundupAnswer(actor, routed.period, language));
    if (routed.command === "my_week") return asks(HOW)(await weekAnswer(actor, language));
    if (routed.command === "waiting") return asks(HOW)(await (await waiting()).waitingAnswer(actor, chat as ActingChat, language));
    if (routed.command === "act") return (await (await waiting()).actOnWaiting(actor, chat, routed.argument, language)) ?? await cannot();
    return await cannot();
  }
  // Step 4 reads the Metrics the person sees, not only those they submit to; only a step-4 result of that is taken.
  const { figures: visible } = await visibleFigures(actor);
  const wider = routeMessage({ app: chat, text, reply: false, figures: visible, context });
  if (wider.step === 4) {
    if (wider.shape === "home") return asks(WAITING, MY_WEEK)(await (await home()).homeAnswer(actor, language));
    if (wider.shape === "round_up") return asks(MY_WEEK, NOT_ANSWERED)(await roundupAnswer(actor, null, language));
    if (wider.shape === "my_week") return asks(HOW)(await weekAnswer(actor, language));
    if (wider.shape === "who_not_answered") return notAnsweredAnswer(actor, language);
    if (wider.shape === "one_metric") {
      const name = whatsapp ? (await visibleFigures(actor)).metrics.find((m) => m.id === wider.metricId)?.name : undefined;
      const follow: [string, string][] = name ? [[language === "de" ? `Warum ${name}?` : `Why did ${name} change?`, `why=${wider.metricId}`]] : [];
      return withMetric(asks(...follow, HOW, MY_WEEK)(await oneMetricAnswer(actor, wider.metricId, wider.periodWords, language)), wider.metricId);
    }
    if (wider.shape === "why") return (await whyAnswer(actor, wider.metricId, language).then((r) => r && withMetric(asks(HOW, MY_WEEK)(r), wider.metricId))) ?? await cannot();
  }
  // A name that fits several Metrics, or a Metric with a period that is not one the person may see: said, never guessed.
  if (text.length <= CHAT_QUESTION_CHARS && !/\p{Nd}/u.test(text)) {
    const several = await namedSeveral(actor, text);
    if (several.length) return severalMetrics(language, several);
    if (await looksLikeLookup(actor, text)) return unknownMetric(language);
  }
  // Step 5: an open question of a linked person in a direct message goes to the paid code (ask-chat.ts: one at a time, acknowledged at
  // once, answered in the background through `later`), where `ee/ask-ziffr` is part of this Installation, the plan includes it and the
  // Workspace has a key on. `later` is how the caller sends a message to this person afterwards; WhatsApp passes none and answers inline.
  // A wordy "undo", correction or "stop" is answered with the exact word to send, without the model; nothing is changed.
  if (chatWish(text) && !/^(?:how|what|why|wie|was|warum)\b/i.test(text.trim())) {
    const say = howToSay(text, figures, context, language, { guess: false, undo: !whatsapp, values: !whatsapp });
    if (say) return plain(`${language === "de" ? "Ich habe nichts geändert." : "I have not changed anything."}\n${say}`);
  }
  if (routed.step === 5) {
    const asked = await askInChat(actor, chat, text, later, proposal);
    if (asked) return asked;
  }
  // Commands that have no code yet, the shapes of step 4 and everything else.
  return await cannot();
}

/** The words of an ask offered by an earlier WhatsApp answer, rebuilt from its structured offer ("my_week", "why=<Metric id>",
 * with ":de" for German) and from the Metrics the person sees now; null where the Metric is no longer visible to them. */
export async function askOfOffer(actor: Actor, offer: string): Promise<string | null> {
  const de = offer.endsWith(":de");
  const kind = de ? offer.slice(0, -3) : offer;
  if (kind === "my_week") return de ? "Meine Woche" : "My week";
  if (kind === "waiting") return de ? "Was wartet auf mich" : "What is waiting for me";
  if (kind === "how") return de ? "Wie läuft es?" : "How are we doing?";
  if (kind === "who_not_answered") return de ? "Wer hat nicht geantwortet" : "Who has not answered";
  if (!kind.startsWith("why=")) return null;
  const name = (await visibleFigures(actor)).metrics.find((m) => String(m.id) === kind.slice(4))?.name;
  return name ? (de ? `Warum ${name}?` : `Why did ${name} change?`) : null;
}
