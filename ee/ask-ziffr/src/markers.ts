// Figure Markers and the figure check of the Ask Ziffr dialog (GLOSSARY: Ask Ziffr, Figure Marker, Metric, Period, Number Style, Target, Takeaway;
// spec 0128, "The marker and figure-check rule"). The model's final reply is plain text that may hold markers such as
// `{{figure:orders:2026-10-01}}`; Ziffr replaces each by the value it read in THIS turn, in the Workspace's Number Style and the Metric's own unit.
// A number the model types itself is allowed only if it exactly equals a figure read in the same turn and the sentence names the same Metric,
// unit and period; any other sentence is dropped and "Part of this I could not check…" is said once, at the end. Markers are expanded only here, in the model's
// final text; `neutraliseBraces` is what the loop applies to everything else that reaches the model (question, history, tool results), so a Metric
// called `{{figure:revenue:latest}}` is data and expands nothing. Kept from the Writer's rules (`compose.ts`): links, images, markup, mentions and
// invisible characters are stripped, and a cause is never stated. Pure but for the writer it is handed: no database, no network.
import { CAUSE, CHANGE_WORDS, MAGNITUDE, MULTIPLES, NUMBER_WORDS, ROMAN, UNCHECKED, UNCHECKED_DE, hasLink, plain, stripMarkup, lineSentences, type Writer } from "./compose";
import type { Facts, MetricFact } from "./tools";

export { UNCHECKED_DE };
/** The most markers one reply may hold; a marker beyond it makes its sentence unchecked. */
export const MAX_MARKERS = 12;
/** The most characters of one reply Ziffr lets through (spec 0128: 1,200). */
const MAX_REPLY_CHARS = 1200;
/** The most characters of model text looked at; the rest is dropped as unchecked, which bounds the work on hostile input. */
const MAX_INPUT_CHARS = 6_000;
/** A sentence longer than this is refused before any link or markup check runs. */
const MAX_SENTENCE_CHARS = 1_500;

/** What a tool returned for one Metric in this turn, with the optional extras the checks use: Other Names, Targets and Attainments by period start. */
export type MarkerMetric = MetricFact & { otherNames?: string[]; targets?: Map<string, number>; attainments?: Map<string, number> };
/** Everything read in this turn (never remembered turns): the Metrics, with their values, and the Takeaways noted. */
export type MarkerFacts = { metrics: Map<string, MarkerMetric>; takeaways: Facts["takeaways"]; hierarchy?: boolean };
/** The Writer of `compose.ts` plus the period code the checks need: the period before one, and the period starts a sentence names (optional; without it only names the Writer writes, or ISO dates, are recognised). */
export type MarkerWriter = Writer & { previous(f: MetricFact, start: string): Promise<string | null>; periodsIn?(f: MetricFact, sentence: string): string[] | Promise<string[]> };
/** What Ziffr showed as a figure: a marker it expanded or a typed number it matched, for the "figures shown" line. */
type ShownFigure = { kind: "figure" | "change" | "target" | "typed" | "takeaway"; slug: string | null; period: string | null; text: string };
/** The checked reply: its text, the figures shown, and whether any sentence was replaced (all=true when every sentence was, so the caller adds the Metric link). */
export type MarkerResult = { text: string; shown: ShownFigure[]; unchecked: boolean; allUnchecked: boolean; markers: number };
/** How the reply is checked: the language of Ziffr's fixed words and numbers (the Workspace's Number Style), and the length cap. */
/** Options of the figure check. In strict mode (the default) `knownNames` is required: the complete list of Metric names and Other Names the asker may see (an empty list says the Workspace has none); without it typed counts are refused. */
export type MarkerOptions = { lang?: "en" | "de"; maxChars?: number } & ({ strictTyped?: true; knownNames: string[] } | { strictTyped: false; knownNames?: string[] });

// A period marker names a date for Ziffr to write as the Workspace's own period label ("November 2026"), so the model never types a year or day: `{{period:2026-11-01}}` or `{{period:SLUG:2026-11-01}}`.
const MARKER = /\{\{(?:(figure|change|target):([a-z0-9-]{1,120})(?::(\d{4}-\d{2}-\d{2}|latest))?|takeaway:(t\d{1,3})|period:(?:([a-z0-9-]{1,120}):)?(\d{4}-\d{2}-\d{2}))\}\}/g;
/** Whether text is a real calendar date from 1990 to 2100. */
const realDate = (d: string): boolean => { const [y, m, day] = d.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, day)); return y >= 1990 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === day; };
// Brace look-alikes that NFKC does not fold to `{` or `}`; the ASCII braces and these are never allowed to stay in a sentence.
const BRACES = /[{}\u2774\u2775\u2983\u2984\u2987\u2988\u23A7-\u23AD\u3014\u3015]/u;
const BRACES_G = new RegExp(BRACES.source, "gu");
const SENTINEL_BASE = 0xe100;
const sentinel = (i: number): string => String.fromCharCode(SENTINEL_BASE + i);
const SENTINELS = new RegExp(`[\\uE100-\\uE1${(MAX_MARKERS - 1).toString(16).padStart(2, "0")}]`, "g");

