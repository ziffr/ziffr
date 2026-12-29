// The number and target check of a Chat Proposal (spec 0123, ticket 4; GLOSSARY: Number Style, Metric, Other Name).
// Pure and database-free on purpose: it gets the person's message of THIS turn and what Ziffr proposes, and says
// whether every value and every target really comes from what the person typed. A model can propose anything; only
// what the person wrote can pass. Nothing here reads earlier text of the conversation: the caller hands in the one
// message that started the turn, so an old "42" cannot be reused (spec 0123, step 2 of the proposal).
//
// The rules (spec 0123 section 1, findings 1, 2, 3, 11, 12 folded in):
//  - every value is read from ONE token of the message by Ziffr's own reader (`readNumber`), with its sign;
//  - each token is used once and is tied to the Metric name (or Other Name) it stands nearest to, as the best
//    one-to-one pairing of names and tokens along the text: "Revenue 42, Orders 17" proposed as Revenue 17 and
//    Orders 42 fails;
//  - `-5` is not `5`; `12%` is a value only for a percent Metric; only `k` is a scale (owner, 2026-12-19): `42k` is read and
//    flagged so the summary can show "42k -> 42,000"; every other scale token ("M", "bn", "Mio", "tausend") is refused;
//  - a year, a date or a period word is never a value;
//  - a currency beside the number must not contradict the Metric's currency unit, and a scaled currency ("TEUR", "k€")
//    counts only when it is the Metric's own unit;
//  - a token whose Number Style reading is a guess (`1.234`: 1234 or 1.234) is not guessed: the person is asked.
import { formatNumber } from "./format";
import type { NumberStyle } from "./number-style";
import { findPeriodWords, numbersIn, DEFAULT_ANSWER_LANGUAGES, type NumberInText } from "./numbers";
import type { YearStart } from "./periods";

/** How many values one proposal may hold (spec 0123, safeguards) and how long a message the check reads. */
export const MAX_PROPOSAL_VALUES = 10;
const MAX_MESSAGE_LENGTH = 4000;

/** A Metric the asker may write, as the check needs it: Ziffr's own key, its name and Other Names, and whether its
 * unit is a percent, and its unit text ("pcs"), which may stand right behind its own number. Names and units come from
 * Ziffr's record, never from the model. */
export type CheckMetric = { key: string; names: readonly string[]; percent: boolean; unit?: string };

/** One value the model proposed, by the key of a Metric Ziffr resolved. */
export type ProposedValue = { metric: string; value: number };

/** What the check needs to know about the person's turn. */
export type NumberCheckContext = {
  /** The person's own message of this turn, and nothing else. */
  message: string;
  style: NumberStyle;
  /** Today as yyyy-mm-dd and the Fiscal Year start: period words such as "August" or "KW 46" are not values. */
  today: string;
  yearStart: YearStart;
  metrics: readonly CheckMetric[];
  languages?: readonly string[];
  monthFirst?: boolean;
};

/** A value that passed: the person's own token, the value Ziffr will record, and how to show both. */
export type CheckedValue = {
  metric: string;
  value: number;
  /** The characters the person wrote ("42k"). */
  token: string;
  /** The value as the Workspace writes it ("42,000"). */
  display: string;
  /** The token had the scale k: the summary says so. */
  scaled: boolean;
};

/** Why a proposal was refused, in a form the caller words for the person. */
export type NumberCheckRefusal =
  | { reason: "nothing_proposed" }
  | { reason: "too_many" }
  | { reason: "message_too_long" }
  | { reason: "unknown_metric"; metric: string }
  | { reason: "no_number" }
  | { reason: "date_or_year"; token: string }
  | { reason: "metric_not_named"; metric: string }
  | { reason: "number_not_in_message"; metric: string }
  | { reason: "number_belongs_to_other_name"; metric: string }
  | { reason: "sign_differs"; metric: string; token: string }
  | { reason: "ambiguous_style"; token: string; asGroup: string; asDecimal: string }
  | { reason: "unreadable_number"; token: string }
  | { reason: "dash_unclear"; token: string }
  | { reason: "scale_unsupported"; token: string }
  /** The person wrote another currency than the Metric's unit ("5 USD" on a "€" Metric). */
  | { reason: "currency_differs"; token: string; currency: string; unit: string }
  | { reason: "percent_not_allowed"; token: string };

/** The answer of the number check. */
export type NumberCheckResult = { ok: true; values: CheckedValue[] } | ({ ok: false } & NumberCheckRefusal);

// ---- Reading the message ----

// Zero-width and bidirectional marks join the letters around them ("Rev<ZWSP>enue" is "Revenue"); other control
// characters and line breaks are spaces.
const ZERO_WIDTH = new RegExp("[\\p{Default_Ignorable_Code_Point}\\p{Cf}]", "gu");
const ZERO_WIDTH_ONE = new RegExp(ZERO_WIDTH.source, "u");
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "gu");

/** Text as the check compares names: compatibility-normalised, invisible and bidirectional marks removed, runs of
 * white space one space, lower case. Only names and the Metric text go through it; numbers never do, because
 * normalising rewrites digits ("5\u00b2" would become "52", a full-width "42" would become "42"). */
export function foldText(text: string): string {
  return foldWithMap(text).text;
}

