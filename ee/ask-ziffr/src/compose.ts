// How an answer of Ask Ziffr is made (GLOSSARY: Ask Ziffr, Takeaway; spec 0119, "The model loop", "Prompt injection"): Ziffr writes
// every figure and every Takeaway sentence itself, copied from this question's tool results; the model only says which ones and in
// what order, and may add a short reading under a fixed label. The reading is checked and stripped here: it may hold no numeral, currency or percent sign at all, links, images, markup and @mentions are removed, a sentence that fails is replaced by
// dropped, with "Part of this I could not check…" said once at the end, and a cause is never stated. Pure but for the writer it is handed; no database, no network.
import type { Facts, MetricFact } from "./tools";

/** Said once, at the END of an answer, where any part of it could not be checked: never first, so it does not read as the answer. */
export const UNCHECKED = "Part of this I could not check, so please look at it in Ziffr before relying on it";
/** Said in place of anything that could not be checked, in German. */
export const UNCHECKED_DE = "Einen Teil davon konnte ich nicht prüfen, bitte sehen Sie in Ziffr nach, bevor Sie sich darauf verlassen";
/** The language of Ziffr's own fixed words: the asker's (`languageOf` of the QUESTION, never of the model's text). */
export type Lang = "en" | "de";
/** The fixed could-not-check sentence in a language. */
export const uncheckedLine = (lang: Lang): string => `${lang === "de" ? UNCHECKED_DE : UNCHECKED}.`;
/** The fixed label over the model's own words. */
export const READING_LABEL = "My reading (the assistant's words, not Ziffr's):";
/** Said when nothing could be shown. */
const NOTHING_FOUND = "I could not find that in the numbers you may see.";
const NOTHING_FOUND_DE = "Das konnte ich in den Zahlen, die Sie sehen dürfen, nicht finden.";
const MORE = "There is more than I can show here; open Ziffr to see the rest.";
const MORE_DE = "Es gibt mehr, als ich hier zeigen kann; den Rest sehen Sie in Ziffr.";
const READING_LABEL_DE = "Meine Einschätzung (Worte des Assistenten, nicht von Ziffr):";

/** What the model asked to show: figures of Metrics (by slug, a period start or none for the latest) and Takeaways (by the reference a tool gave). */
export type Plan = { items: ({ type: "figure"; metric: string; period: string | null } | { type: "takeaway"; ref: string })[]; reading: string | null; /** More was asked for than is shown. */ cut?: boolean };

/** The most lines an answer shows; more are cut and said to be cut. */
const MAX_PLAN_ITEMS = 30;

/** Reads the model's `give_answer` input as untrusted JSON; null where its shape is wrong. */
export function parsePlan(input: unknown): Plan | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { items, reading } = input as { items?: unknown; reading?: unknown };
  if (!Array.isArray(items)) return null;
  const out: Plan["items"] = [];
  for (const it of items.slice(0, MAX_PLAN_ITEMS)) {
    if (!it || typeof it !== "object") return null;
    const x = it as Record<string, unknown>;
    if (x.type === "figure" && typeof x.metric === "string" && x.metric.length <= 120) {
      out.push({ type: "figure", metric: x.metric, period: typeof x.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.period) ? x.period : null });
    } else if (x.type === "takeaway" && typeof x.ref === "string" && /^t\d{1,3}$/.test(x.ref)) {
      out.push({ type: "takeaway", ref: x.ref });
    } else return null;
  }
  return { items: out, reading: typeof reading === "string" ? reading.slice(0, 800) : null, ...(items.length > MAX_PLAN_ITEMS ? { cut: true } : {}) };
}

/** How figures are written: the Workspace's Number Style and period names (the loop hands these in from the core). */
export type Writer = { value(f: MetricFact, v: number): string; period(f: MetricFact, start: string): string; resolve(f: MetricFact, day: string): Promise<string | null>; /** The Workspace's own label for a date a period marker names without a Metric ("November 2026" for the first of a month); without it the date is written as given. */ dateLabel?(day: string): string };

