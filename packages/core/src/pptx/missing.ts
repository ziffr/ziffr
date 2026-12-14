// A missing number reads just "n/a" (spec 0118, ticket 1): the sign, arrow, currency and unit that belonged to the old
// number go with it, also when they sit in runs of their own. Words, brackets and footnote stars stay.

import type { NumberFormat } from "./places";

const GAP = "[ \\u00a0\\u2009\\u202f]";
const CODES = "(?:EUR|USD|GBP|CHF|JPY|CNY|SEK|NOK|DKK|PLN|CZK|HUF|AUD|CAD)(?!\\p{L})";
const ARROW = "[\\u2190-\\u21ff\\u27f0-\\u27ff\\u2900-\\u297f\\u2b00-\\u2bff▲▼△▽▴▾▵▿][\\ufe0e\\ufe0f]?";
const SIGN = "\\+\\/[-−]|[-+−–—±~≈<>≤≥]";
/** Where an abbreviated unit ends: not inside a word such as "months", "M&A" or "T-shirts". */
const ENDS = `(?:(?=${CODES})|(?![\\p{L}\\p{N}&]|-\\p{L}))`;
const UNIT = `%|‰|°[CF]|(?:thousand|million|billion|Mio\\.?|Mrd\\.?|Tsd\\.?|ppts|ppt|pp|bps|bn|Bn|BN|k|K|m|M|B|T)${ENDS}`;
const CURRENCY_BEFORE = `(?:(?<!\\p{L})(?:US|CA|AU|NZ|HK|Mio\\.? ?|[kKmMTAC]))?\\p{Sc}|(?<!\\p{L})(?:(?:Mio\\.? ?|[kKmMT])?${CODES})`;

// The number on the far side of an arrow or currency, as in "3% → 4%" or "€5 → €7".
const NEXT_SPACED = /^\s*[-+−]?\p{Sc}?\s*\p{N}/u;
const NEXT_ATTACHED = /^[-+−]?\p{Sc}?\p{N}/u;
const LAST_SPACED = /\p{N}[\p{L}%‰°\p{Sc}.*)]{0,5}\s*$/u;
const LAST_ATTACHED = /\p{N}[%‰\p{Sc}kKmMB]?$/u;

/** How far back a mark is looked for: no currency or sign is this long, so a long paragraph stays cheap. */
const WINDOW = 64;

/** A unit the place's number shape names, as a pattern; letters must not run into a word. */
function own(unit: string | undefined): string[] {
  const text = (unit ?? "").trim().slice(0, 20);
  if (!text) return [];
  const escaped = text.replace(/[\\^$*+?.()|[\]{}\/]/g, "\\$&");
  return [`${/^\p{L}/u.test(text) ? "(?<!\\p{L})" : ""}${escaped}${/\p{L}$/u.test(text) ? "(?!\\p{L})" : ""}`];
}

/** How far the number at `from`..`to` of a paragraph reaches with everything that belongs to it, never outside
 * `low`..`high`. */
export function wholeNumber(text: string, from: number, to: number, low: number, high: number, format: NumberFormat): [number, number] {
  // An arrow, a currency or "x" with a number on its far side, spaced alike, stands between two numbers and stays.
  const after = new RegExp(`(${GAP}?)(?:(${ARROW}|\\p{Sc}|${CODES}|[x×]${ENDS})|${[...own(format.after), UNIT].join("|")})`, "uy");
  for (;;) {
    after.lastIndex = to;
    const found = after.exec(text);
    if (!found || after.lastIndex > high) break;
    if (found[2] && (found[1] ? NEXT_SPACED : NEXT_ATTACHED).test(text.slice(after.lastIndex))) break;
    to = after.lastIndex;
  }
  const marks = new RegExp(`(?:${[...own(format.before), CURRENCY_BEFORE, ARROW].join("|")})(${GAP}?)$`, "u");
  // A sign touches its number; only "+", "±" and "≈" may stand off, and only at the start or behind a bracket.
  const sign = new RegExp(`(?:(?<![\\p{L}\\p{N}])(?:${SIGN})|(?<=(?:^|[(\\[])${GAP}*)[+±~≈]${GAP})$`, "u");
  for (;;) {
    const base = Math.max(0, from - WINDOW);
    const head = text.slice(base, from);
    const mark = marks.exec(head);
    const between = mark !== null && (mark[1] ? LAST_SPACED : LAST_ATTACHED).test(head.slice(0, mark.index));
    const found = mark && !between ? mark : sign.exec(head);
    if (!found || base + found.index < low) break;
    from = base + found.index;
  }
  return [from, to];
}