/** The message folded for name matching, and for each folded character where its source starts and ends in the
 * original. Folding is per cluster (a base character with the combining marks after it), so "e" and an accent
 * that follows it are normalised together, as one letter, and never apart. */
function foldWithMap(original: string): { text: string; map: number[]; end: number[] } {
  let text = "";
  const map: number[] = [];
  const end: number[] = [];
  const chars = Array.from(original);
  let at = 0;
  for (let i = 0; i < chars.length; ) {
    const from = at;
    let group = "";
    let j = i;
    do {
      const ch = chars[j];
      at += ch.length;
      if (!ZERO_WIDTH_ONE.test(ch)) group += ch;
      j++;
    } while (j < chars.length && (/^\p{M}$/u.test(chars[j]) || ZERO_WIDTH_ONE.test(chars[j])));
    i = j;
    if (group === "") continue;
    const norm = group.normalize("NFKC");
    const folded = /^[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+$/u.test(norm) ? " " : norm.toLocaleLowerCase("en");
    for (const c of folded) {
      if (c === " " && (text === "" || text.endsWith(" "))) continue;
      for (let k = 0; k < c.length; k++) {
        map.push(from);
        end.push(at);
      }
      text += c;
    }
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    map.pop();
    end.pop();
  }
  return { text, map, end };
}

/** Where the blanks after a number end, when a percent sign or a letter follows them: a hidden mark in that gap may
 * hide a scale or percent sign from the reader, so it counts as touching the number. */
function gapEnd(text: string, to: number): number {
  let e = to;
  while (e < text.length && /^[ \p{M}]$/u.test(text[e])) e++;
  return e < text.length && /[%\p{L}]/u.test(text[e]) ? e : to;
}

/** The message as numbers are read from it: every character at its own place, only hidden marks as spaces. */
const plainText = (original: string) => original.replace(ZERO_WIDTH, (m) => " ".repeat(m.length)).replace(CONTROL, " ");

const blank = (text: string, from: number, to: number) => text.slice(0, from) + " ".repeat(to - from) + text.slice(to);

// A date written with marks: 2026-08-01, 7.12. or 7.12.2026, 11/12 or 11/12/2026. Its digits are never a value.
const DATES = [/\b\d{4}-\d{1,2}-\d{1,2}\b/gu, /(?<![\d.,])\d{1,2}\.\d{1,2}\.(?:\d{2,4})?(?![\d])/gu, /(?<![\d.,/])\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?![\d/])/gu];
// A scale in words the reader does not know: refused, never read as the bare number.
const UNSUPPORTED_SCALE = /^\s*(?:[kmbt]|bn|tn|mio|mln|mil|mila|bln|mld|md|mrd|mill\p{L}*|tril[lj]\p{L}*|bilion\p{L}*|mili[oóa]\p{L}*|miljoen\p{L}*|miljard\p{L}*|bilj\p{L}*|billi?[oó]\p{L}*|duizend\p{L}*|tsd|tausend\p{L}*|thousand\p{L}*|hundred\p{L}*|hundert\p{L}*|miles(?=\s+de(?!\p{L}))|mn|mm|lakhs?|crores?)(?![\p{L}\p{N}])\.?/iu;
const PERCENT_AFTER = /^\s*(?:%|percent\b|prozent\b|pct\b)/iu;

type Token = {
  from: number;
  to: number;
  /** What the person wrote, with its unit mark when it is a percent. */
  text: string;
  state: "ok" | "ambiguous" | "unreadable" | "dash" | "scale_unsupported" | "year";
  /** A Metric's unit written right behind the number: it counts only for a Metric with that unit. */
  unit?: string;
  value: number | null;
  /** The currency words written beside the number. */
  money?: Money[];
  percent: boolean;
  scaled: boolean;
  asGroup?: number;
  asDecimal?: number;
};

const writeValue = (v: number, style: NumberStyle) => formatNumber(v, Math.min(6, (String(Math.abs(v)).split(".")[1] ?? "").length), style);

// A single mark followed by exactly three digits after a first group of one to three that does not start with 0
// ("1.234", "1,234"): the Number Style would settle it, but the person may write another style than their Workspace.
function ambiguousReading(text: string): { asGroup: number; asDecimal: number } | null {
  const m = /^[+\-−]?(\d{1,3})([.,])(\d{3})$/u.exec(text.trim());
  if (!m || m[1].startsWith("0")) return null;
  const sign = /^[\-−]/u.test(text.trim()) ? -1 : 1;
  return { asGroup: sign * Number(m[1] + m[3]), asDecimal: sign * Number(`${m[1]}.${m[3]}`) };
}

const SIGN_CHAR = new RegExp("^[+\\p{Pd}\\u2212\\ufe62\\ufe63\\uff0b\\uff0d]$", "u");
const SKIPPED = new RegExp("^[ \\p{M}\\p{Sc}]$", "u");

