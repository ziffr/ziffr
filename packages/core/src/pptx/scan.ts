// Finding the numbers and date words in one paragraph of an uploaded .pptx and reading each one's shape (spec 0118,
// ticket 3; GLOSSARY: Number Style, Period). The shape is what `writeValue` takes, so writing the old number in its shape
// gives the old text back wherever Ziffr can write it. Digits that are part of a name ("CO2", "3D", "2nd") are not
// numbers. The text is untrusted: every look to either side is of a few characters only, so a long paragraph stays cheap.

import { NUMBER_STYLES } from "@ziffr/figures";
import type { NumberFormat } from "./places";

/** A date word as `writePeriod` can write it again. */
export type PeriodShape = { span: "day" | "week" | "month" | "quarter" | "half" | "year"; short: boolean };

/** One find in a paragraph: a number, a date word, or digits that look like a date or time Ziffr does not write. */
export type Found = { start: number; old: string } & (
  | { holds: "number"; value: number; format: NumberFormat }
  | { holds: "period"; period: PeriodShape }
  | { holds: "other" }
);

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const LONG_MONTH = /^(?:January|February|March|April|June|July|August|September|October|November|December)/;
const YEARS = "(?:(?:19|20)\\d\\d|\\d\\d)";
const FY = `(?:FY ?)?${YEARS}(?:/\\d\\d)?`;

type Kind = PeriodShape | null;

// Tried in this order; an earlier find keeps its characters. A null kind is a date or time that is not written again.
const DATES: [string, (old: string) => Kind][] = [
  [`Week of \\d{1,2} ${MONTH} (?:19|20)\\d\\d`, () => ({ span: "week", short: false })],
  [`(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d{1,2} ${MONTH} (?:19|20)\\d\\d`, () => ({ span: "day", short: false })],
  [`\\d{1,2}(?:st|nd|rd|th|\\.)? ${MONTH}\\.?,? (?:19|20)\\d\\d`, () => null],
  [`${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)?, (?:19|20)\\d\\d`, () => null],
  [`\\d{4}-\\d\\d-\\d\\d|\\d{1,2}([./])\\d{1,2}\\1(?:\\d{4}|\\d\\d)`, () => null],
  [`\\d{1,2} ${MONTH}`, () => ({ span: "day", short: true })],
  [`${MONTH} ${YEARS}`, (old) => ({ span: "month", short: !(LONG_MONTH.test(old) || /^May \d{4}$/.test(old)) })],
  [`Q[1-4] ?${FY}|[1-4]Q ?${YEARS}`, (old) => (/^\dQ/.test(old) ? null : { span: "quarter", short: / \d\d(?:$|\/)|FY\d/.test(old) })],
  [`H[12] ?${FY}`, (old) => ({ span: "half", short: / \d\d(?:$|\/)|FY\d/.test(old) })],
  [`FY ?(?:(?:19|20)\\d\\d|\\d\\d)/\\d\\d`, (old) => ({ span: "year", short: !old.includes(" ") })],
  [`FY ?${YEARS}|Q[1-4](?:[-‐–]${FY})?|H[12]|\\d{1,2}:\\d\\d(?::\\d\\d)?`, () => null],
];

const GAP = "[ \\u00a0\\u2009\\u202f]";
const CODE = "(?:EUR|USD|GBP|CHF|JPY|CNY|SEK|NOK|DKK|PLN|CZK|HUF|AUD|CAD)";
const CURRENCY = new RegExp(`(?:(?<!\\p{L})(?:(?:US|CA|AU|NZ|HK|Mio\\.? ?|[kKmMTAC])?\\p{Sc}|(?:Mio\\.? ?|[kKmMT])?${CODE})|\\p{Sc})${GAP}?$`, "u");
const UNIT = new RegExp(
  `${GAP}?(?:%|‰|°[CF]|(?:(?:thousand|million|billion|Mio\\.?|Mrd\\.?|Tsd\\.?|ppts|ppt|pp|bps|bn|Bn|BN|k|K|m|M|B|T)(?![\\p{L}\\p{N}&]|-\\p{L})|[x×](?![\\p{L}\\p{N}]|${GAP}\\d)|(?:(?:Mio\\.?|[kKmMT]) ?)?(?:\\p{Sc}|${CODE}(?!\\p{L}))))(?:${GAP}?(?:\\p{Sc}|${CODE}(?!\\p{L})))?`,
  "uy",
);
// Space-grouped thousands, then digits with any marks between them.
const DIGITS = new RegExp(`(?:\\d{1,3}(?:${GAP}\\d{3}(?!\\d))+(?:[.,]\\d+)?|\\d+(?:[.,'’]\\d+)*)`, "g");
const SIGN = /(?:^|[^\p{L}\p{N}.,)\]%])([-+−–])$/u;

/** The factor a unit stands for: "k" 1,000, "m" a million. A lone "m" set apart without a currency is metres or minutes. */
function scaleOf(before: string, after: string): number {
  const unit = after.replace(/\p{Sc}|EUR|USD|GBP|CHF|JPY|CNY|SEK|NOK|DKK|PLN|CZK|HUF|AUD|CAD/gu, "").trim();
  const lead = /^(Mio|[kKmMT])(?=\.? ?(?:\p{Sc}|[A-Z]{3}))/u.exec(before)?.[1];
  const word = unit || lead || "";
  if (/^(k|K|thousand|Tsd\.?)$/.test(word) || (!unit && word === "T")) return 1e3;
  if (/^(M|million|Mio\.?)$/.test(word) || (word === "m" && (before !== "" || after === "m" || /\p{Sc}|[A-Z]{3}/u.test(after)))) return 1e6;
  if (/^(bn|Bn|BN|B|billion|Mrd\.?)$/.test(word)) return 1e9;
  return word === "T" ? 1e12 : 1;
}