/** Turns `{{` into `{ {` (and look-alike braces into plain ones first) in text that goes to the model, so remembered or tool text can never form a marker. */
export function neutraliseBraces(s: string): string {
  return plain(s).replace(/[\u2774\u2983\u2987\u23A7\u23A8\u23A9\u3014]/gu, "{").replace(/[\u2775\u2984\u2988\u23AB\u23AC\u23AD\u3015]/gu, "}").replace(/\{(?=\{)/g, "{ ").replace(/\}(?=\})/g, "} ");
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sorted = (m: Map<string, number>): string[] => [...m.keys()].sort();
const ISO = /\b\d{4}-\d{2}-\d{2}\b/g;
const MONTHS = "jan(?:uary|uar)?|feb(?:ruary|ruar)?|mar(?:ch)?|märz|mär|apr(?:il)?|may|mai|june?|juni?|july?|juli?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dez(?:ember)?";
// Words and signs that stand for a unit next to a number.
const UNIT_ALIASES: Record<string, string> = { "€": "EUR", "$": "USD", "£": "GBP", "¥": "JPY", "₹": "INR", "₩": "KRW", "₽": "RUB", "₺": "TRY", "₪": "ILS", "₫": "VND", "₴": "UAH", "₦": "NGN", "₱": "PHP", "฿": "THB", "%": "%" };
// ISO 4217 codes, read in any case ("usd" is a unit sign as much as "USD"); any other upper-case three letters next to a number count as a sign too.
const ISO_CODES = new Set<string>((Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("currency"));
const isSign = (w: string): boolean => /^(?:%|\u2030|\p{Sc})$/u.test(w) || /^[A-Z]{3}$/.test(w) || ISO_CODES.has(w.toUpperCase());
const unitKey = (u: string): string => (UNIT_ALIASES[u] ?? u).trim().toUpperCase();
// Number words up to ten (English, German; "one" and "ein" are pronoun and article, never read as numbers).
const SMALL_WORDS: Record<string, number> = { zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, null: 0, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 };
const SMALL_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:one|eins?|eine[mnrs]?|${Object.keys(SMALL_WORDS).join("|")})(?![\\p{L}\\p{N}])`, "giu");
const NUM = /(?<![\p{L}\p{N}.,])[-\u2010-\u2015\u2212]?(?:\d{1,3}(?:[\u00a0\u202f '’]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*)(?![\p{N}])/gu;

/** Every number a written token can mean: both readings where it is ambiguous ("1.234" is 1234 in English style and 1.234 in German), none where it is malformed. */
export function numberReadings(token: string): number[] {
  if (/^[-\u2010-\u2015\u2212]/.test(token)) return numberReadings(token.slice(1)).map((n) => -n);
  const s = token.replace(/[\u00a0\u202f '’]/g, "");
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  const out = (x: string): number[] => { const n = Number(x); return Number.isFinite(n) ? [n] : []; };
  if (!dots && !commas) return out(s);
  if (dots && commas) {
    const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
    const dec = s[last], th = dec === "." ? "," : ".";
    const head = s.slice(0, last), tail = s.slice(last + 1);
    if (head.includes(dec) || !/^\d+$/.test(tail) || !new RegExp(`^\\d{1,3}(?:\\${th}\\d{3})+$`).test(head)) return [];
    return out(`${head.split(th).join("")}.${tail}`);
  }
  const sep = dots ? "." : ",";
  const parts = s.split(sep);
  const grouped = parts.slice(1).every((p) => /^\d{3}$/.test(p)) && /^\d{1,3}$/.test(parts[0]) && parts[0] !== "0";
  if (parts.length > 2) return grouped ? out(parts.join("")) : [];
  const dec = out(`${parts[0]}.${parts[1]}`);
  return grouped ? [...out(parts.join("")), ...dec] : dec;
}

/** One value read in this turn that a typed number may equal. */
type Entry = { slug: string; period: string | null; value: number; unit: string | null; latest: boolean; metric: MarkerMetric };

function entriesOf(facts: MarkerFacts): Entry[] {
  const out: Entry[] = [];
  for (const f of facts.metrics.values()) {
    if (!f.fetched) continue;
    const last = sorted(f.values).pop() ?? null;
    for (const [p, v] of f.values) out.push({ slug: f.slug, period: p, value: v, unit: f.unit, latest: p === last, metric: f });
    for (const [p, v] of f.targets ?? []) out.push({ slug: f.slug, period: p, value: v, unit: f.unit, latest: p === last, metric: f });
    // An Attainment is a percentage of the target, so its unit is "%".
    for (const [p, v] of f.attainments ?? []) out.push({ slug: f.slug, period: p, value: v, unit: "%", latest: p === last, metric: f });
  }
  return out;
}

const namedIn = (sentence: string, f: MarkerMetric): boolean =>
  [f.name, ...(f.otherNames ?? [])].some((n) => n.trim().length >= 2 && new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n.trim())}(?![\\p{L}\\p{N}])`, "iu").test(sentence));