// The one definition of a currency, in any case: the ISO 4217 codes.
const ISO = "AED|AFN|ALL|AMD|ANG|AOA|ARS|AUD|AWG|AZN|BAM|BBD|BDT|BGN|BHD|BIF|BMD|BND|BOB|BRL|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHF|CLP|CNY|COP|CRC|CUP|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|EUR|FJD|FKP|GBP|GEL|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HRK|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LAK|LBP|LKR|LRD|LSL|LYD|MAD|MDL|MGA|MKD|MMK|MNT|MOP|MRU|MUR|MVR|MWK|MXN|MYR|MZN|NAD|NGN|NIO|NOK|NPR|NZD|OMR|PAB|PEN|PGK|PHP|PKR|PLN|PYG|QAR|RON|RSD|RUB|RWF|SAR|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SLL|SOS|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TOP|TRY|TTD|TWD|TZS|UAH|UGX|USD|UYU|UZS|VES|VND|VUV|WST|XAF|XCD|XCG|XOF|XPF|YER|ZAR|ZMW|ZWG";
const CURRENCY_BODY = `(?:\\p{Sc}+|\\p{L}{1,2}\\p{Sc}+|(?:${ISO}))`;
const CURRENCY_WORD = new RegExp(`^${CURRENCY_BODY}[,;.:!?]*$`, "iu");
// A word that makes a number negative, in the product languages (en, de, fr, es, it, nl).
const NEGATION_WORD = /^(?:minus|neg|negative|negativ(?:e[rsnm]?|[oia]s?)?|n[ée]gati(?:f|ve)s?|moins|menos|meno|negatie(?:f|ve))$/iu;
// Dutch "min" is read so only before a number: behind it, it is minutes.
const NEGATION_BEFORE = /^min$/iu;
const bare = (word: string) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
const negatesBefore = (word: string) => NEGATION_WORD.test(bare(word)) || NEGATION_BEFORE.test(bare(word));
// A dash standing alone beside the number: a minus sign or a separator, which only the person knows.
const LONE_DASH = new RegExp("^[\\p{Pd}\\u2212\\ufe62\\uff0b]+$", "u");

// A currency with a scale of its own: "TEUR", "T€", "k$", "Mio€", "€k". The code is upper case, or one of the most
// common ones, so that words such as "tall" or "mall" are not read as a scaled currency.
const SCALED_CODE = `(?:${ISO}|[Ee]ur|[Uu]sd|[Gg]bp|[Cc]hf|\\p{Sc}+)`;
const SCALED_CURRENCY = new RegExp(`^(?:(?:[kKtTmM]|[Mm]io\\.?|[Mm]rd\\.?)${SCALED_CODE}|(?:${ISO}|\\p{Sc}+)[km])[,;.:!?]*$`, "u");
const isMoney = (word: string) => CURRENCY_WORD.test(word) || SCALED_CURRENCY.test(word);
/** A currency word as the person wrote it; `scaled` when it carries a scale ("TEUR", "Mio €"). */
type Money = { word: string; scaled: boolean };
const moneyOf = (word: string): Money => ({ word: word.replace(/[,;.:!?]+$/u, ""), scaled: SCALED_CURRENCY.test(word) });

/** Steps back over blank-delimited words that are only a currency, and returns the word before them (or null).
 * The currencies passed are added to `found`. */
function wordBeforeCurrency(text: string, end: number, found: Money[] = []): string | null {
  let e = end;
  for (;;) {
    while (e > 0 && /^\s$/u.test(text[e - 1])) e--;
    let s0 = e;
    while (s0 > 0 && !/^\s$/u.test(text[s0 - 1])) s0--;
    if (e === s0) return null;
    const w = text.slice(s0, e);
    if (!isMoney(w)) return w;
    found.push(moneyOf(w));
    e = s0;
  }
}

/** The same forward: the first word after the number that is not only a currency, with where it starts (or null).
 * A currency behind a sentence mark belongs to what follows, so it is not added to `found`. */
function wordAfterCurrency(text: string, start: number, found: Money[] = []): { word: string; at: number } | null {
  let b = start;
  let open = !/[,;.!?]$/u.test(text.slice(0, start));
  for (;;) {
    while (b < text.length && /^\s$/u.test(text[b])) b++;
    let e = b;
    while (e < text.length && !/^\s$/u.test(text[e])) e++;
    if (e === b) return null;
    const w = text.slice(b, e);
    if (!isMoney(w)) return { word: w, at: b };
    if (open) found.push(moneyOf(w));
    if (/[,;.!?]$/u.test(w)) open = false;
    b = e;
  }
}

// ---- The currency beside the number ----

const DOLLARS = "USD AUD CAD NZD HKD SGD MXN ARS CLP COP TWD BSD BBD BMD BZD BND FJD GYD JMD KYD LRD NAD SBD SRD TTD XCD".split(" ");
// The signs as they are usually meant; a sign shared by several currencies stands for all of them.
const SIGN_CODES: Readonly<Record<string, readonly string[]>> = {
  "€": ["EUR"], "£": ["GBP", "GIP", "FKP", "SHP", "EGP"], "$": DOLLARS, "¥": ["JPY", "CNY"], "₹": ["INR"], "₨": ["INR", "PKR", "LKR", "NPR", "MUR", "SCR"],
  "₩": ["KRW"], "₽": ["RUB"], "₺": ["TRY"], "₪": ["ILS"], "₫": ["VND"], "฿": ["THB"], "₴": ["UAH"], "₦": ["NGN"], "₱": ["PHP"],
  "us$": ["USD"], "a$": ["AUD"], "au$": ["AUD"], "c$": ["CAD"], "ca$": ["CAD"], "nz$": ["NZD"], "hk$": ["HKD"], "s$": ["SGD"], "r$": ["BRL"], "mx$": ["MXN"],
};
// Codes that are everyday words: they are a currency only when written in capitals.
const WORDLIKE = new Set(["all", "top", "try", "mad", "cup", "pen", "bob", "gel", "mop", "sos", "ang", "bam"]);
const SCALE_PREFIX = "(?:(?:[kKtTmM]|[Mm]io\\.?|[Mm]rd\\.?) ?)?";
// Where a unit names a currency: a sign, or a code in capitals, with or without a scale before it.
const UNIT_CURRENCY = new RegExp(`\\p{L}{0,2}\\p{Sc}|(?<!\\p{L})${SCALE_PREFIX}(?:${ISO})(?!\\p{L})`, "u");

