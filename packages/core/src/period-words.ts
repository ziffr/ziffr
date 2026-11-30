// Period words (spec 0077, ticket #1558; GLOSSARY: Period): what a program may send for the period of a value besides
// its first day. Ziffr works the day out from the Workspace's day and year start, so an assistant passes on what the
// person said ("last week") and never works out a date. Pure.
import { periodStart, shiftPeriod, type YearStart } from "./periods";
import type { Period } from "./types";

// Each word: the unit it names (none for `current` and `last`, which count in the Metric's own Period) and how many
// periods before the running one it means.
const WORDS = {
  current: { unit: null, back: 0 },
  last: { unit: null, back: 1 },
  today: { unit: "day", back: 0 },
  yesterday: { unit: "day", back: 1 },
  this_week: { unit: "week", back: 0 },
  last_week: { unit: "week", back: 1 },
  this_month: { unit: "month", back: 0 },
  last_month: { unit: "month", back: 1 },
  this_quarter: { unit: "quarter", back: 0 },
  last_quarter: { unit: "quarter", back: 1 },
  this_year: { unit: "year", back: 0 },
  last_year: { unit: "year", back: 1 },
} as const satisfies Record<string, { unit: Period | null; back: number }>;

/** A word that names a period relative to today. */
export type PeriodWord = keyof typeof WORDS;

/** Every period word, `current` and `last` first. */
export const PERIOD_WORDS = Object.keys(WORDS) as [PeriodWord, ...PeriodWord[]];

/** Whether a value is a period word. */
export function isPeriodWord(v: unknown): v is PeriodWord {
  // hasOwn, so that a name every object has ("constructor") is no word.
  return typeof v === "string" && Object.hasOwn(WORDS, v);
}

/** The first day of the period a word means for a Metric with this Period, on this day (yyyy-mm-dd, the Workspace's).
 * Not `ok` when the word names another unit than the Metric's Period ("last_week" for a monthly one): nothing is
 * guessed then, and `unit` is the one the word named. */
export function resolvePeriodWord(word: PeriodWord, span: Period, today: string, yearStart: YearStart): { ok: true; period: string } | { ok: false; unit: Period } {
  const { unit, back } = WORDS[word];
  if (unit && unit !== span) return { ok: false, unit };
  return { ok: true, period: shiftPeriod(periodStart(today, span, yearStart), span, -back) };
}
