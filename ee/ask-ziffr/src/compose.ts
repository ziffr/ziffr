// How an answer of Ask Ziffr is made (GLOSSARY: Ask Ziffr, Takeaway; spec 0119, "The model loop", "Prompt injection"): Ziffr writes
// every figure and every Takeaway sentence itself, copied from this question's tool results; the model only says which ones and in
// what order, and may add a short reading under a fixed label. The reading is checked and stripped here: every number in it must
// occur in this question's tool results, links, images, markup and @mentions are removed, a sentence that fails is replaced by
// "I could not check part of this", and a cause is never stated. Pure but for the writer it is handed; no database, no network.
import { numberForms, type Facts, type MetricFact } from "./tools";

/** Said in place of anything that could not be checked. */
export const UNCHECKED = "I could not check part of this";
/** The fixed label over the model's own words. */
export const READING_LABEL = "My reading (the assistant's words, not Ziffr's):";
/** Said when nothing could be shown. */
const NOTHING_FOUND = "I could not find that in the numbers you may see.";

/** What the model asked to show: figures of Metrics (by slug, a period start or none for the latest) and Takeaways (by the reference a tool gave). */
export type Plan = { items: ({ type: "figure"; metric: string; period: string | null } | { type: "takeaway"; ref: string })[]; reading: string | null };

/** Reads the model's `give_answer` input as untrusted JSON; null where its shape is wrong. */
export function parsePlan(input: unknown): Plan | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { items, reading } = input as { items?: unknown; reading?: unknown };
  if (!Array.isArray(items) || items.length > 8) return null;
  const out: Plan["items"] = [];
  for (const it of items) {
    if (!it || typeof it !== "object") return null;
    const x = it as Record<string, unknown>;
    if (x.type === "figure" && typeof x.metric === "string" && x.metric.length <= 120) {
      out.push({ type: "figure", metric: x.metric, period: typeof x.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.period) ? x.period : null });
    } else if (x.type === "takeaway" && typeof x.ref === "string" && /^t\d{1,3}$/.test(x.ref)) {
      out.push({ type: "takeaway", ref: x.ref });
    } else return null;
  }
  return { items: out, reading: typeof reading === "string" ? reading.slice(0, 800) : null };
}

/** How figures are written: the Workspace's Number Style and period names (the loop hands these in from the core). */
export type Writer = { value(f: MetricFact, v: number): string; period(f: MetricFact, start: string): string; resolve(f: MetricFact, day: string): Promise<string | null> };

/** One line for a figure, copied from the values the tools returned, or the words for a value that is missing. */
async function figureLine(w: Writer, facts: Facts, metric: string, period: string | null): Promise<string | null> {
  const f = facts.metrics.get(metric);
  if (!f?.fetched) return null;
  const keys = [...f.values.keys()].sort();
  // "No value recorded" is said only for a period inside a range that was actually read (the union of all reads of this Metric).
  const read = (p: string): boolean => f.ranges.some(([lo, hi]) => p >= lo && p <= hi);
  if (!keys.length) return f.ranges.length ? `${f.name}: no value recorded.` : null;
  if (period === null) { const last = keys[keys.length - 1]; return `${f.name}, ${w.period(f, last)}: ${w.value(f, f.values.get(last)!)}`; }
  const p = await w.resolve(f, period);
  if (!p) return null;
  const v = f.values.get(p);
  if (v !== undefined) return `${f.name}, ${w.period(f, p)}: ${w.value(f, v)}`;
  // A period inside a range that was read and without a value is missing; one never read, so nothing is said of it.
  return read(p) ? `${f.name}, ${w.period(f, p)}: no value recorded.` : null;
}

