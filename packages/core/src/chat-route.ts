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
import { askWithOwnKey } from "./ask-ziffr-hook";
import { helpText, namedSeveral, notAnsweredAnswer, oneMetricAnswer, roundupAnswer, severalMetrics, looksLikeLookup, undoAnswer, unknownMetric, visibleFigures, weekAnswer, whyAnswer } from "./chat-answers";
import { CHAT_QUESTION_CHARS, cannotAnswerHere, didYouMeanWords, languageOf, routeMessage, thanksReply } from "./chat-router";
import { listKeptMessages, settleKeptMessage } from "./kept-messages";
import { getMetrics } from "./workspace-data";

const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];

/** The answers to a message that Quick add does not take, or null where Quick add takes it (a value nobody asked for,
 * as today). A question is never taken as a value. */
export async function answerUnasked(actor: Actor, chat: CaptureChat | "whatsapp", text: string): Promise<CaptureReply[] | null> {
  // WhatsApp has no Quick add (spec 0077): its step 3 stays the rule of whatsapp-reply.ts, so it is never answered here, and
  // it has nothing of its own to undo (a value there only answers a Prompt). Its answers carry follow-up asks as `buttons`
  // (label only), which whatsapp-send.ts offers as reply buttons or numbered words.
  const app = chat as CaptureChat;
  const whatsapp = chat === "whatsapp";
  const asks = (...labels: string[]) => (replies: CaptureReply[]): CaptureReply[] => (whatsapp && replies.length ? [...replies.slice(0, -1), { ...replies[replies.length - 1], buttons: labels.map((label) => ({ label, data: "" })) }] : replies);
  const [{ mine }, context] = await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]);
  const figures = figuresOf(mine);
  const routed = routeMessage({ app: chat, text, reply: false, figures, context });
  const language = languageOf(text);
  if (routed.step === 1) return null;
  if (routed.step === 3 && routed.kind === "unasked_value") return null;
  if (routed.step === 3 && whatsapp) return null;
  if (routed.step === 3) {
    const metric = (await getMetrics(actor.workspaceId)).find((m) => m.id === routed.metricId);
    if (!metric) return plain(cannotAnswerHere(language));
    // Kept so that a yes can record it: the words read as one value for this Metric, which capture checks again.
    await settleKeptMessage(actor, { message: routed.keep, way: app, picked: false, values: 1 }, [{ kind: "which_metric", choices: [], part: 0, words: routed.keep }]);
    const kept = (await listKeptMessages(actor)).find((k) => k.message === routed.keep);
    const words = (await capturedWords(actor, routed.keep))[0];
    if (!kept || words === undefined) return plain(cannotAnswerHere(language));
    return [{
      text: didYouMeanWords(language, routed.number, metric.name),
      buttons: didYouMeanButtons(kept.id, metric.id, words, language === "de" ? { yes: "Ja, erfassen", no: "Nein, nicht erfassen" } : { yes: "Yes, record it", no: "No, do not record it" }),
    }];
  }
  if (routed.step === 2 && routed.command === "thanks") return plain(thanksReply(language));
  if (routed.step === 2) {
    if (routed.command === "help") return plain(helpText(language));
    if (routed.command === "undo") return whatsapp ? plain(language === "de" ? "Ich finde keinen Wert von dir von hier, der sich jetzt zurücknehmen lässt." : "I find no value of yours from here that can be taken back now.") : undoAnswer(actor, app, language);
    if (routed.command === "round_up") return asks(...(language === "de" ? ["Meine Woche", "Wer hat nicht geantwortet"] : ["My week", "Who has not answered"]))(await roundupAnswer(actor, routed.period, language));
    if (routed.command === "my_week") return asks(language === "de" ? "Wie läuft es?" : "How are we doing?")(await weekAnswer(actor, language));
    return plain(cannotAnswerHere(language));
  }
  // Step 4 reads the Metrics the person sees, not only those they submit to; only a step-4 result of that is taken.
  const { figures: visible } = await visibleFigures(actor);
  const wider = routeMessage({ app: chat, text, reply: false, figures: visible, context });
  if (wider.step === 4) {
    if (wider.shape === "round_up") return asks(...(language === "de" ? ["Meine Woche", "Wer hat nicht geantwortet"] : ["My week", "Who has not answered"]))(await roundupAnswer(actor, null, language));
    if (wider.shape === "my_week") return asks(language === "de" ? "Wie läuft es?" : "How are we doing?")(await weekAnswer(actor, language));
    if (wider.shape === "who_not_answered") return notAnsweredAnswer(actor, language);
    if (wider.shape === "one_metric") {
      const name = whatsapp ? (await visibleFigures(actor)).metrics.find((m) => m.id === wider.metricId)?.name : undefined;
      const follow = name ? [language === "de" ? `Warum ${name}?` : `Why did ${name} change?`] : [];
      return asks(...follow, language === "de" ? "Wie läuft es?" : "How are we doing?", language === "de" ? "Meine Woche" : "My week")(await oneMetricAnswer(actor, wider.metricId, wider.periodWords, language));
    }
    if (wider.shape === "why") return (await whyAnswer(actor, wider.metricId, language).then((r) => r && asks(language === "de" ? "Wie läuft es?" : "How are we doing?", language === "de" ? "Meine Woche" : "My week")(r))) ?? plain(cannotAnswerHere(language));
  }
  // A name that fits several Metrics, or a Metric with a period that is not one the person may see: said, never guessed.
  if (text.length <= CHAT_QUESTION_CHARS && !/\p{Nd}/u.test(text)) {
    const several = await namedSeveral(actor, text);
    if (several.length) return severalMetrics(language, several);
    if (await looksLikeLookup(actor, text)) return unknownMetric(language);
  }
  // Step 5: an open question goes to the paid code, where `ee/ask-ziffr` is part of this Installation and the plan includes it.
  if (routed.step === 5) {
    const asked = await askWithOwnKey({ actor, workspaceId: actor.workspaceId, question: text, app: chat });
    if (asked.kind === "answered") return plain(asked.text);
  }
  // Commands that have no code yet, the shapes of step 4 and everything else.
  return plain(cannotAnswerHere(language));
}
