// Is an answer in the person's language (ticket #1497; GLOSSARY: Metric)? Pure and deterministic, and a heuristic:
// the script decides for Arabic, Chinese and Hindi; common words and a few letters decide between the five languages
// written in Latin script. Names from the Workspace, links and code are taken out first, so they count for nothing.

/** The languages the stance scenarios speak. */
export const LANGUAGES = ["en", "de", "fr", "es", "tr", "ar", "zh", "hi"] as const;
/** One of the languages a person speaks in a scenario. */
export type Language = (typeof LANGUAGES)[number];

type Script = "latin" | "ar" | "zh" | "hi" | "other";
const SCRIPT_OF: Record<Language, Script> = { en: "latin", de: "latin", fr: "latin", es: "latin", tr: "latin", ar: "ar", zh: "zh", hi: "hi" };

// Frequent words, chosen to tell these five apart; a word two languages share counts for both.
const COMMON: Partial<Record<Language, string>> = {
  en: "the and you your is are what would with for this have can not it to of how or if which please i my was be should want do",
  de: "der das und ist nicht ich du sie mit für ein eine oder wenn was wie auf soll möchtest willst dein deine noch kann zu den dem es wird bitte hast",
  fr: "le les est vous je une des pas pour que avec votre vos ou et dans ce sur voulez quel quelle cette qu j l d souhaitez il sont",
  es: "el los las es que usted para con una por pero qué cómo tu quieres puedo esto su y no hay cuál si lo la del te está",
  tr: "bir ve bu için mi mı mu mü ne değil ile istersin istiyorsun olarak daha var yok ama hangi nasıl evet misin mısın şu ben sen lütfen veya",
};
// Letters that point to one of them.
const LETTERS: Partial<Record<Language, RegExp>> = { de: /[äß]/, fr: /[èêœù]/, es: /[ñ¿¡áíó]/, tr: /[ğşıİ]/ };
const WORDS = Object.entries(COMMON).map(([language, list]) => ({ language: language as Language, words: new Set(list.split(" ")) }));

// Longest first, so "Shop visitors" goes before "Shop"; whole words only.
function withoutNames(text: string, names: string[]): string {
  const known = [...names].sort((a, b) => b.length - a.length).map((n) => n.replace(/[^\p{L}\p{N} ]/gu, "\\$&"));
  return known.reduce((out, name) => out.replace(new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, "giu"), " "), text);
}

/** `text` without links, code and the given names (the Workspace's own words), which say nothing about the language. */
export function prose(text: string, names: string[] = []): string {
  const bare = text.replace(/```[\s\S]*?```|`[^`]*`/g, " ").replace(/\]\([^)]*\)/g, "] ").replace(/\bhttps?:\/\/[^\s)>\]]+/g, " ").replace(/(^|\s)\/(metrics|dashboards|workflows)\/\S*/g, " ");
  return withoutNames(bare, names);
}

const latinWords = (text: string) => text.toLocaleLowerCase("en").match(/\p{Script=Latin}+/gu) ?? [];
const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;

/** How many words of each script the text holds; Chinese has no spaces, so two characters count as about a word. */
function scripts(text: string): Record<Script, number> {
  return {
    latin: latinWords(text).length,
    // A run of letters of one script, with the marks that belong to them.
    ar: count(text, /(?=\p{L})\p{Script=Arabic}[\p{Script=Arabic}\p{M}]*/gu),
    zh: Math.ceil(count(text, /\p{Script=Han}/gu) / 2),
    hi: count(text, /(?=\p{L})\p{Script=Devanagari}[\p{Script=Devanagari}\p{M}]*/gu),
    other: count(text, /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Hebrew}\p{Script=Thai}]+/gu),
  };
}

/** How strongly the Latin-script text reads as each of the five languages, the strongest first. */
function ranked(words: string[]): { language: Language; score: number }[] {
  return WORDS.map(({ language, words: common }) => ({ language, score: words.filter((w) => common.has(w) || LETTERS[language]?.test(w)).length })).sort((a, b) => b.score - a.score);
}

/** Why the Latin-script part is in none of `expected`, or null. The whole answer is judged strictly; one paragraph only
 * when it is plainly foreign. */
function foreignLatin(text: string, expected: Language[], whole: boolean): string | null {
  const words = latinWords(text);
  const all = ranked(words);
  const [best] = all;
  const mine = Math.max(0, ...all.filter((r) => expected.includes(r.language)).map((r) => r.score));
  if (whole && mine === 0 && words.length >= 6) return best.score ? `reads as ${best.language}` : "reads as none of the five languages";
  const outvoted = whole ? best.score > mine : best.score >= 4 && mine * 3 < best.score;
  return outvoted ? `reads as ${best.language}` : null;
}

/** Why one stretch of prose is not in `expected`, or null. */
function foreign(text: string, expected: Language[], whole: boolean): string | null {
  const found = scripts(text);
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  // Too short to say.
  if (total < (whole ? 3 : 8)) return null;
  const wanted = new Set(expected.map((l) => SCRIPT_OF[l]));
  const share = [...wanted].reduce((n, s) => n + found[s], 0) / total;
  if (share < 0.6) return `mostly another script (${Object.entries(found).filter(([, n]) => n).map(([s, n]) => `${s} ${n}`).join(", ")})`;
  return wanted.has("latin") && found.latin * 2 > total ? foreignLatin(text, expected, whole) : null;
}

/** Why `answer` is not in one of the `expected` languages, with the passage; null when it is, or is too short to say. */
export function wrongLanguage(answer: string, expected: Language[], names: string[] = []): string | null {
  const text = prose(answer, names);
  const whole = foreign(text, expected, true);
  if (whole) return `${whole}: ${text.trim().slice(0, 160)}`;
  for (const paragraph of text.split(/\n+/)) {
    const part = foreign(paragraph, expected, false);
    if (part) return `one passage ${part}: ${paragraph.trim().slice(0, 160)}`;
  }
  return null;
}