async function periodsNamed(w: MarkerWriter, f: MarkerMetric, sentence: string): Promise<Set<string>> {
  if (w.periodsIn) return new Set(await w.periodsIn(f, sentence));
  const out = new Set<string>(sentence.match(ISO) ?? []);
  const low = sentence.toLowerCase();
  for (const p of [...f.values.keys(), ...(f.targets?.keys() ?? [])]) if (low.includes(w.period(f, p).toLowerCase())) out.add(p);
  return out;
}

/** The unit sign right next to a number token ("EUR", "usd", "€", "₹", "%"), or null; a plain unit word ("units", "orders") is not checked, a sign must be the Metric's own unit. */
function adjacentUnit(s: string, start: number, end: number): { sign: string | null } {
  const a = /^\s?(%|\u2030|\p{Sc}|[A-Za-z]{1,20})/u.exec(s.slice(end))?.[1];
  const b = /(\p{Sc}|(?<![A-Za-z])[A-Za-z]{3})\s?$/u.exec(s.slice(Math.max(0, start - 5), start))?.[1];
  return { sign: b && isSign(b) ? b : a && isSign(a) ? a : null };
}

/** Whether what follows a number is a unit (sign, code, or word such as "percent", "euros", "cents" or a Metric's own unit or name), so the number is a figure and not a period's year or day. `extra` holds the words of the Metrics read. */
const unitFollows = (rest: string, extra?: RegExp): boolean => {
  const m = /^\s*(%|\u2030|\p{Sc}|[A-Za-z]{3}(?![A-Za-z])|units?(?![A-Za-z]))/u.exec(rest);
  if (m && (isSign(m[1]) || /^units?$/i.test(m[1]))) return true;
  return UNIT_WORDS.test(rest) || !!extra?.test(rest);
};
const UNIT_WORDS = /^\s*(?:per\s?cents?|percent|prozent|euros?|dollars?|pounds?|cents?|pfund)(?![\p{L}])/iu;

/** What stands before a number or marker: 0 no sign, 1 a sign (any dash, "minus", "negative" or "negativ", after any opening bracket, quote or colon, with only currency signs or codes between it and the number; a dash glued to a currency code is a sign, a dash glued to another word or a digit is a separator), 2 ambiguous (a sign with other words between, or an overlong unbroken run of letters), which callers fail closed on. Looks at a short fixed window only, so the work is bounded. */
function signBefore(before: string): 0 | 1 | 2 {
  let p = before.slice(-SIGN_WINDOW);
  if (/\p{L}{41}\s*$/u.test(p)) return 2;
  const skip = (x: string): string => x.replace(/[\s\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]+$/u, "");
  p = skip(p);
  let words = false;
  for (let i = 0; i < 4; i++) {
    const d = /[-\u2010-\u2015\u2212]$/u.exec(p);
    if (d) {
      const head = p.slice(0, -1);
      if (/\p{N}$/u.test(head)) return 0;
      const w = /(?<!\p{L})\p{L}{1,40}$/u.exec(head)?.[0];
      if (w) return isSign(w) || /^(?:minus|negative|negativ)$/i.test(w) ? 1 : 0;
      return words ? 2 : 1;
    }
    if (/(?<![\p{L}])(?:minus|negative|negativ)$/iu.test(p)) return words ? 2 : 1;
    const m = /(\p{Sc}+|(?<!\p{L})\p{L}{1,40})$/u.exec(p);
    if (!m) return 0;
    if (!/^\p{Sc}+$/u.test(m[1]) && !isSign(m[1])) words = true;
    p = skip(p.slice(0, m.index));
  }
  return 0;
}
const SIGN_WINDOW = 64;
/** The most numeric tokens one sentence may hold before the typed-number check gives up and refuses it. */
const MAX_TOKENS = 40;
/** Typed numerals are refused (the sentence becomes "I could not check part of this") except a count up to 10 with a known count noun right after it and no unit beside it, and period words. Five reviews in a row found new ways to write a number around the matcher below, so the default is strict; the matcher stays, isolated, and runs only with `strictTyped: false`. */
export const STRICT_TYPED = true;
/** Ziffr object nouns that make a small typed number a count of Ziffr things, not a figure ("3 Metrics are late"); a short fixed list, English and German. */
// A word that is a valid Roman numeral in lower case ("xii customers"); invalid ones ("did", "mix") are ordinary words.
const ROMAN_LOWER = /(?<![\p{L}\p{N}])(?=[ivxlcdm]{2,}(?![\p{L}\p{N}]))m{0,4}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})(?![\p{L}\p{N}])/iu;
/** Ordinary English and German words that are also valid lower-case Roman numerals; any other lower-case Roman word is refused. */
const ROMAN_WORDS = new Set(["mix", "mild", "mill", "mid", "did", "dim", "civil", "vivid", "livid", "mimic", "vim", "lid", "dill"]);
/** Whether a lower-case Roman numeral stands as a number: fail closed, every match is refused unless it is an ordinary word from the short list above and no count noun, unit word, ISO code, currency sign or %/\u2030 follows it. */
const romanWordCount = (s: string): boolean => {
  for (const m of s.matchAll(new RegExp(ROMAN_LOWER.source, "giu"))) {
    if (!ROMAN_WORDS.has(m[0].toLowerCase())) return true;
    const rest = s.slice(m.index! + m[0].length);
    const code = /^\s*([A-Za-z]{3})(?![A-Za-z])/.exec(rest)?.[1];
    if (COUNT_NOUN.test(rest) || UNIT_WORDS.test(rest) || /^\s*(?:\p{Sc}|[%\u2030])/u.test(rest) || (code && isSign(code))) return true;
  }
  return false;
};
const HAN_NUMERAL = /[〇一二三四五六七八九十百千万零两兩壹貳參肆伍陸柒捌玖拾佰仟萬]/u;
const COUNT_NOUN = /^\s*(?:metrics?|periods?|goals?|takeaways?|heads-ups?|dashboards?|decks?|findings?|workspaces?|metriken|metrik|perioden?|ziele?|erkenntnisse)(?![\p{L}])/iu;

