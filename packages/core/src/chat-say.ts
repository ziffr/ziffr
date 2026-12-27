// "Say it like this" (GLOSSARY: Quick add, Ask Ziffr): where Ziffr in chat cannot do what was said, it gives the exact
// message to send, so nobody guesses. Pure: it reads only the words and the figures it is given, and records nothing.
// Visibility: a Metric is named only from `figures`, and the caller passes only what the person may see and sends values
// for. A number is only ever the one the person typed, and only where their message has exactly one; else a placeholder.
import { CAPTURE_CHARS, figuresMentioned, readCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";
import { routeWords } from "./chat-router";

type Lang = "en" | "de";

const MOST = 3;

const UNDO_WISH = /\b(?:undo|revert)\b|\btake (?:that|it|this|the last (?:one|value|number)) back\b|\bdelete (?:that|it|the last (?:one|value|number))\b|r(?:ü|ue)ckg(?:ä|ae)ngig|zur(?:ü|ue)ck(?:zu)?nehmen|\bl(?:ö|oe)sch\w* (?:das|den letzten|die letzte)\b/iu;
// Only the sender's own messages: "stop sending Anna that reminder" asks for something "stop" would not do.
const END = String.raw`(?=\s*(?:[.!,;]|$))`;
const STOP_WISH = new RegExp([
  String.raw`\bstop (?:(?:sending|messaging|texting|writing|pinging|mailing|emailing|reminding|asking|bothering|spamming) (?:to )?me\b)`,
  String.raw`\b(?:please|pls) stop(?: it| that)?${END}`,
  String.raw`\bstop(?: it| that)?,? (?:please|pls)${END}`,
  String.raw`\bstop (?:sending|messaging)(?: (?:these|those|all))?(?: (?:the )?(?:messages?|reminders?))?${END}`,
  String.raw`\bstop (?:it|that|these|those|(?:(?:these|those|the) (?:messages|reminders)))${END}`,
  String.raw`\bunsubscribe(?: me\b|${END})`,
  String.raw`(?:\baufh(?:ö|oe)ren|\bh(?:ö|oe)rt?(?: bitte)? auf)(?=\s*(?:[.!;]|$))`,
  String.raw`^(?=[^]*\b(?:mir|mich)\b)[^]*(?:aufh(?:ö|oe)r|\bh(?:ö|oe)rt?(?: bitte)? auf)`,
].join("|"), "iu");
// A target, goal, limit or range is not a value: no number is to be sent for it.
const ABOUT_TARGET = /\b(?:targets?|goals?|limits?|ranges?)\b|(?<!\p{L})(?!er)\p{L}*(?:ziel(?:e[ns]?|s|wert\p{L}*)?|grenz(?:e|en|wert\p{L}*))(?!\p{L})/iu;
const CORRECTION = /\b(?:please|pls|plz)\W+correct\b|\bcorrect\b[^?]*\b(?:to\s+-?\d|please|pls)|\bcorrection\b|\bwas\s+-?\d[\d.,]*[^?]{0,20}\bnot\s+-?\d|\bthat was (?:wrong|a mistake)\b|\bchange\b[^?]*\bto\s+-?\d|\bfix (?:that|it|the)\b|korrigier|\bkorrektur\b|\bwar\s+-?\d[\d.,]*[^?]{0,20}\bnicht\s+-?\d|\bdas war falsch\b/iu;

/** What a wordy message asks for that only a fixed word does: to take a value back, to correct one, or to stop the messages. */
export function chatWish(text: string): "undo" | "correct" | "stop" | null {
  const said = text.slice(0, CAPTURE_CHARS);
  // "undo, that was wrong" asks to take back; with a number it is a correction.
  if (UNDO_WISH.test(said) && !/\p{Nd}/u.test(said)) return "undo";
  if (CORRECTION.test(said) && !ABOUT_TARGET.test(said)) return "correct";
  if (UNDO_WISH.test(said)) return "undo";
  return STOP_WISH.test(said) ? "stop" : null;
}

const MONTH = /\b(?:jan(?:uary|uar)?|feb(?:ruary|ruar)?|mar(?:ch)?|m(?:ä|ae)rz|apr(?:il)?|may|mai|june?|juni|july?|juli|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dez(?:ember)?)\b|\bq[1-4]\b/iu;

/** The one number the person typed, as they typed it; null where there is none, several, or it may be a date or a shorthand. */
export function typedNumber(text: string): string | null {
  const found = [...text.matchAll(/(?<![\p{L}\p{N}])[-−]?\p{N}+(?:[.,'’]\p{N}+)*/gu)];
  if (found.length !== 1 || (text.match(/\p{N}+(?:[.,'’]\p{N}+)*/gu)?.length ?? 0) !== 1 || MONTH.test(text)) return null;
  const [number] = found[0];
  const after = text.slice(found[0].index! + number.length);
  // "5k", "5 million", "3rd", "2026-": not a number to repeat as it stands.
  if (/^(?:\p{L}|\s*(?:k|m|bn|mio|million|billion|thousand|tausend|millionen)\b|[/:-])/iu.test(after) || (/^(?:19|20)\d\d$/.test(number) && /\b(?:in|for|of|since|year|im|seit|für|jahr)\s*$/iu.test(text.slice(0, found[0].index)))) return null;
  return number;
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** One word for another, plural or not ("breads" for "Bread"). */
const sameWord = (a: string, b: string): boolean => a === b || ["s", "es", "n", "en"].some((end) => a === b + end || b === a + end);

/** The figures a message may mean: those it names, else those sharing the most words with it (at most three). */
export function meantFigures<F extends Pick<CaptureFigure, "name" | "otherNames">>(text: string, figures: readonly F[]): F[] {
  const said = text.slice(0, CAPTURE_CHARS);
  const named = figuresMentioned(said, figures);
  if (named.length) return named.slice(0, MOST);
  const words = wordsOf(said).filter((w) => w.length >= 3);
  const scored = figures.map((figure) => ({
    figure,
    score: Math.max(...[figure.name, ...(figure.otherNames ?? [])].map((name) => wordsOf(name).filter((n) => n.length >= 3 && words.some((w) => sameWord(w, n))).length)),
  }));
  const best = Math.max(0, ...scored.map((s) => s.score));
  return best ? scored.filter((s) => s.score === best).slice(0, MOST).map((s) => s.figure) : [];
}

/** "Name 42" where that is read as this figure's value, "Name <number>" where the number cannot be repeated, else null. */
function message(figure: CaptureFigure, number: string | null, ctx: CaptureContext): string | null {
  const reads = (words: string) => {
    const read = readCapture(words, [figure], ctx);
    const routed = routeWords("slack", words, false);
    return read.kind === "value" && routed.step !== 2;
  };
  if (number !== null && reads(`${figure.name} ${number}`)) return `${figure.name} ${number}`;
  return reads(`${figure.name} 1`) ? `${figure.name} <number>` : null;
}

/** How to say it, to follow an answer that could not take the words. `undo` is false where the chat has none (WhatsApp).
 * Null where there is nothing exact to say. With `guess` false, only a Metric the words point at is offered; `values` is false
 * where the chat takes no value nobody asked for (WhatsApp), so no message with a value is offered. */
export function howToSay(text: string, figures: readonly CaptureFigure[], ctx: CaptureContext, language: Lang, options: { guess?: boolean; undo?: boolean; values?: boolean } = {}): string | null {
  const { guess = true, undo = true, values = true } = options;
  const L = (en: string, de: string) => (language === "de" ? de : en);
  const wish = chatWish(text);
  if (wish === "stop") return L("To stop the messages, send: stop", "Um die Nachrichten abzustellen, sende: stop");
  if (wish === "undo" && !undo) return L("A value cannot be taken back here; open the Metric in Ziffr.", "Hier lässt sich kein Wert zurücknehmen; öffne die Metrik in Ziffr.");
  const undoLine = L("To take back the last value you sent from this chat, send: undo", "Um den letzten Wert aus diesem Chat zurückzunehmen, sende: undo");
  if (wish === "undo") return undoLine;
  if (!values || ABOUT_TARGET.test(text.slice(0, CAPTURE_CHARS))) return null;
  const meant = meantFigures(text, figures);
  // For a correction only a Metric the words name is offered: any other would be a guess about which value is wrong.
  const offered = meant.length ? meant : guess && wish !== "correct" ? figures.slice(0, MOST) : [];
  const number = typedNumber(text);
  const lines = offered.flatMap((figure) => {
    const words = message(figure, number, ctx);
    return words === null ? [] : [{ words, rule: figure.rule }];
  });
  if (wish === "correct") {
    const one = lines.length === 1 ? lines[0] : null;
    const words = one?.words ?? L("<Metric> <number>", "<Metrik> <Zahl>");
    const example = language === "de" ? words.replace("<number>", "<Zahl>") : words;
    if (!undo) return L(`To change a value, send: ${example}`, `Um einen Wert zu ändern, sende: ${example}`);
    if (!one || one.rule === "overwrite") {
      return `${one ? L(`To replace the value, send: ${example}`, `Um den Wert zu ersetzen, sende: ${example}`) : L(`To change a value, send the Metric's name and the right number: ${example}`, `Um einen Wert zu ändern, sende den Namen der Metrik und die richtige Zahl: ${example}`)}\n${undoLine}`;
    }
    return L(`A new number would not replace this value. First send: undo\nThen send: ${example}`, `Eine neue Zahl würde diesen Wert nicht ersetzen. Sende zuerst: undo\nSende dann: ${example}`);
  }
  if (!lines.length) return null;
  const say = lines.map((l) => (language === "de" ? l.words.replace("<number>", "<Zahl>") : l.words));
  if (say.length === 1) return L(`Send: ${say[0]}`, `Sende: ${say[0]}`);
  return `${L("Send one of these:", "Sende eines davon:")}\n${say.join("\n")}`;
}