/** The ISO codes a currency word or unit may mean, or null when it names no currency. */
function codesOf(text: string): readonly string[] | null {
  const code = new RegExp(`(${ISO})[km]?$`, "iu").exec(text)?.[1];
  if (code) return WORDLIKE.has(code) ? null : [code.toUpperCase()];
  const sign = /(\p{L}{0,2})(\p{Sc})/u.exec(text.toLowerCase());
  if (!sign) return null;
  return SIGN_CODES[sign[1] + sign[2]] ?? SIGN_CODES[sign[2]] ?? [sign[2]];
}

/** What is wrong with the currencies beside a number for a Metric with this unit: a scale it does not have, or another
 * currency than its own. */
function moneyProblem(token: { money?: Money[]; text: string }, unit: string | undefined, metrics: readonly CheckMetric[]): { reason: "scale_unsupported"; token: string } | { reason: "currency_differs"; token: string; currency: string; unit: string } | null {
  const own = foldText(unit ?? "");
  const inUnit = UNIT_CURRENCY.exec(unit ?? "")?.[0];
  const ours = inUnit ? codesOf(inUnit) : null;
  // A word of a Metric's name ("PEN stock") is the name's, not a currency.
  const named = new Set(metrics.flatMap((m) => m.names.flatMap((n) => foldText(n).split(" "))));
  for (const { word, scaled } of token.money ?? []) {
    const folded = foldText(word);
    if (folded === own || named.has(folded)) continue;
    if (scaled) return { reason: "scale_unsupported", token: `${token.text} ${word}` };
    const theirs = ours ? codesOf(word) : null;
    if (ours && theirs && !theirs.some((c) => ours.includes(c))) return { reason: "currency_differs", token: token.text, currency: word, unit: unit!.trim() };
  }
  return null;
}

/** The index of the first character before `from` that is not a blank, a mark, a currency symbol or a currency code. */
function beforeNumber(text: string, from: number): number {
  let i = from - 1;
  for (;;) {
    if (i >= 0 && SKIPPED.test(text[i])) i--;
    else if (i >= 2 && new RegExp(`^(?:${ISO})$`, "iu").test(text.slice(i - 2, i + 1)) && !/\p{L}/u.test(text[i - 3] ?? "")) i -= 3;
    else return i;
  }
}

/** The index of the first character after `to` that is not a blank, a mark, a currency symbol or a currency code. */
function afterNumber(text: string, to: number): number {
  let i = to;
  for (;;) {
    if (i < text.length && SKIPPED.test(text[i])) i++;
    else if (i + 3 <= text.length && new RegExp(`^(?:${ISO})$`, "iu").test(text.slice(i, i + 3)) && !/\p{L}/u.test(text[i + 3] ?? "")) i += 3;
    else return i;
  }
}

/** True when a sign of any kind stands before the number, with only blanks, marks or currency between: it may belong
 * to it ("-5", "- $5", an en dash). Fail closed: the person is asked to type the number again. */
function signBehind(text: string, from: number): boolean {
  const i = beforeNumber(text, from);
  return i >= 0 && SIGN_CHAR.test(text[i]);
}

/** True when the number is wrapped in brackets, as an accounting loss is written: "(5)". */
function bracketed(text: string, from: number, to: number): boolean {
  const i = beforeNumber(text, from);
  const k = afterNumber(text, to);
  return i >= 0 && text[i] === "(" && text[k] === ")";
}

// ---- The shapes of an amount (an allowlist) ----

// A currency before the digits: a symbol ("$", "€"), a letter and a symbol ("A$", "US$"), or a code ("EUR", "eur").
const PREFIX_OK = new RegExp(`^(?:[\\p{L}\\p{N}\\p{M}_ ]*[:=]|[\\u2022\\u00b7\\u25aa\\u25e6*])?${CURRENCY_BODY}?$`, "iu");
const SUFFIX_OK = new RegExp(`^(?:${ISO})?[,;.:!?]*$`, "iu");
const SIGN_OR_OPEN = new RegExp("^[+\\p{Pd}\\u2212\\ufe62\\uff0b(\\[{]|[+\\p{Pd}\\u2212\\ufe62\\uff0b(\\[{]$", "u");
const SIGN_OR_CLOSE = new RegExp("^[+\\p{Pd}\\u2212\\ufe62\\uff0b)\\]}]|[+\\p{Pd}\\u2212\\ufe62\\uff0b)\\]}]$", "u");

/** Whether the words after the number begin with a Metric's name that holds this word ("Negative reviews"): the word
 * is then the name's, not the number's. */
function startsName(rest: string, word: string, metrics: readonly CheckMetric[]): boolean {
  const folded = foldText(rest);
  return metrics.some((m) => m.names.some((raw) => {
    const name = foldText(raw);
    return name.split(" ").includes(foldText(word)) && folded.startsWith(name) && !/[\p{L}\p{N}]/u.test(folded[name.length] ?? "");
  }));
}

