// Periods (spec 0017; GLOSSARY: Period, Fiscal Year): the one place that knows where a day, week, month, quarter,
// half-year or year starts and ends, how to step between them and what each is called. Pure. Weeks are ISO weeks;
// quarters, half-years and years start from the workspace's year start, January unless it sets another month.
import { addDays, addMonths, differenceInCalendarDays, differenceInCalendarISOWeeks, differenceInCalendarMonths, format, isValid, parseISO, startOfISOWeek } from "date-fns";
import { writePeriod } from "@ziffr/figures";
import type { Period, YearStart } from "./types";
import { isoDay } from "./iso-day";

export type { YearStart };

/** A length of time Ziffr counts in: a Metric's Period, or a longer span that Comparisons and Snapshots use. */
export type Span = Period | "quarter" | "half" | "year";

/** The calendar year's start, which a workspace has unless it sets another. */
export const JANUARY: YearStart = 1;

/** Whether a value is a month a year can start in. */
export function isYearStart(v: unknown): v is YearStart {
  // Number.isInteger is false for anything that is not a number, so it is the type check too.
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 12;
}

/** A stored or sent year start as one, January when it is not a month (an old row, a missing field). */
export function toYearStart(v: unknown): YearStart {
  const n = typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : v;
  return isYearStart(n) ? n : JANUARY;
}

/** A month's name, such as "April", for the month a year starts in. */
export function monthName(m: YearStart): string {
  return format(new Date(2026, m - 1, 1), "MMMM");
}

/** How each Period is named. */
export const PERIOD_LABEL: Record<Period, string> = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };

/** Every Period a Metric can be counted in, shortest first: the one list that any choice of a Period is built from. */
export const PERIODS = Object.keys(PERIOD_LABEL) as Period[];

/** How the period that is running now is called in a question: "What's the number for Revenue this quarter?" */
export const CURRENT_PERIOD: Record<Period, string> = { day: "today", week: "this week", month: "this month", quarter: "this quarter", year: "this year" };

/** Whether a span is longer than another. */
export function isLonger(a: Span, b: Span): boolean {
  const order: Span[] = ["day", "week", "month", "quarter", "half", "year"];
  return order.indexOf(a) > order.indexOf(b);
}

// Months per span from a quarter up; a day, week or month is not counted in months.
const MONTHS: Partial<Record<Span, number>> = { month: 1, quarter: 3, half: 6, year: 12 };

// A yyyy-mm-dd is read as a local calendar day, as date-fns does everywhere else in Ziffr.
const toDate = (d: Date | string) => (typeof d === "string" ? parseISO(d) : d);

/** The first day (yyyy-mm-dd) of the span a day falls in. */
export function periodStart(date: Date | string, span: Span, yearStart: YearStart): string {
  const d = toDate(date);
  if (span === "day") return isoDay(d);
  if (span === "week") return isoDay(startOfISOWeek(d));
  const len = MONTHS[span]!;
  // Months since the year started, so a quarter or half begins on a multiple of its length from the year start.
  const intoYear = (d.getMonth() - (yearStart - 1) + 12) % 12;
  return isoDay(new Date(d.getFullYear(), d.getMonth() - (intoYear % len), 1));
}

/** Whether a day (yyyy-mm-dd) is the first day of a span; false for anything that is not a day. */
export function isPeriodStart(start: unknown, span: Span, yearStart: YearStart): start is string {
  // No pattern check is needed: a span's first day is written yyyy-mm-dd, so anything else (a time, no dashes) is not
  // equal to it; an invalid day is caught before periodStart could fail on it.
  if (typeof start !== "string" || !isValid(parseISO(start))) return false;
  return periodStart(start, span, yearStart) === start;
}

/** The first day of the span `n` spans after the one starting on `start` (negative: before). Needs no year start:
 * `start` already says where its span begins. */
export function shiftPeriod(start: string, span: Span, n: number): string {
  const d = parseISO(start);
  if (span === "day") return isoDay(addDays(d, n));
  if (span === "week") return isoDay(addDays(d, 7 * n));
  return isoDay(addMonths(d, MONTHS[span]! * n));
}

/** The last day of the span starting on `start`. */
export function periodEnd(start: string, span: Span): string {
  return isoDay(addDays(parseISO(shiftPeriod(start, span, 1)), -1));
}

