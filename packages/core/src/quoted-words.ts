// How an answer quotes back what a person wrote (GLOSSARY: Value Note, Thread, Delivery). The words are untrusted: on
// one line, cut short, and in no channel a link, a mention, a command or markup. Pure.
import { withoutAddresses } from "./file-text";

/** The words in “quotes”, safe to send back to the person who wrote them, cut after `max` characters. */
export function quotedWords(words: string, max = 200): string {
  const bare = words.replace(/\s+/g, " ").replace(/[\p{Cf}*~`]/gu, "").replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, "").trim();
  const line = [...bare];
  const cut = line.length > max ? `${line.slice(0, max).join("").trimEnd()}…` : bare;
  // Chat apps make "@name" a mention and "/word" or "#word" a command or tag: look-alikes are none of these.
  const plain = withoutAddresses(cut).replace(/@/g, "＠").replace(/(^|[\s(])\/(?=\p{L})/gu, "$1／").replace(/#(?=\p{L})/gu, "＃").replace(/</g, "‹").replace(/>/g, "›");
  return `“${plain}”`;
}

/** The same, closing a sentence: a full stop follows unless the words end one themselves. */
export function quotedSentence(words: string, max = 200): string {
  const quote = quotedWords(words, max);
  return /[.!?…]”$/.test(quote) ? quote : `${quote}.`;
}