/** Accepts an amount only in a shape on the allowlist. The word the digits stand in (up to the next blank) is
 * [name and colon] [currency] [digits with an own plain "-" and a scale or percent sign] [currency code or a Metric's
 * unit] [sentence mark], and nothing else: no other dash, no bracket, no trailing sign, no stray letters. The words
 * beside it may not begin or end in a sign or a bracket, nor negate it, so "- 5", "(5)", "5 -" and "5 negative" are
 * not read. Anything else is refused: ask again. */
function shapeOf(text: string, from: number, to: number, metrics: readonly CheckMetric[]): { state: "ok" | "unreadable" | "dash"; unit?: string; money?: Money[]; /** Where the number's unit ends, when it has one. */ unitEnd?: number } {
  const isBlank = (c: string) => /^\s$/u.test(c);
  let ws = from;
  while (ws > 0 && !isBlank(text[ws - 1])) ws--;
  let we = to;
  while (we < text.length && !isBlank(text[we])) we++;
  const bad = { state: "unreadable" } as const;
  const label = text.slice(ws, from);
  if (!PREFIX_OK.test(label) || label.split(/[^\p{L}]+/u).some(negatesBefore)) return bad;
  const suffix = text.slice(to, we);
  let unit: string | undefined;
  if (!SUFFIX_OK.test(suffix)) {
    unit = foldText(suffix.replace(/[,;.:!?]+$/u, ""));
    if (!unit || !metrics.some((m) => foldText(m.unit ?? "") === unit)) return bad;
  }
  // The word before and the word after, and the currencies passed on the way.
  const money: Money[] = [];
  const written = new RegExp(`(?:${CURRENCY_BODY}|(?:[kKtTmM]|[Mm]io\\.?|[Mm]rd\\.?)${SCALED_CODE})$`, "iu").exec(label.replace(/^.*[:=\u2022\u00b7\u25aa\u25e6*]/u, ""))?.[0];
  if (written) money.push(moneyOf(written));
  if (isMoney(suffix)) money.push(moneyOf(suffix));
  const before: Money[] = [];
  const prev = wordBeforeCurrency(text, ws, before);
  // A scale before the currency ("Mio € 5") is that currency's.
  if (prev !== null && before.length && UNSUPPORTED_SCALE.test(prev)) before.push({ word: `${prev} ${before.at(-1)!.word}`, scaled: true });
  money.push(...before);
  const next = wordAfterCurrency(text, we, money);
  /** What a word behind the number (or behind its unit) does to it: a lone dash, a sign, a bracket or a negation. */
  const spoils = (w: { word: string; at: number } | null): "unreadable" | "dash" | null => {
    if (w === null) return null;
    if (LONE_DASH.test(w.word)) return "dash";
    if (SIGN_OR_CLOSE.test(w.word)) return "unreadable";
    return NEGATION_WORD.test(bare(w.word)) && !startsName(text.slice(w.at), bare(w.word), metrics) ? "unreadable" : null;
  };
  if (prev !== null && LONE_DASH.test(prev)) return { state: "dash" };
  if (prev !== null && (SIGN_OR_OPEN.test(prev) || negatesBefore(prev))) return bad;
  const behind = spoils(next);
  if (behind) return { state: behind };
  // The unit may stand glued ("5pcs") or as the next word ("5 pcs"): what follows it is still this number's.
  let unitEnd = unit ? we : undefined;
  if (!unit && next !== null && metrics.some((m) => m.unit && foldText(m.unit) === foldText(next.word.replace(/[,;.:!?]+$/u, "")))) unitEnd = next.at + next.word.length;
  if (unitEnd !== undefined) {
    const past = spoils(wordAfterCurrency(text, unitEnd, money));
    if (past) return { state: past };
  }
  return { state: "ok", unit, unitEnd, money };
}

/** The text with each Metric's own unit, written right behind digits ("5pcs"), blanked: the number reader takes no
 * digits that letters are glued to. A unit that could be a scale ("m": metres or million) stays, so it is refused. */
function withoutGluedUnits(text: string, metrics: readonly CheckMetric[]): string {
  let out = text;
  for (const { unit } of metrics) {
    if (!unit || !/^\p{L}+$/u.test(unit) || /^(?:k|m|b|t|bn)$/iu.test(unit) || UNSUPPORTED_SCALE.test(unit)) continue;
    out = out.replace(new RegExp(`(?<=\\d)${unit}(?![\\p{L}\\p{N}\\p{M}])`, "giu"), (found) => " ".repeat(found.length));
  }
  return out;
}