/** Whether a figure or target marker has a sign, digit, percent or foreign unit sign right next to it (the marker's expansion already carries its own unit). */
function markerNeighbourBad(before: string, after: string): boolean {
  before = before.slice(-SIGN_WINDOW); after = after.slice(0, SIGN_WINDOW);
  if (signBefore(before) || /(?<!\p{L})(?:minus|negative|negativ)(?!\p{L})/iu.test(before)) return true;
  if (/(?:[\p{N}%\u2030]|\p{Sc})\s?$/u.test(before)) return true;
  const b = /(?<![A-Za-z])([A-Za-z]{3})\s?$/.exec(before)?.[1];
  if (b && isSign(b)) return true;
  if (/^\s?(?:[\p{N}%\u2030]|\p{Sc})/u.test(after)) return true;
  const a = /^\s?([A-Za-z]{3})(?![A-Za-z])/.exec(after)?.[1];
  return !!(a && isSign(a));
}

/** The strict check, closed and simple: no period or date stripping at all (periods come through markers), so a typed year or day is just a typed number and is refused. Allowed only: a plain ASCII count 0 to 10 (digit or word) with a Ziffr count noun directly after it, no sign, no unit beside it, and no Metric of the Workspace (read or not) named in the sentence. */
/** Text settled the way the reader sees it: markup stripped, NFKC, punctuation spacing and whitespace collapsed; used for the sentence and for every Metric name alike. */
const settle = (x: string): string => stripMarkup(x).normalize("NFKC").replace(/\s+/g, " ").replace(/\s+([.,;:!?)])(?=\s|$)/g, "$1").replace(/\(\s+/g, "(").trim();
const letters = (x: string): number => (x.match(/[\p{L}\p{N}]/gu) ?? []).length;

function strictTyped(sentence: string, facts: MarkerFacts, known?: string[]): ShownFigure[] | null {
  const s = settle(sentence);
  // Two digit runs with up to three other non-letter characters between them are one written number ("5,000", "5·000", "1 0 0 0", "7/10"): refused.
  if (/9[^\p{L}9]{1,3}9/u.test(s.replace(/\p{N}+/gu, "9"))) return null;
  if (HAN_NUMERAL.test(s) || MAGNITUDE.test(s) || MULTIPLES.test(s) || ROMAN.test(s) || romanWordCount(s) || NUMBER_WORDS.test(s.replace(SMALL_RE, " "))) return null;
  // Names: every Metric in this turn's facts (read or not) plus `knownNames`, settled exactly like the sentence. A name that loses letters or digits in that step, or ends up shorter than 2 characters, cannot be matched: typed counts then fail closed.
  let nameLoss = false;
  const names: string[] = [];
  for (const raw of [...[...facts.metrics.values()].flatMap((f) => [f.name, ...(f.otherNames ?? [])]), ...(known ?? [])]) {
    const n = settle(raw);
    if (!raw.trim()) continue;
    if (n.length < 2 || letters(n) < letters(plain(raw))) { nameLoss = true; continue; }
    names.push(n);
  }
  const named = names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, "iu").test(s));
  const tokens: { text: string; start: number; end: number; article: boolean }[] = [];
  for (const m of s.matchAll(/\p{N}+/gu)) tokens.push({ text: m[0], start: m.index!, end: m.index! + m[0].length, article: false });
  for (const m of s.matchAll(SMALL_RE)) {
    const low = m[0].toLowerCase();
    tokens.push({ text: m[0], start: m.index!, end: m.index! + m[0].length, article: low !== "eins" && SMALL_WORDS[low] === undefined });
  }
  if (tokens.length > MAX_TOKENS) return null;
  // Without the complete list of names the asker may see, or with a name that cannot be matched, a typed count cannot be told from a figure of an unlisted Metric: fail closed, article forms included.
  if (tokens.length && (!known || nameLoss)) return null;
  for (const t of tokens) {
    const rest = s.slice(t.end), before = s.slice(0, t.start);
    if (t.article) {
      // "one", "ein", "eine" ...: article or pronoun unless a Metric is named, a unit follows, or it ends the clause after a colon or a verb.
      const ends = /^\s*(?:[.!?;,]|$)/.test(rest), cue = /(?::|(?<![\p{L}])(?:is|was|by|ist|war|lag|are|were|sind|at|bei))\s*$/iu.test(before);
      if (named || unitFollows(rest) || adjacentUnit(s, t.start, t.end).sign || (ends && cue)) return null;
      continue;
    }
    const word = /^\p{L}/u.test(t.text);
    if (!word && !/^(?:\d|10)$/.test(t.text)) return null;
    if (named || signBefore(before) !== 0 || adjacentUnit(s, t.start, t.end).sign) return null;
    if (!COUNT_NOUN.test(rest)) return null;
  }
  return [];
}