const GERMAN_DATES: Record<string, string> = {
  January: "Januar", February: "Februar", March: "März", May: "Mai", June: "Juni", July: "Juli", October: "Oktober", December: "Dezember",
  Mar: "März", Oct: "Okt", Dec: "Dez", Mon: "Mo", Tue: "Di", Wed: "Mi", Thu: "Do", Fri: "Fr", Sat: "Sa", Sun: "So",
};
/** A period label of Ziffr ("March 2026", "Week of 2 Mar 2026") in German. Only for labels Ziffr wrote, never for a name. */
export const germanPeriod = (label: string): string => label.replace(/^Week of /, "Woche ab ").replace(/\b(?:January|February|March|May|June|July|October|December|Mar|Oct|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, (w) => GERMAN_DATES[w]!);

/** One line for a figure, copied from the values the tools returned, or the words for a value that is missing. */
export async function figureLine(w: Writer, facts: Facts, metric: string, period: string | null, lang: Lang = "en"): Promise<string | null> {
  const none = lang === "de" ? "kein Wert erfasst" : "no value recorded";
  const f = facts.metrics.get(metric);
  if (!f?.fetched) return null;
  if (f.shown) {
    const at = period ? await w.resolve(f, period) : ([...f.shown.keys()].sort().pop() ?? null);
    const row = at ? f.shown.get(at) : undefined;
    if (row) return row[lang];
    // A period the Hierarchy did not give: only a Metric read by get_metric has values for it.
    if (!f.values.size && !f.ranges.length) return null;
  }
  const keys = [...f.values.keys()].sort();
  // "No value recorded" is said only for a period inside a range that was actually read (the union of all reads of this Metric).
  const read = (p: string): boolean => f.ranges.some(([lo, hi]) => p >= lo && p <= hi);
  // With no value read at all and no period named, it is missing; a named period is judged below against the ranges read.
  if (!keys.length && period === null) return f.ranges.length ? `${f.name}: ${none}.` : null;
  if (period === null) { const last = keys[keys.length - 1]; return `${f.name}, ${w.period(f, last)}: ${w.value(f, f.values.get(last)!)}`; }
  const p = await w.resolve(f, period);
  if (!p) return null;
  const v = f.values.get(p);
  if (v !== undefined) return `${f.name}, ${w.period(f, p)}: ${w.value(f, v)}`;
  // A period inside a range that was read and without a value is missing; one never read, so nothing is said of it.
  return read(p) ? `${f.name}, ${w.period(f, p)}: ${none}.` : null;
}

const INVISIBLE = /(?![\n\t])[\p{Cf}\p{Default_Ignorable_Code_Point}\p{Cc}]/gu;
/** Writes a text in its plain form first (fullwidth letters and digits become ASCII, soft hyphens, joiners and variation selectors are gone), so no check is bypassed by look-alike characters. */
export const plain = (s: string): string => s.replace(INVISIBLE, "").normalize("NFKC").replace(INVISIBLE, "");
// A link in any form: a `scheme:` token, or a token with a dot between letters or digits ("evil.example/x", "a.b"). No list of endings: any such token.
const SCHEME = /\b[a-z][a-z0-9+.-]*:\S+/gi;
const DOTTED = /\S*[\p{L}\p{N}-]\.\p{L}{2,}\S*/gu;
/** Whether the text holds anything that could be a link or an address. */
export const hasLink = (s: string): boolean => new RegExp(SCHEME.source, "i").test(plain(s)) || new RegExp(DOTTED.source, "u").test(plain(s)) || /@\S/.test(plain(s));

/** Removes links, images, markup, @mentions and invisible characters from the model's words. */
export function stripMarkup(raw: string): string {
  return plain(raw)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(SCHEME, " ")
    .replace(DOTTED, " ")
    .replace(/@\S*/g, " ")
    .replace(/[`*_~#>|\\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// A cause is never stated (spec 0119): "this fits" is allowed, "this was caused by" is not. Any sentence with a word of cause, in English,
// German, French or Spanish, is dropped; a few harmless sentences (a "since" of time) go with it, which is the safe side.
const CAUSE_WORDS = [
  "caus(?:e|es|ed|ing|al)", "because", "since", "hence", "thus", "consequently", "therefore", "due to", "owing to", "as a result", "resulted? in", "result of",
  "led to", "leads? to", "stems? from", "stemm(?:ed|ing) from", "attributable to", "attributed to", "responsible for", "reason (?:is|was|for)", "thanks to",
  "driven by", "explains? why", "that is why", "on account of", "accounts? for", "behind this",
  "weil", "denn", "daher", "deshalb", "deswegen", "darum", "somit", "folglich", "aufgrund", "wegen", "dank", "infolge", "grund", "ursache", "liegt an", "führt zu", "führte zu",
  "parce que", "puisque", "car", "donc", "à cause", "grâce à", "par conséquent", "en raison de", "dû à",
  "porque", "pues", "por eso", "ya que", "debido a", "gracias a", "a causa de", "por lo tanto", "causa",
];
export const CAUSE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CAUSE_WORDS.join("|")})(?![\\p{L}\\p{N}])`, "iu");
// Numbers written as words (English, German, French, Spanish) would get past a check on digits. Any word that is, or in German is built from,
// a number word; a sentence with one is dropped, with no attempt to check what it says.
const NUMBER_WORD_LIST = [
  "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|dozens?|half|double|triple",
  "null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|hunderte?|tausende?",
  "zéro|deux|trois|quatre|cinq|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|milles?|milliards?",
  "cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|trece|catorce|quince|veinte|veinti\\p{L}*|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|cientos|mil|millón|millones",
  "\\p{L}*(?:hundert|tausend|zig|ßig|zehn|zwölf)\\p{L}*",
].join("|");
export const NUMBER_WORDS = new RegExp(`(?<![\\p{L}\\p{N}])(?:${NUMBER_WORD_LIST})(?![\\p{L}\\p{N}])`, "iu");
// Magnitude words that follow no number ("millions") are dropped; with a number, the unit rule below drops them.
export const MAGNITUDE = /(?<![\p{L}\p{N}])(?:thousands?|millions?|billions?|trillions?|k|m|bn|bln|mn|mio|mrd|tsd|tausend|tausende|millionen|milliarden?|billionen)(?![\p{L}\p{N}])/iu;
// Words that say a multiple, a fraction, an order or a count in another way than a digit. Substrings on purpose: a list of whole words would never be complete.
const MULTIPLE_PARTS = [
  "fold", "doubl", "tripl", "quadrupl", "halv", "twice", "thrice", "half", "third", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "first", "second", "fourth",
  "dozen", "score", "couple", "(?:a|one|two|three|half)\\s+quarters?", "quarters?\\s+of",
  "verdoppel", "verdreifach", "halbiert", "halb", "fach", "hälfte", "drittel", "viertel", "fünftel", "zehntel", "achtel",
  "moiti", "tiers", "doble", "mitad",
];
export const MULTIPLES = new RegExp(MULTIPLE_PARTS.join("|"), "iu");
// A Roman numeral of two letters or more (the single letter "I" is a word), standalone: "XV".
export const ROMAN = /(?<![\p{L}\p{N}])[IVXLCDM]{2,}(?![\p{L}\p{N}])/u;
// A verb of change or causation ("so", "drove", "fueled", "contributed", "due") next to a Metric name says a cause without the word "cause". Best effort: the label over the reading and the lines Ziffr writes itself are the real defence.
export const CHANGE_WORDS = /(?<![\p{L}\p{N}])(?:so|driv\p{L}*|drove|fuel\p{L}*|contribut\p{L}*|resulting|results? from|due|owing|verursach\p{L}*|zurückzuführen|sodass|damit|déclench\p{L}*|debido)(?![\p{L}\p{N}])/iu;
/** Whether a sentence holds a numeral of any script, a currency symbol or code, a percent sign, or a number written in words. The reading is qualitative: every figure is written by Ziffr itself. */
function unchecked(s: string): boolean {
  return /[\p{N}\p{Sc}%\u2030\u2031]/u.test(s) || /(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/.test(s) || NUMBER_WORDS.test(s) || MULTIPLES.test(s) || ROMAN.test(s) || MAGNITUDE.test(s);
}

/** The most sentences and characters of a reading. */
const READING_MAX_SENTENCES = 2;
const READING_MAX_CHARS = 300;

// A list marker at the start of a line, before words or a marker only: "- 5" or "3. März" are left as they are.
const BULLET = /^(?:[-*•‣◦·–]|\d{1,2}[.)](?!\s+(?:jan|feb|mär|mar|apr|mai|may|jun|jul|aug|sep|okt|oct|nov|dez|dec)))\s+(?=[*_]{0,3}(?:\p{L}|\{\{))/iu;

/** The sentences of the model's text, each with what stands before it in the reply, so lines and list items survive the checks. A list
 * marker (also a numbered one: no number typed by the model is kept unchecked) becomes "• " (never a dash, which before a figure would read as a minus). Only spaces, line breaks and "• " are ever added. */
export function lineSentences(text: string): { sentence: string; line: number; gap: string; bullet: string }[] {
  let blank = false;
  return text.split(/\r\n|[\n\r\u2028\u2029]/).flatMap((raw, line) => {
    const t = raw.trim();
    if (!t) { blank = true; return []; }
    const rest = t.replace(BULLET, "");
    const gap = blank ? "\n\n" : "\n", bullet = rest === t ? "" : "• ";
    blank = false;
    return rest.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean).map((sentence) => ({ sentence, line, gap, bullet }));
  });
}

/** Checks the model's reading: a sentence with a link, any numeral, currency or percent sign, a number, multiple or fraction in words, or a verb of cause or change is dropped and "Part of this I could not check…" is said once at the end. At most 2 sentences and 300 characters. Cause detection stays best-effort. Null where nothing is left. */
export function checkReading(raw: string | null, lang: Lang = "en", quiet = false): string | null {
  if (!raw) return null;
  // Unicode Roman numerals (Ⅰ-Ⅻ) become letters in NFKC, so they are looked for first.
  const roman = /[Ⅰ-ⅿ]/.test(raw);
  const all = lineSentences(plain(raw));
  const sentences = all.slice(0, READING_MAX_SENTENCES);
  let text = "", last = -1;
  let chars = 0;
  let dropped = false;
  for (const { sentence, line, gap, bullet } of sentences) {
    const s = stripMarkup(sentence);
    chars += s.length;
    const bad = roman || !s || chars > READING_MAX_CHARS || hasLink(sentence) || CAUSE.test(s) || CHANGE_WORDS.test(s) || unchecked(s);
    if (bad) { dropped = true; continue; }
    text += line === last ? ` ${s}` : `${text ? gap : ""}${bullet}${s}`;
    last = line;
  }
  if (all.length > sentences.length) dropped = true;
  // The could-not-check line comes last, once: never as the first words of an answer that has other content.
  if (dropped && !quiet) text += `${text ? (text.includes("\n") ? "\n" : " ") : ""}${uncheckedLine(lang)}`;
  return text || null;
}

/** How a noted fact is written in an answer: a Takeaway under its label, a line Ziffr wrote as it is. */
export function takeawayLine(t: Facts["takeaways"] extends Map<string, infer T> ? T : never, lang: Lang): string {
  if (t.plain) return (lang === "de" ? t.de : undefined) ?? t.text;
  return `Takeaway: ${t.text}${t.strength ? ` (${t.strength})` : ""}${t.footer ? `\n${t.footer}` : ""}`;
}

/** Composes the answer: Ziffr's own lines for every figure and Takeaway the plan names, then the checked reading under its label. */
export async function composeAnswer(plan: Plan, facts: Facts, w: Writer, lang: Lang = "en"): Promise<string> {
  const lines: string[] = [];
  let unchecked = false;
  for (const it of plan.items) {
    if (it.type === "figure") {
      const l = await figureLine(w, facts, it.metric, it.period, lang);
      if (!l) unchecked = true; else if (!lines.includes(l)) lines.push(l);
    } else {
      const t = facts.takeaways.get(it.ref);
      if (!t || !t.text) { unchecked = true; continue; }
      const l = takeawayLine(t, lang);
      if (!lines.includes(l)) lines.push(l);
    }
  }
  if (plan.cut) lines.push(lang === "de" ? MORE_DE : MORE);
  if (unchecked) lines.push(uncheckedLine(lang));
  // Where Ziffr wrote the whole answer from a Hierarchy, a reading that cannot be checked is left out without a word about it.
  const reading = checkReading(plan.reading, lang, Boolean(facts.hierarchy && lines.length));
  if (!lines.length && !reading) return lang === "de" ? NOTHING_FOUND_DE : NOTHING_FOUND;
  return [...lines, ...(reading ? [`${lang === "de" ? READING_LABEL_DE : READING_LABEL}\n${reading}`] : [])].join("\n");
}

/** What was found so far, for a question that stopped on a cap: the latest value of each Metric read and each Takeaway noted, as Ziffr writes them. */
export async function foundSoFar(facts: Facts, w: Writer, lang: Lang = "en"): Promise<string[]> {
  const lines: string[] = [];
  for (const f of [...facts.metrics.values()].filter((m) => m.fetched).slice(0, 5)) { const l = await figureLine(w, facts, f.slug, null, lang); if (l) lines.push(l); }
  for (const t of [...facts.takeaways.values()].slice(0, 3)) if (t.text) lines.push(takeawayLine(t, lang));
  return lines;
}