function tokensOf(ctx: NumberCheckContext, text: string): { tokens: Token[]; sawYearOrDate: string | null } {
  let work = text;
  let sawYearOrDate: string | null = null;
  for (const re of DATES) {
    re.lastIndex = 0;
    for (const m of [...work.matchAll(re)]) {
      sawYearOrDate ??= m[0];
      work = blank(work, m.index!, m.index! + m[0].length);
    }
  }
  const languages = ctx.languages ?? DEFAULT_ANSWER_LANGUAGES;
  const found = findPeriodWords(work, ctx.today, ctx.yearStart, languages, ctx.monthFirst ?? false);
  // As the reader of answers does: a year beside other period words is the value ("KW 46: 2050"), alone it is the year.
  const lone = (w: { text: string }) => /^\d{4}$/u.test(w.text);
  const words = found.some((w) => !lone(w)) ? found.filter((w) => !lone(w)) : found;
  for (const w of words) {
    if (lone(w)) sawYearOrDate ??= w.text;
    work = blank(work, w.from, w.to);
  }
  // Where the message holds a hidden mark. A number it touches, or whose sign it stands behind, is not read: it may
  // have been split or had its sign hidden.
  const hidden: number[] = [];
  // By code point, so a mark outside the first plane is found at its UTF-16 offset; a combining mark counts too.
  const markOne = new RegExp("[\\p{Default_Ignorable_Code_Point}\\p{Cf}\\p{M}]", "u");
  for (let i = 0; i < ctx.message.length; ) {
    const cp = ctx.message.codePointAt(i) as number;
    const len = cp > 0xffff ? 2 : 1;
    if (markOne.test(String.fromCodePoint(cp))) for (let k = 0; k < len; k++) hidden.push(i + k);
    i += len;
  }
  const tokens: Token[] = [];
  for (const n of numbersIn(withoutGluedUnits(work, ctx.metrics), ctx.style) as NumberInText[]) {
    const after = work.slice(n.to);
    const percent = PERCENT_AFTER.exec(after);
    const base: Token = { from: n.from, to: n.to + (percent ? percent[0].length : 0), text: text.slice(n.from, n.to + (percent ? percent[0].length : 0)).trim(), state: "ok", value: n.value, percent: Boolean(percent), scaled: /k$/iu.test(n.text) };
    const shape = shapeOf(text, n.from, base.to, ctx.metrics);
    // A scale behind a currency ("5 EUR Mio"), which the text right after the number does not show.
    // Read from that word on: some scale words are known only with what follows ("miles de").
    const fromWord = (rest: string) => { const w = wordAfterCurrency(rest, 0); return w === null ? "" : rest.slice(w.at); };
    const behind = fromWord(work.slice(base.to));
    // And behind the number's unit ("5pcs Mio", "5 pcs k"), which hides the scale from both looks above.
    const pastUnit = shape.unitEnd === undefined ? "" : work.slice(shape.unitEnd);
    const scaleAfterUnit = UNSUPPORTED_SCALE.test(pastUnit) || UNSUPPORTED_SCALE.test(fromWord(pastUnit));
    if (new RegExp("[^\\S ]|[\\u0000-\\u001f\\u007f-\\u009f]", "u").test(ctx.message.slice(n.from, n.to))) tokens.push({ ...base, state: "unreadable" });
    else if (hidden.some((h) => h >= n.from - 1 && h <= gapEnd(work, n.to))) tokens.push({ ...base, state: "unreadable" });
    else if (/^\+/u.test(n.text) || shape.state !== "ok") tokens.push({ ...base, state: shape.state === "dash" ? "dash" : "unreadable" });
    else if ((!/^[+\-\u2212]/u.test(n.text) && signBehind(work, n.from)) || bracketed(work, n.from, n.to)) tokens.push({ ...base, state: "unreadable" });
    else if (/^\d{4}$/u.test(n.text) && Number(n.text) >= 1900 && Number(n.text) <= 2100) {
      sawYearOrDate ??= n.text;
      tokens.push({ ...base, state: "year" });
    } else if (n.value === null) tokens.push({ ...base, state: "unreadable" });
    else if (/\p{N}/u.test(work[n.from - 1] ?? "") || /^\s*\p{N}/u.test(after)) tokens.push({ ...base, state: "unreadable" });
    // The shared reader also knows M and bn; a chat value never takes them (a wrong factor of a million is not undoable by eye).
    else if (/(?:M|bn)$/u.test(n.text) || UNSUPPORTED_SCALE.test(after) || UNSUPPORTED_SCALE.test(behind) || scaleAfterUnit) tokens.push({ ...base, state: "scale_unsupported" });
    else {
      const amb = ambiguousReading(n.text.replace(/\s?(?:[kKM]|bn)$/u, ""));
      const read: Token = { ...base, unit: shape.unit, money: shape.money };
      tokens.push(amb ? { ...read, state: "ambiguous", asGroup: amb.asGroup, asDecimal: amb.asDecimal } : read);
    }
  }
  return { tokens, sawYearOrDate };
}

// ---- Reading twice ----

const MARKS = new RegExp("^[\\p{Default_Ignorable_Code_Point}\\p{Cf}\\p{M}]$", "u");

/** The message with every invisible and combining mark taken out (the letters and digits around them joined), and for
 * each remaining UTF-16 unit where it starts and ends in the original. */
function joinedMessage(original: string): { text: string; start: number[]; end: number[] } {
  let text = "";
  const start: number[] = [];
  const end: number[] = [];
  for (let i = 0; i < original.length; ) {
    const cp = original.codePointAt(i) as number;
    const len = cp > 0xffff ? 2 : 1;
    const ch = String.fromCodePoint(cp);
    if (!MARKS.test(ch)) {
      for (let k = 0; k < len; k++) {
        start.push(i);
        end.push(i + len);
      }
      text += ch;
    }
    i += len;
  }
  return { text, start, end };
}