const INVISIBLE = /(?![\n\t])[\p{Cf}\p{Default_Ignorable_Code_Point}\p{Cc}]/gu;
/** Writes a text in its plain form first (fullwidth letters and digits become ASCII, soft hyphens, joiners and variation selectors are gone), so no check is bypassed by look-alike characters. */
const plain = (s: string): string => s.replace(INVISIBLE, "").normalize("NFKC").replace(INVISIBLE, "");
// A link in any form: a `scheme:` token, or a token with a dot between letters or digits ("evil.example/x", "a.b"). No list of endings: any such token.
const SCHEME = /\b[a-z][a-z0-9+.-]*:\S+/gi;
const DOTTED = /\S*[\p{L}\p{N}-]\.\p{L}{2,}\S*/gu;
/** Whether the text holds anything that could be a link or an address. */
const hasLink = (s: string): boolean => new RegExp(SCHEME.source, "i").test(plain(s)) || new RegExp(DOTTED.source, "u").test(plain(s)) || /@\S/.test(plain(s));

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
const CAUSE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CAUSE_WORDS.join("|")})(?![\\p{L}\\p{N}])`, "iu");
// Numbers written as words (English, German, French, Spanish) would get past a check on digits. Any word that is, or in German is built from,
// a number word; a sentence with one is dropped, with no attempt to check what it says.
const NUMBER_WORD_LIST = [
  "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|dozens?|half|double|triple",
  "null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|hunderte?|tausende?",
  "zéro|deux|trois|quatre|cinq|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|milles?|milliards?",
  "cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|trece|catorce|quince|veinte|veinti\\p{L}*|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|cientos|mil|millón|millones",
  "\\p{L}*(?:hundert|tausend|zig|ßig|zehn|zwölf)\\p{L}*",
].join("|");
const NUMBER_WORDS = new RegExp(`(?<![\\p{L}\\p{N}])(?:${NUMBER_WORD_LIST})(?![\\p{L}\\p{N}])`, "iu");
// Magnitude words that follow no number ("millions") are dropped; with a number, the unit rule below drops them.
const MAGNITUDE = /(?<![\p{L}\p{N}])(?:thousands?|millions?|billions?|trillions?|k|m|bn|mn|mio|mrd|tsd|tausend|tausende|millionen|milliarden?|billionen)(?![\p{L}\p{N}])/iu;
// Words that say a multiple, a fraction, an order or a count in another way than a digit. Substrings on purpose: a list of whole words would never be complete.
const MULTIPLE_PARTS = [
  "fold", "doubl", "tripl", "quadrupl", "halv", "twice", "thrice", "half", "third", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "first", "second", "fourth",
  "dozen", "score", "couple", "(?:a|one|two|three|half)\\s+quarters?", "quarters?\\s+of",
  "verdoppel", "verdreifach", "halbiert", "halb", "fach", "hälfte", "drittel", "viertel", "fünftel", "zehntel", "achtel",
  "moiti", "tiers", "doble", "mitad",
];
const MULTIPLES = new RegExp(MULTIPLE_PARTS.join("|"), "iu");
// A Roman numeral of two letters or more (the single letter "I" is a word), standalone: "XV".
const ROMAN = /(?<![\p{L}\p{N}])[IVXLCDM]{2,}(?![\p{L}\p{N}])/u;
// A verb of change or causation ("so", "drove", "fueled", "contributed", "due") next to a Metric name says a cause without the word "cause". Best effort: the label over the reading and the lines Ziffr writes itself are the real defence.
const CHANGE_WORDS = /(?<![\p{L}\p{N}])(?:so|driv\p{L}*|drove|fuel\p{L}*|contribut\p{L}*|resulting|results? from|due|owing|verursach\p{L}*|zurückzuführen|sodass|damit|déclench\p{L}*|debido)(?![\p{L}\p{N}])/iu;
// Words that may follow a number after a space: function words and period words. Anything else ("grand", "bln", "x", "Bio.") is a unit or a scale, and drops the sentence.
const AFTER_NUMBER = new Set([
  "in", "on", "at", "to", "for", "by", "from", "and", "or", "but", "now", "then", "than", "is", "are", "was", "were", "vs", "versus", "against", "compared", "before", "after", "over", "under", "with", "as", "up", "down", "of", "so",
  "day", "days", "week", "weeks", "month", "months", "year", "years", "period", "periods", "value", "values",
  "im", "am", "und", "oder", "aber", "jetzt", "dann", "als", "von", "bis", "gegen", "tag", "tage", "tagen", "woche", "wochen", "monat", "monate", "jahr", "jahre",
]);

/** The suffixes a number may carry: percent, and the Metric's own unit (and the currency symbols and codes inside it) as read in this question's tool results. */
function unitTokens(units: readonly string[]): string[] {
  const out = new Set<string>();
  for (const u of units) { const t = u.trim().toLowerCase(); if (t) out.add(t); for (const c of u.match(/[$€£¥]|(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/g) ?? []) out.add(c.toLowerCase()); }
  return [...out];
}

/** Whether a sentence holds a number that the tools did not return, or one written with anything but a plain figure, % or the Metric's own unit. */
function unchecked(s: string, allowed: Set<string>, units: readonly string[]): boolean {
  // Digits of other scripts (Arabic-Indic and so on) are not read: they stay after NFKC and fail here.
  if (/[^\P{N}0-9]/u.test(s)) return true;
  if (NUMBER_WORDS.test(s) || MULTIPLES.test(s) || ROMAN.test(s) || MAGNITUDE.test(s)) return true;
  const ut = unitTokens(units);
  const suffixes = ["%", "percent", "prozent", ...ut];
  // Digit groups apart by single spaces ("1 500") are one number.
  for (const m of s.matchAll(/\d+(?:[.,]\d+)*(?: \d+(?:[.,]\d+)*)*/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (!numberForms(m[0].replace(/ /g, "")).some((f) => allowed.has(f))) return true;
    const before = s[start - 1] ?? "";
    if (/\p{L}/u.test(before)) return true;
    if (/[$€£¥]/.test(before) && !ut.includes(before)) return true;
    const rest = s.slice(end).toLowerCase();
    const spaced = rest.startsWith(" ") ? rest.slice(1) : rest;
    const next = spaced.match(/^[\p{L}\p{S}%][\p{L}\p{S}%'’-]*/u)?.[0];
    if (!next) continue;
    const hit = suffixes.find((x) => spaced.startsWith(x) && !/^\p{L}/u.test(spaced.slice(x.length)));
    if (hit) continue;
    if (rest.startsWith(" ") && AFTER_NUMBER.has(next)) continue;
    return true;
  }
  return false;
}

/** The most sentences and characters of a reading. */
const READING_MAX_SENTENCES = 2;
const READING_MAX_CHARS = 300;

/** Checks the model's reading against this question's tool results by allowlists: a sentence with a link, a number the tools did not return or written other than as a plain figure, %, or the Metric's own unit, a multiple or fraction in words, or a verb of cause or change is replaced by one "I could not check part of this". At most 2 sentences and 300 characters. Cause detection stays best-effort. Null where nothing is left. */
export function checkReading(raw: string | null, allowed: Set<string>, units: readonly string[] = []): string | null {
  if (!raw) return null;
  // Unicode Roman numerals (Ⅰ-Ⅻ) become letters in NFKC, so they are looked for first.
  const roman = /[Ⅰ-ⅿ]/.test(raw);
  const all = plain(raw).split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
  const sentences = all.slice(0, READING_MAX_SENTENCES);
  const out: string[] = [];
  let chars = 0;
  const push = (line: string) => { if (!(line === `${UNCHECKED}.` && out[out.length - 1] === line)) out.push(line); };
  for (const sentence of sentences) {
    const s = stripMarkup(sentence);
    chars += s.length;
    const bad = roman || !s || chars > READING_MAX_CHARS || hasLink(sentence) || CAUSE.test(s) || CHANGE_WORDS.test(s) || unchecked(s, allowed, units);
    push(bad ? `${UNCHECKED}.` : s);
  }
  if (all.length > sentences.length) push(`${UNCHECKED}.`);
  return out.length ? out.join(" ") : null;
}

/** Composes the answer: Ziffr's own lines for every figure and Takeaway the plan names, then the checked reading under its label. */
export async function composeAnswer(plan: Plan, facts: Facts, w: Writer): Promise<string> {
  const lines: string[] = [];
  let unchecked = false;
  for (const it of plan.items) {
    if (it.type === "figure") {
      const l = await figureLine(w, facts, it.metric, it.period);
      if (l) lines.push(l); else unchecked = true;
    } else {
      const t = facts.takeaways.get(it.ref);
      if (!t || !t.text) { unchecked = true; continue; }
      lines.push(`Takeaway: ${t.text}${t.strength ? ` (${t.strength})` : ""}${t.footer ? `\n${t.footer}` : ""}`);
    }
  }
  if (unchecked) lines.push(`${UNCHECKED}.`);
  const reading = checkReading(plan.reading, facts.numbers, [...facts.metrics.values()].flatMap((m) => (m.unit ? [m.unit] : [])));
  if (!lines.length && !reading) return NOTHING_FOUND;
  return [...lines, ...(reading ? [`${READING_LABEL}\n${reading}`] : [])].join("\n");
}

/** What was found so far, for a question that stopped on a cap: the latest value of each Metric read and each Takeaway noted, as Ziffr writes them. */
export async function foundSoFar(facts: Facts, w: Writer): Promise<string[]> {
  const lines: string[] = [];
  for (const f of [...facts.metrics.values()].filter((m) => m.fetched).slice(0, 5)) { const l = await figureLine(w, facts, f.slug, null); if (l) lines.push(l); }
  for (const t of [...facts.takeaways.values()].slice(0, 3)) if (t.text) lines.push(`Takeaway: ${t.text}${t.strength ? ` (${t.strength})` : ""}${t.footer ? `\n${t.footer}` : ""}`);
  return lines;
}