/** Checks the numbers a sentence types itself against what was read; returns the figures matched, or null where any number fails (spec 0128, rules 1 to 8). */
async function checkTyped(sentence: string, facts: MarkerFacts, w: MarkerWriter, strict: boolean, known?: string[]): Promise<ShownFigure[] | null> {
  if (strict) return strictTyped(sentence, facts, known);
  // A period phrase's own numbers are not figures: ISO dates, Q3 and FY26, a year after a month, "in", "of" or a quarter, a day next to a month name.
  // Only unambiguous phrases are stripped, and never a number a unit sign follows (those are figures).
  // The units and names of the Metrics read also count as a unit word after a number.
  const words = [...facts.metrics.values()].flatMap((f) => [f.unit ?? "", f.name, ...(f.otherNames ?? [])]).map((x) => x.trim()).filter((x) => x.length >= 2);
  const extra = words.length ? new RegExp(`^\\s*(?:${words.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "iu") : undefined;
  const namedEarly = [...facts.metrics.values()].some((f) => f.fetched && namedIn(sentence, f));
  const keepIfUnit = (rest: string, tail: string): string => (unitFollows(rest, extra) ? ` ${tail}` : " ");
  const yr = "(?:19|20)\\d{2}";
  const mon = `(?<![\\p{L}\\p{N}])(?:${MONTHS})\\.?(?![\\p{L}])`;
  let s = sentence.replace(ISO, " ");
  s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:Q[1-4]|H[12]|FY|GJ)(?:\\s?(${yr}(?:\\/\\d{2,4})?|\\d{2}(?:\\/\\d{2})?)(?![\\p{N}]))?`, "giu"), (m, y: string | undefined, off: number, str: string) => (y ? (namedEarly && /^[A-Za-z]+[1-4]?\s+\d{2}(?:\/\d{2})?$/.test(m) ? ` ${y} ` : keepIfUnit(str.slice(off + m.length), y)) : " "));
  s = s.replace(new RegExp(`${mon}(?:\\s+(0?[1-9]|[12]\\d|3[01])(st|nd|rd|th)?,?(?![\\p{N}]))?(?:\\s+(${yr})(?![\\p{N}]))?`, "giu"), (m, d: string | undefined, suf: string | undefined, y: string | undefined, off: number, str: string) => {
    const rest = str.slice(off + m.length);
    // A day is a figure where a unit follows, or where a Metric is named and nothing (suffix, year) marks it as a date.
    const keepDay = !!d && (unitFollows(rest, extra) || (namedEarly && !suf && !y));
    const keepYear = !!y && unitFollows(rest, extra);
    return ` ${keepDay ? d : ""} ${keepYear ? y : ""} `;
  })
    .replace(new RegExp(`(?<![\\p{N}])\\d{1,2}(?:st|nd|rd|th)?\\.?\\s+(?:${MONTHS})\\.?(?![\\p{L}\\p{N}])`, "giu"), " ")
    // "in 2026": only after a preposition of time. "of" and "for" are no longer enough alone ("a total of 2050"); after a month or quarter the year is already part of that phrase.
    .replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:in|im|since|seit|during|bis|until|year|jahr)\\s+(${yr})(?!\\p{N}|[.,]\\p{N})`, "giu"), (m, y: string, off: number, str: string) => keepIfUnit(str.slice(off + m.length), y));
  const all = entriesOf(facts);
  // Named from the ORIGINAL sentence: stripping period words ("Mar" in "Marketing leads") can never remove the name that triggers the check.
  const named = [...facts.metrics.values()].filter((f) => f.fetched && namedIn(sentence, f));
  // Small number words count as figures only where the sentence is about a Metric or holds a unit sign.
  const tokens: { text: string; readings: number[]; start: number; end: number; word: boolean }[] = [];
  for (const m of s.matchAll(NUM)) tokens.push({ text: m[0], readings: numberReadings(m[0]), start: m.index!, end: m.index! + m[0].length, word: false });
  for (const m of s.matchAll(SMALL_RE)) { const n = SMALL_WORDS[m[0].toLowerCase()]; if (n !== undefined) tokens.push({ text: m[0], readings: [n], start: m.index!, end: m.index! + m[0].length, word: true }); }
  if (tokens.length > MAX_TOKENS) return null;
  // Any dash or sign word before the number (also before its currency sign or code) negates it, unless a dash follows a digit or letter directly (a range, a compound).
  for (const t of tokens) {
    if (t.word || /^[-\u2010-\u2015\u2212]/.test(t.text)) continue;
    const sg = signBefore(s.slice(0, t.start));
    if (sg === 2) return null;
    if (sg === 1) t.readings = t.readings.map((n) => -n);
  }
  // Any digit that is not part of a recognised token (glued to letters, "EUR412") cannot be checked.
  let rest = s; for (const t of tokens.filter((x) => !x.word)) rest = rest.slice(0, t.start) + " ".repeat(t.end - t.start) + rest.slice(t.end);
  if (/\p{N}/u.test(rest)) return null;
  const withoutSmall = s.replace(SMALL_RE, " ");
  if (MAGNITUDE.test(s) || MULTIPLES.test(s) || ROMAN.test(s) || romanWordCount(s) || NUMBER_WORDS.test(withoutSmall)) return null;
  const shown: ShownFigure[] = [];
  const periodCache = new Map<string, Set<string>>();
  for (const t of tokens) {
    if (!t.readings.length) return null;
    const unit = adjacentUnit(s, t.start, t.end);
    const small = !t.text.includes(".") && !t.text.includes(",") && t.readings.every((n) => Number.isInteger(n) && n >= 0 && n <= 10);
    // A small count of the model's own ("two Metrics"): no Metric named, no unit sign next to it.
    const hasUnit = !!unit.sign || unitFollows(s.slice(t.end), extra);
    if (small && !named.length && !hasUnit) continue;
    if (t.word && !named.length && !hasUnit) continue;
    const hits: Entry[] = [];
    for (const f of named) {
      let periods = periodCache.get(f.slug);
      if (!periods) { periods = await periodsNamed(w, f, sentence); periodCache.set(f.slug, periods); }
      for (const e of all) {
        if (e.slug !== f.slug || !t.readings.includes(e.value)) continue;
        if (unit.sign && (!e.unit || unitKey(e.unit) !== unitKey(unit.sign))) continue;
        if (periods.size ? !(e.period && periods.has(e.period)) : !e.latest) continue;
        hits.push(e);
      }
    }
    // Rule 6: two Metrics or two periods with the same value pass only where the rules above pick one.
    const picks = new Set(hits.map((e) => `${e.slug}|${e.period}`));
    if (picks.size !== 1) return null;
    shown.push({ kind: "typed", slug: hits[0].slug, period: hits[0].period, text: t.text });
  }
  return shown;
}

/** The text with the spaces a model puts before a colon, dot or slash taken out and each marker as a digit, so "https ://x", "evil .com" and "{{figure}}.com" are seen as the links they become. */
const despaced = (s: string): string => s.replace(/\s+(?=[:.\/])/g, "").replace(/(?<=\/)\s+/g, "").replace(SENTINELS, "0");
const latestOf = (f: MarkerMetric): string | null => sorted(f.values).pop() ?? null;
const inRead = (f: MetricFact, p: string): boolean => f.ranges.some(([lo, hi]) => p >= lo && p <= hi);

const MAGNITUDE_ONE = new RegExp(MAGNITUDE.source, MAGNITUDE.flags.replace("g", ""));
/** Whether a unit word, count noun or magnitude word stands right next to a period marker ("{{period}} EUR", "{{period}} million"): the label would read as a figure. */
function periodNeighbourBad(before: string, after: string): boolean {
  const next = /^\s*\p{L}+/u.exec(after)?.[0], prev = /\p{L}+\s*$/u.exec(before)?.[0];
  return [next, prev].some((w) => !!w && (MAGNITUDE_ONE.test(w) || UNIT_WORDS.test(w) || /^\s*units?$/i.test(w) || COUNT_NOUN.test(w)));
}

/** Resolves one exact marker to the text Ziffr writes, or null where it cannot be checked. */
async function expand(kind: string, slug: string, period: string, facts: MarkerFacts, w: MarkerWriter, lang: "en" | "de", shown: ShownFigure[]): Promise<string | null> {
  if (kind === "takeaway") {
    const t = facts.takeaways.get(slug);
    if (!t || !t.text) return null;
    shown.push({ kind: "takeaway", slug: null, period: null, text: slug });
    if (t.plain && lang === "de" && t.de) return t.de;
    return `${t.text}${t.strength ? ` (${t.strength})` : ""}${t.footer ? `\n${t.footer}` : ""}`;
  }
  if (kind === "period") {
    // `slug` is "" for a bare date. A date is real and 1990-2100; with a Metric named it must also be that Metric's own period start AND lie in a range read (or hold a value), as a figure marker does.
    if (!realDate(period)) return null;
    let label: string | undefined;
    if (!slug) label = w.dateLabel?.(period);
    else {
      const m = facts.metrics.get(slug);
      if (!m?.fetched || (await w.resolve(m, period)) !== period || !(m.values.has(period) || inRead(m, period))) return null;
      label = w.period(m, period);
    }
    // A label is never digits alone (a year span would read as a figure): it is said as "the year 2045".
    if (!label || !label.trim()) return null;
    return /^\d+$/.test(label.trim()) ? (lang === "de" ? `das Jahr ${label.trim()}` : `the year ${label.trim()}`) : label;
  }
  const f = facts.metrics.get(slug);
  if (!f?.fetched) return null;
  // A marker without a period means something only for a Hierarchy figure read for one period: there is just the one.
  if (!period && !(kind === "figure" && f.shown?.size === 1 && !f.values.size)) return null;
  if (f.shown && kind === "figure") {
    const at = !period || period === "latest" ? ([...f.shown.keys()].sort().pop() ?? null) : await w.resolve(f, period);
    const row = at ? f.shown.get(at) : undefined;
    if (at && row) { const text = row.figure[lang]; shown.push({ kind: "figure", slug, period: at, text }); return text; }
  }
  const p = period === "latest" ? latestOf(f) : await w.resolve(f, period);
  const none = lang === "de" ? "kein Wert erfasst" : "no value recorded";
  if (!p) return period === "latest" && f.ranges.length && kind === "figure" ? none : null;
  if (kind === "figure") {
    const v = f.values.get(p);
    if (v !== undefined) { const text = w.value(f, v); shown.push({ kind: "figure", slug, period: p, text }); return text; }
    // "No value recorded" is said only for a period inside a range that was actually read; a period never read makes the sentence unchecked.
    return inRead(f, p) ? none : null;
  }
  if (kind === "target") {
    const v = f.targets?.get(p);
    if (v === undefined) return null;
    const text = w.value(f, v); shown.push({ kind: "target", slug, period: p, text }); return text;
  }
  // change: Ziffr's own computation against the period before, never the model's.
  const cur = f.values.get(p);
  const before = await w.previous(f, p);
  const prev = before ? f.values.get(before) : undefined;
  if (cur === undefined || prev === undefined || prev === 0) return null;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
  const num = (x: number): string => (lang === "de" ? Math.abs(x).toFixed(1).replace(".", ",") : Math.abs(x).toFixed(1));
  const text = pct === 0 ? (lang === "de" ? "unverändert" : "unchanged")
    : lang === "de" ? `um ${num(pct)} % ${pct > 0 ? "gestiegen" : "gesunken"}` : `${pct > 0 ? "up" : "down"} ${num(pct)}%`;
  shown.push({ kind: "change", slug, period: p, text });
  return text;
}

/** Checks the model's final reply: expands exact markers from this turn's reads, checks every typed number, drops any sentence that fails and says "Part of this I could not check…" once, at the end, and says which figures were shown. */
export async function checkDialogText(raw: string, facts: MarkerFacts, w: MarkerWriter, opts: MarkerOptions): Promise<MarkerResult> {
  const lang = opts.lang ?? "en";
  const maxChars = opts.maxChars ?? MAX_REPLY_CHARS;
  const line = `${lang === "de" ? UNCHECKED_DE : UNCHECKED}.`;
  // Names and Takeaway words from tools are data: wherever the model echoes one, its braces are made inert before any marker is looked for.
  let text = plain(raw.slice(0, MAX_INPUT_CHARS)).replace(SENTINELS, " ").replace(/[\uE000-\uF8FF]/g, " ");
  const datas = [...facts.metrics.values()].flatMap((f) => [f.name, ...(f.otherNames ?? [])]).concat([...facts.takeaways.values()].flatMap((t) => [t.text, t.footer ?? ""]));
  for (const d of datas) if (d && BRACES.test(d.normalize("NFKC")) && text.includes(d.normalize("NFKC"))) text = text.split(d.normalize("NFKC")).join(neutraliseBraces(d));
  const sentences = lineSentences(text);
  let reply = "", lastLine = -1;
  const shown: ShownFigure[] = [];
  let failed = 0, good = 0, markers = 0, chars = 0, lineAt = -1;
  // What was dropped: a sentence with a marker or a digit may have carried part of the answer.
  let lostMarker = false, lostDigit = false;
  const lost = (x: string) => { if (BRACES.test(x)) lostMarker = true; if (/\p{N}/u.test(x)) lostDigit = true; };
  // The line is reserved when the first sentence fails but written last, after the content: never the first words of an answer that has other content.
  const fail = () => { failed++; if (lineAt < 0) { lineAt = 0; chars += line.length; } };
  for (const { sentence, line: at, gap, bullet } of sentences) {
    if (sentence.length > MAX_SENTENCE_CHARS) { lost(sentence); fail(); continue; }
    const found: { kind: string; slug: string; period: string }[] = [];
    let ok = true;
    let s = ` ${sentence} `.replace(MARKER, (_m, kind?: string, slug?: string, period?: string, ref?: string, pslug?: string, pdate?: string) => {
      if (markers >= MAX_MARKERS || found.length >= MAX_MARKERS) { ok = false; return " "; }
      markers++;
      found.push(kind ? { kind, slug: slug!, period: period ?? "" } : pdate ? { kind: "period", slug: pslug ?? "", period: pdate } : { kind: "takeaway", slug: ref!, period: "" });
      return ` ${sentinel(found.length - 1)} `;
    });
    // Spacing is settled before any check, so the checks see what the reader will see.
    s = s.replace(/\s+/g, " ").replace(/\s+([.,;:!?)])(?=\s|$)/g, "$1");
    // Anything that still looks like a marker, nested or malformed, makes the sentence unchecked: nothing is smuggled through it.
    if (BRACES.test(s)) ok = false;
    const mine: ShownFigure[] = [];
    const expanded: string[] = [];
    if (ok) for (const m of found) { const e = await expand(m.kind, m.slug, m.period, facts, w, lang, mine); if (e === null) { ok = false; break; } expanded.push(neutraliseBraces(e)); }
    // The checks run on the text the reader will see: markup stripped and spacing settled once, before anything is judged (spans like <Orders> and images fail outright).
    const model = ok ? stripMarkup(s.replace(BRACES_G, " ")).replace(/\s+([.,;:!?)])(?=\s|$)/g, "$1").replace(/\(\s+/g, "(").replace(/\s+/g, " ").trim() : "";
    // Neighbours are judged on the text the reader will see (markup stripped), for each figure, target or change marker.
    if (ok) for (let i = 0; i < model.length; i++) {
      const code = model.charCodeAt(i) - SENTINEL_BASE;
      if (code < 0 || code >= found.length || found[code].kind === "takeaway") continue;
      const near = (x: string): string => x.replace(SENTINELS, "_");
      const before = near(model.slice(Math.max(0, i - SIGN_WINDOW), i)), after = near(model.slice(i + 1, i + 1 + SIGN_WINDOW));
      if (markerNeighbourBad(before, after) || (found[code].kind === "period" && periodNeighbourBad(before, after))) { ok = false; break; }
    }
    if (ok && (/<[^>]*>|!\[|<\//.test(s) || hasLink(s) || hasLink(despaced(s)) || hasLink(model) || hasLink(despaced(model)))) ok = false;
    if (ok) {
      const bare = model.replace(SENTINELS, " ");
      const roman = /[Ⅰ-ⅿ]/.test(sentence);
      if (roman || CAUSE.test(bare) || CHANGE_WORDS.test(bare)) ok = false;
      else { const typed = await checkTyped(bare, facts, w, opts.strictTyped ?? STRICT_TYPED, opts.knownNames); if (typed === null) ok = false; else mine.push(...typed); }
    }
    let final = "";
    if (ok) {
      final = model.replace(SENTINELS, (c) => expanded[c.charCodeAt(0) - SENTINEL_BASE] ?? "").replace(/ {2,}/g, " ").trim();
      if (!final) ok = false;
    }
    const piece = at === lastLine ? ` ${final}` : `${reply ? gap : ""}${bullet}${final}`;
    if (ok && chars + piece.length > maxChars) { lost(sentence); fail(); break; }
    if (!ok) { lost(sentence); fail(); continue; }
    good++; chars += piece.length; reply += piece; lastLine = at; shown.push(...mine);
  }
  if (sentences.length && raw.length > MAX_INPUT_CHARS) { lostMarker = true; fail(); }
  // An answer about a Hierarchy whose figures Ziffr wrote and are all there does not warn about a dropped remark of the model's own.
  const quiet = Boolean(facts.hierarchy) && good > 0 && !lostMarker && (!lostDigit || shown.some((x) => x.kind === "figure" || x.kind === "takeaway"));
  if (failed > 0 && !quiet) reply += `${reply ? (reply.includes("\n") ? "\n" : " ") : ""}${line}`;
  return { text: reply, shown, unchecked: failed > 0 && !quiet, allUnchecked: failed > 0 && good === 0, markers };
}