/** Reads the numbers a second time with the marks removed. Where the two readings differ in any token (its place, value,
 * scale, percent sign or state) the tokens involved are unreadable: an invisible mark may have split a number, hidden
 * a sign or broken a scale word, so the person is asked to type it again. Fail closed. */
function crossRead(ctx: NumberCheckContext, spaced: Token[]): Token[] {
  const j = joinedMessage(ctx.message);
  if (j.text === ctx.message) return spaced;
  const other = tokensOf({ ...ctx, message: j.text }, plainText(j.text)).tokens.map((t) => ({
    ...t,
    from: j.start[t.from] ?? t.from,
    to: j.end[t.to - 1] ?? t.to,
  }));
  const key = (t: Token) => `${t.from}:${t.to}:${t.state}:${t.value}:${t.percent}:${t.scaled}`;
  const a = new Set(spaced.map(key));
  const b = new Set(other.map(key));
  const out: Token[] = spaced.map((t) => (b.has(key(t)) ? t : { ...t, state: "unreadable" as const }));
  for (const t of other) if (!a.has(key(t))) out.push({ ...t, text: ctx.message.slice(t.from, t.to).trim(), state: "unreadable" });
  return out.sort((x, y) => x.from - y.from || x.to - y.to);
}

// ---- Finding names ----

type Occurrence = { metric: string; from: number; to: number };