const PLAIN = /^(\d{4})-(\d{2})-(\d{2})$/;
// A date written as year, month and day: how many months and days it is from the start of year 0 and of 1970. Null for any other text and for a day that does not exist.
function plainDay(text: string): { month: number; day: number } | null {
  const m = PLAIN.exec(text);
  if (!m) return null;
  const [year, month, date] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = Date.UTC(year, month - 1, date);
  // Years before 100 are read as 19xx by Date.UTC, and 30 February as 2 March: both are left to the parser.
  if (year < 100 || month < 1 || month > 12 || date < 1 || new Date(at).getUTCDate() !== date) return null;
  return { month: year * 12 + month, day: at / 86_400_000 };
}

/** How many spans lie between two span starts: 0 for the same one, negative when `to` is earlier. */
export function periodsBetween(from: string, to: string, span: Span): number {
  // Period starts are plain dates, and this runs for every value of every series a Method looks at: read from the text, without a date object.
  const [x, y] = [plainDay(from), plainDay(to)];
  if (x && y) {
    if (span === "day") return y.day - x.day;
    // Day 0 (1 January 1970) was a Thursday: three days on, the weeks from Monday count from a multiple of 7.
    if (span === "week") return Math.floor((y.day + 3) / 7) - Math.floor((x.day + 3) / 7);
    return Math.trunc((y.month - x.month) / MONTHS[span]!);
  }
  const a = parseISO(from);
  const b = parseISO(to);
  if (span === "day") return differenceInCalendarDays(b, a);
  if (span === "week") return differenceInCalendarISOWeeks(b, a);
  return Math.trunc(differenceInCalendarMonths(b, a) / MONTHS[span]!);
}

/** The starts of the spans that lie wholly between two days (inclusive), oldest first: a quarter's three months, the
 * weeks that begin and end in it, its days. A span that starts before `from` or ends after `to` is not one. */
export function periodStartsIn(span: Span, from: string, to: string, yearStart: YearStart): string[] {
  const out: string[] = [];
  for (let start = periodStart(from, span, yearStart); start <= to; start = shiftPeriod(start, span, 1)) {
    if (start >= from && periodEnd(start, span) <= to) out.push(start);
  }
  return out;
}

/** A span's name, long ("October 2026", "Q3 2026", "FY 2026/27") or short ("Oct 26", "Q3 26", "FY26/27"), from its
 * first day. Months, weeks and days keep their calendar names; quarters, halves and years follow the year start. The
 * words come from @ziffr/figures, which the MCP views and the emails write with too. */
export function periodLabel(start: string, span: Span, yearStart: YearStart, short = false): string {
  return writePeriod(start, span, yearStart, short);
}

/** The longer span (its first day) that a shorter period starting on `start` counts in (spec 0108): the one holding most of
 * the period's days, and where they split evenly the one of its first day. Only a week can straddle two spans, and a week
 * cannot split evenly, so the tie rule is for completeness. */
export function owningStart(start: string, own: Span, span: Span, yearStart: YearStart): string {
  const first = periodStart(start, span, yearStart);
  const end = periodEnd(start, own);
  const last = periodStart(end, span, yearStart);
  // Within one span `last` is `first`, and no day of the period lies in an earlier one: that span.
  const inFirst = differenceInCalendarDays(parseISO(last), parseISO(start));
  const all = differenceInCalendarDays(parseISO(end), parseISO(start)) + 1;
  // Stryker disable next-line EqualityOperator: a week (the only period that straddles two spans) has 7 days and cannot split evenly; the tie rule is the spec's.
  return inFirst * 2 >= all ? first : last;
}

/** The day a period counts by when it is placed in a longer span (spec 0108 rule 7): a week by its fourth day, so it belongs
 * to the span holding most of its days (the same as `owningStart`), any other period by its first. */
export function countDay(start: string, own: Span): string {
  return own === "week" ? shiftPeriod(start, "day", 3) : start;
}

/** The starts of the periods of length `own` that count in the longer span starting on `start`, oldest first. */
export function ownedStarts(start: string, own: Span, span: Span, yearStart: YearStart): string[] {
  const out: string[] = [];
  const spanEnd = periodEnd(start, span);
  for (let s = periodStart(start, own, yearStart); s <= spanEnd; s = shiftPeriod(s, own, 1)) {
    if (owningStart(s, own, span, yearStart) === start) out.push(s);
  }
  return out;
}

/** Whether a day lies outside what a Target Series or a Projection takes: before 1900 or after 2199. Entry
 * (api-metrics.ts `setSeriesWithKey`) and the check of a Set-up File (setup-check.ts) share it. */
export const outsideSeriesDays = (day: string) => day < "1900-01-01" || day > "2199-12-31";

/** Whether a day lies before the current period, for which no Projection is taken: it is a value for a period not over
 * yet. Shared as {@link outsideSeriesDays}. */
export const projectionOver = (day: string, today: string, span: Span, yearStart: YearStart) => day < periodStart(today, span, yearStart);