/** The decimal mark a written number shows beyond doubt, if it does. */
export function decimalMark(digits: string): "." | "," | undefined {
  const marks = digits.replace(/[^.,]/g, "");
  if (!marks) return undefined;
  const last = marks.at(-1) as "." | ",";
  if (marks.length > 1) {
    if (marks[0] === last) return last === "." ? "," : ".";
    return last;
  }
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(digits) ? undefined : last;
}

/** The number, decimals and Number Style of written digits; `usual` is the decimal mark the file shows elsewhere. */
function readDigits(digits: string, usual: "." | "," | undefined): { value: number; decimals: number; style: string } {
  const spaced = /[    ]/.test(digits);
  const quoted = /['’]/.test(digits);
  // In doubt ("1,234" or "1.234") it groups thousands, unless the file writes its decimals with that mark.
  const mark = decimalMark(digits) ?? (/[.,]/.test(digits) ? (usual === "," ? "," : ".") : usual);
  const at = mark && digits.split(mark).length === 2 ? digits.lastIndexOf(mark) : -1;
  const whole = (at < 0 ? digits : digits.slice(0, at)).replace(/\D/g, "");
  const fraction = at < 0 ? "" : digits.slice(at + 1).replace(/\D/g, "");
  const style = NUMBER_STYLES[spaced ? 2 : quoted ? 3 : mark === "," ? 1 : 0];
  return { value: Number(`${whole}.${fraction || 0}`), decimals: Math.min(fraction.length, 20), style };
}

/** The number whose digits stand at `at`, with the sign, currency and unit that belong to it; null when the digits are
 * part of a word or a name. */
function numberAt(text: string, at: number, digits: string, usual: "." | "," | undefined): Found | null {
  const head = text.slice(Math.max(0, at - 12), at);
  const currency = CURRENCY.exec(head)?.[0] ?? "";
  let lead = head.slice(0, head.length - currency.length);
  let sign = SIGN.exec(lead)?.[1] ?? "";
  if (!currency) {
    // A sign between the currency and the digits ("€-5"): that order cannot be written, so the currency stays in the file.
    const inner = /[-+−]$/.exec(head)?.[0];
    if (inner && CURRENCY.test(head.slice(0, -1))) [sign, lead] = [inner, head];
  }
  const before = lead.slice(0, lead.length - sign.length);
  if (/[\p{L}\p{N}_]$/u.test(before) && !CURRENCY.test(before)) return null;
  if (!sign && !currency && /[\p{L}\p{N}_][.,'’]$/u.test(before)) return null;

  let end = at + digits.length;
  UNIT.lastIndex = end;
  const after = UNIT.exec(text)?.[0] ?? "";
  end += after.length;
  if (/^[\p{L}_]/u.test(text.slice(end, end + 1))) return null;

  const read = readDigits(digits, usual);
  const start = at - currency.length - sign.length;
  const old = text.slice(start, end);
  if (digits.length > 24 || !Number.isFinite(read.value)) return { holds: "other", start, old };
  if (!sign && !currency && !after && /^(19|20)\d\d$/.test(digits)) return { holds: "period", start, old, period: { span: "year", short: false } };

  const scale = scaleOf(currency, after);
  const format: NumberFormat = { decimals: read.decimals, style: read.style };
  if (currency) format.before = currency;
  if (after) format.after = after;
  if (scale !== 1) format.scale = scale;
  if (/^\d{4,}([.,]\d{1,2})?$/.test(digits)) format.group = false;
  if (sign === "+") format.change = true;
  else if (sign) format.minus = sign;
  const value = (sign && sign !== "+" ? -read.value : read.value) * scale;
  return { holds: "number", start, old, value, format };
}

/** Every number and date word of a paragraph's text, in order and never overlapping. `usual` is the decimal mark the
 * file shows beyond doubt elsewhere. */
export function scanText(text: string, usual?: "." | ","): Found[] {
  const found: Found[] = [];
  // Taken characters are blanked, so a later pattern cannot find them again.
  let rest = text;
  if (!/\d/.test(text)) return found;
  for (const [pattern, kind] of DATES) {
    // Blanked once per pattern, not once per find: a long paragraph of dates must not cost its length every time.
    const blanked: string[] = [];
    let from = 0;
    for (const m of rest.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "gu"))) {
      const period = kind(m[0]);
      found.push(period ? { holds: "period", start: m.index, old: m[0], period } : { holds: "other", start: m.index, old: m[0] });
      blanked.push(rest.slice(from, m.index), "\u0001".repeat(m[0].length));
      from = m.index + m[0].length;
    }
    if (blanked.length) rest = blanked.join("") + rest.slice(from);
  }
  let taken = 0;
  for (const m of rest.matchAll(DIGITS)) {
    const one = numberAt(text, m.index, m[0], usual);
    if (!one || one.start < taken) continue;
    taken = one.start + one.old.length;
    found.push(one);
  }
  return found.sort((a, b) => a.start - b.start);
}