function occurrencesOf(folded: { text: string; map: number[]; end: number[] }, metrics: readonly CheckMetric[]): Occurrence[] {
  const { text, map, end } = folded;
  const all: Occurrence[] = [];
  for (const m of metrics) {
    for (const raw of m.names) {
      const name = foldText(raw);
      if (!name) continue;
      for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
        const before = text[at - 1];
        const after = text[at + name.length];
        if ((before && /[\p{L}\p{N}\p{M}]/u.test(before)) || (after && /[\p{L}\p{N}\p{M}]/u.test(after))) continue;
        // Places in the original message, so they line up with the tokens.
        all.push({ metric: m.key, from: map[at], to: end[at + name.length - 1] });
      }
    }
  }
  // A name inside a longer name of another Metric ("Revenue" in "Revenue EU") is the longer one, not both.
  const kept = all.filter((a) => !all.some((b) => b !== a && b.metric !== a.metric && b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from));
  // The same place named twice by one Metric (name and Other Name alike) counts once.
  const seen = new Set<string>();
  return kept
    .filter((o) => {
      const k = `${o.metric}:${o.from}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

const gap = (o: Occurrence, t: Token) => (t.from >= o.to ? t.from - o.to : o.from >= t.to ? o.from - t.to : 0);

// The best pairing of names and tokens along the text. On a line the cheapest pairing keeps the order (the first name
// with the first token paired, and so on), so a dynamic program over the two sorted lists finds it. Leaving a token
// or a name unpaired costs more than any distance, so as many pairs as possible are made, then the shortest total
// distance wins.
function pair(names: Occurrence[], tokens: Token[]): Map<number, number> {
  const SKIP = 1_000_000;
  const n = names.length;
  const t = tokens.length;
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(t + 1).fill(0));
  for (let i = n; i >= 0; i--) {
    for (let j = t; j >= 0; j--) {
      if (i === n && j === t) continue;
      const options: number[] = [];
      if (i < n) options.push(SKIP + cost[i + 1][j]);
      if (j < t) options.push(SKIP + cost[i][j + 1]);
      if (i < n && j < t) options.push(gap(names[i], tokens[j]) + cost[i + 1][j + 1]);
      cost[i][j] = Math.min(...options);
    }
  }
  const out = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < n && j < t) {
    const here = cost[i][j];
    if (here === gap(names[i], tokens[j]) + cost[i + 1][j + 1]) {
      out.set(j, i);
      i++;
      j++;
    } else if (here === SKIP + cost[i + 1][j]) i++;
    else j++;
  }
  return out;
}

const sameValue = (a: number, b: number) => (a === 0 && b === 0) || a === b;

/** Checks that every proposed value comes from one token of this turn's message, tied to its Metric's name, read by
 * Ziffr's own reader. Never throws on odd input: the answer is a refusal. */
export function checkProposedNumbers(ctx: NumberCheckContext, proposed: readonly ProposedValue[]): NumberCheckResult {
  if (!proposed.length) return { ok: false, reason: "nothing_proposed" };
  if (proposed.length > MAX_PROPOSAL_VALUES) return { ok: false, reason: "too_many" };
  if (typeof ctx.message !== "string" || ctx.message.length > MAX_MESSAGE_LENGTH) return { ok: false, reason: "message_too_long" };
  const byKey = new Map(ctx.metrics.map((m) => [m.key, m]));
  for (const p of proposed) {
    if (!byKey.has(p.metric)) return { ok: false, reason: "unknown_metric", metric: p.metric };
    if (typeof p.value !== "number" || !Number.isFinite(p.value)) return { ok: false, reason: "unreadable_number", token: String(p.value) };
  }
  // Numbers are read from the message as typed (digits are never normalised); names from a folded copy whose
  // places map back to it.
  const plain = plainText(ctx.message);
  const spaced = tokensOf(ctx, plain);
  const { sawYearOrDate } = spaced;
  const tokens = crossRead(ctx, spaced.tokens);
  // The tokens that can be a value at all; a year is only noted for the message to the person.
  const candidates = tokens.filter((t) => t.state !== "year");
  if (!candidates.length) return sawYearOrDate ? { ok: false, reason: "date_or_year", token: sawYearOrDate } : { ok: false, reason: "no_number" };
  const names = occurrencesOf(foldWithMap(ctx.message), ctx.metrics);
  const paired = pair(names, candidates);
  const used = new Set<number>();
  const values: CheckedValue[] = [];
  for (const p of proposed) {
    const metric = byKey.get(p.metric)!;
    if (!names.some((o) => o.metric === p.metric)) return { ok: false, reason: "metric_not_named", metric: p.metric };
    const mine = [...paired.entries()].filter(([, nameIndex]) => names[nameIndex].metric === p.metric).map(([j]) => j);
    let hit = -1;
    let problem: NumberCheckRefusal | null = null;
    for (const j of mine) {
      if (used.has(j)) continue;
      const tok = candidates[j];
      const money = moneyProblem(tok, metric.unit, ctx.metrics);
      if (tok.state === "ambiguous") problem ??= { reason: "ambiguous_style", token: tok.text, asGroup: writeValue(tok.asGroup!, "1,234.5"), asDecimal: writeValue(tok.asDecimal!, "1,234.5") };
      else if (tok.state === "unreadable") problem ??= { reason: "unreadable_number", token: tok.text };
      else if (tok.state === "dash") problem ??= { reason: "dash_unclear", token: tok.text };
      else if (tok.unit && tok.unit !== foldText(metric.unit ?? "")) problem ??= { reason: "unreadable_number", token: tok.text };
      else if (tok.state === "scale_unsupported") problem ??= { reason: "scale_unsupported", token: tok.text };
      else if (money) problem ??= money;
      else if (tok.percent && !metric.percent) problem ??= { reason: "percent_not_allowed", token: tok.text };
      else if (tok.value !== null && sameValue(tok.value, p.value)) {
        hit = j;
        break;
      } else if (tok.value !== null && sameValue(Math.abs(tok.value), Math.abs(p.value))) problem ??= { reason: "sign_differs", metric: p.metric, token: tok.text };
    }
    if (hit === -1) {
      if (problem) return { ok: false, ...problem };
      // The value stands in the message, but beside another name, or nowhere.
      const elsewhere = candidates.some((tok, j) => !used.has(j) && tok.state === "ok" && tok.value !== null && sameValue(tok.value, p.value));
      return { ok: false, reason: elsewhere ? "number_belongs_to_other_name" : "number_not_in_message", metric: p.metric };
    }
    used.add(hit);
    const tok = candidates[hit];
    values.push({ metric: p.metric, value: p.value, token: tok.text, display: writeValue(p.value, ctx.style), scaled: tok.scaled });
  }
  return { ok: true, values };
}

// ---- Named target (undo, and the later actions) ----

/** A target the person may name: Ziffr's key and its name and Other Names. */
export type TargetName = { key: string; names: readonly string[] };

/** The answer of the target check. */
export type TargetCheckResult = { ok: true } | { ok: false; reason: "target_not_named" | "message_too_long" | "unknown_target" };

/** Whether the person's message of this turn names the target by its name or an Other Name. "Take it back" alone
 * names nothing, so an instruction hidden in a Metric's description cannot introduce a target. */
export function checkNamedTarget(message: string, targets: readonly TargetName[], proposedKey: string): TargetCheckResult {
  if (typeof message !== "string" || message.length > MAX_MESSAGE_LENGTH) return { ok: false, reason: "message_too_long" };
  if (!targets.some((t) => t.key === proposedKey)) return { ok: false, reason: "unknown_target" };
  const named = occurrencesOf(foldWithMap(message), targets.map((t) => ({ key: t.key, names: t.names, percent: false })));
  return named.some((o) => o.metric === proposedKey) ? { ok: true } : { ok: false, reason: "target_not_named" };
}

// ---- A change to many Metrics (spec 0138) ----

/** The keys of the targets the message names on word boundaries; a name inside a longer known name is the longer one. */
export function namedKeys(message: string, targets: readonly TargetName[]): Set<string> {
  if (typeof message !== "string" || message.length > MAX_MESSAGE_LENGTH) return new Set();
  return new Set(occurrencesOf(foldWithMap(message), targets.map((t) => ({ key: t.key, names: t.names, percent: false }))).map((o) => o.metric));
}

/** Whether every one of these numbers (the limits of a range) is its own token of the message, read as a recorded value is
 * (sign, scale, Number Style, hidden marks); `percentOk` when a percent sign may stand on it, `unit` when all the changed
 * Metrics share one that may stand behind it. */
export function checkTypedNumbers(ctx: Pick<NumberCheckContext, "message" | "style" | "today" | "yearStart">, values: readonly number[], percentOk: boolean, unit?: string): boolean {
  if (ctx.message.length > MAX_MESSAGE_LENGTH) return false;
  const c: NumberCheckContext = { ...ctx, metrics: unit ? [{ key: "", names: [], percent: percentOk, unit }] : [] };
  const free = crossRead(c, tokensOf(c, plainText(c.message)).tokens).filter((t) => t.state === "ok" && t.value !== null && (percentOk || !t.percent) && !moneyProblem(t, unit, c.metrics));
  return values.every((v) => {
    const i = free.findIndex((t) => sameValue(t.value as number, v));
    if (i !== -1) free.splice(i, 1);
    return i !== -1;
  });
}
