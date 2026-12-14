// The figures of a Cohort Grid (GLOSSARY: Cohort Grid; spec 0117, chart 6): one Metric's Breakdown read as rows of START PERIODS
// ("2026-01": how many of those who started then are still counted in each later period), laid out as start period by periods since
// start. Pure: it reads the rows it is given and adds no value; a cell is a Breakdown row's value as it was given. The rows come ONLY
// from a Breakdown whose labels are periods; where they are not, the grid says which are not and draws nothing, it never guesses.
// VISIBILITY: it reads only what it is handed, which is the Breakdown of the widget's own Metric as the core gave this viewer
// (getCanvasData), so a Metric the viewer may not see has no Breakdown here at all.
import { isValid, parseISO } from "date-fns";
import { isPeriodStart, periodStart, periodsBetween, shiftPeriod, type Span } from "./periods";
import type { YearStart } from "./periods";
import type { BreakdownRow } from "./types";

/** At most this many start periods are drawn (the latest), so a phone shows a grid it can scroll; the rest are counted. */
export const COHORT_STARTS = 12;
/** At most this many columns (periods since start, from 0) are drawn; the rest are counted. */
export const COHORT_COLUMNS = 12;
/** How many wrong labels are named before "and N more". */
const NAMED = 4;

/** What a Cohort Grid needs, as the widget's setup lists it and its own note repeats it. */
export const COHORT_RESTRICTIONS: readonly string[] = [
  "Needs a Breakdown whose rows are start periods, like 2026-01.",
  "At least 2 start periods and 2 periods since start.",
  "A period with no row for a start stays blank, never 0.",
];

/** One cell: a Breakdown row's value, or blank. `running` is a value of a period that has not ended; `share` its part of the row's first cell. */
export type CohortCell = { value: number | null; share: number | null; running: boolean; step: number | null; 
  /** A blank because the period has not come yet (not a gap): drawn as nothing, not counted as blank. */
  notYet: boolean };

/** One row: a start period and its cells by periods since start (index 0 is the start period itself). */
export type CohortRow = { start: string; cells: CohortCell[] };

/** What the grid draws, or why it draws nothing. */
export type CohortFigures =
  | { ok: true; span: Span; rows: CohortRow[]; columns: number; earlierStarts: number; laterPeriods: number; blank: number; running: boolean; shares: boolean }
  | { ok: false; why: string[] };

/** What the figures are given: the Metric's Breakdown per period and what is needed to read a period label. */
export type CohortInput = {
  name: string;
  span: Span;
  yearStart: YearStart;
  unit: string | null;
  /** The Breakdown rows per period the Metric was observed in. */
  byPeriod: Record<string, BreakdownRow[]>;
  /** Today (yyyy-mm-dd), to tell a period that is still running. */
  today: string | undefined;
  /** Writes a period start as a viewer reads it. */
  label: (start: string) => string;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** The period start a label names for a Metric of this Span ("2026-01" for a month, "2026-Q1", "2026", a first day), or null when the label is not a period of that kind. */
export function startFromLabel(label: string, span: Span, yearStart: YearStart): string | null {
  const t = label.trim();
  let day: string | null = null;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) day = t;
  else if ((m = t.match(/^(\d{4})-(\d{2})$/))) day = `${m[1]}-${m[2]}-01`;
  else if ((m = t.match(/^(\d{4})-?Q([1-4])$/i))) day = `${m[1]}-${pad((Number(m[2]) - 1) * 3 + 1)}-01`;
  else if ((m = t.match(/^(\d{4})$/))) day = `${m[1]}-${pad(yearStart)}-01`;
  // A day that does not exist ("2026-13") is not a period; isValid also refuses 2026-02-30.
  if (day === null || !isValid(parseISO(day)) || format10(day) !== day) return null;
  return isPeriodStart(day, span, yearStart) ? day : null;
}

const format10 = (d: string) => { const x = parseISO(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };

const named = (labels: string[]): string => `${labels.slice(0, NAMED).map((l) => `"${l}"`).join(", ")}${labels.length > NAMED ? ` and ${labels.length - NAMED} more` : ""}`;

/** Whether a share of the first cell means something for this unit: not for a rate that is already a part ("%"). */
const sharesAllowed = (unit: string | null) => !(unit ?? "").includes("%");

/** The grid of the Breakdown: start periods by periods since start, or the plain lines saying why there is none. */
export function cohortFigures(input: CohortInput): CohortFigures {
  const { span, yearStart } = input;
  const observed = Object.keys(input.byPeriod).filter((p) => input.byPeriod[p].length > 0).sort();
  if (observed.length === 0) return { ok: false, why: [`${input.name} has no Breakdown to read.`] };
  // Every label must be a period of the Metric's own kind; one that is not stops the grid and is named, with the period it is in.
  const wrong: string[] = [];
  const cells = new Map<string, Map<number, number>>();
  const later: string[] = [];
  const doubled: string[] = [];
  let negative: string | null = null;
  for (const p of observed) {
    const seenIn = new Set<string>();
    for (const row of input.byPeriod[p]) {
      const start = startFromLabel(row.label, span, yearStart);
      if (start === null) { if (!wrong.includes(row.label)) wrong.push(row.label); continue; }
      if (start > p) { if (!later.includes(row.label)) later.push(row.label); continue; }
      if (seenIn.has(start)) { if (!doubled.includes(row.label)) doubled.push(row.label); continue; }
      seenIn.add(start);
      if (!Number.isFinite(row.value)) continue;
      if (row.value < 0) negative ??= row.label;
      const k = periodsBetween(start, p, span);
      (cells.get(start) ?? cells.set(start, new Map()).get(start)!).set(k, row.value);
    }
  }
  if (wrong.length > 0) return { ok: false, why: [`The Breakdown's rows are not start periods: ${named(wrong)}.`] };
  if (later.length > 0) return { ok: false, why: [`${named(later)} starts after the period it is counted in.`] };
  if (doubled.length > 0) return { ok: false, why: [`${named(doubled)} appears twice in one period, so its cell could not be told.`] };
  if (negative !== null) return { ok: false, why: [`${negative} has a value below 0; a Cohort Grid counts who is left.`] };
  const allStarts = [...cells.keys()].sort();
  const starts = allStarts.slice(-COHORT_STARTS);
  const earlierStarts = allStarts.length - starts.length;
  const reach = Math.max(0, ...starts.flatMap((s) => [...cells.get(s)!.keys()]).map((k) => k + 1));
  if (starts.length < 2 || reach < 2) return { ok: false, why: [`Needs at least 2 start periods and 2 periods since start; ${input.name} has ${starts.length} start period${starts.length === 1 ? "" : "s"} and ${reach} period${reach === 1 ? "" : "s"}.`] };
  const columns = Math.min(COHORT_COLUMNS, reach);
  const laterPeriods = reach - columns;
  const current = input.today ? periodStart(input.today, span, yearStart) : null; // no day given: nothing is marked as still running
  const newest = observed[observed.length - 1];
  const shares = sharesAllowed(input.unit);
  const top = Math.max(...starts.flatMap((s) => [...cells.get(s)!.entries()].filter(([k]) => k < columns).map(([, v]) => v)));
  let blank = 0;
  const rows: CohortRow[] = starts.map((start) => {
    const own = cells.get(start)!;
    const first = own.get(0);
    // A start whose period has not been reached yet has no cell; a cell is blank only when the period HAS been observed or lies before the newest one.
    const reached = periodsBetween(start, newest, span);
    return {
      start,
      cells: Array.from({ length: columns }, (_, k): CohortCell => {
        const value = own.get(k) ?? null;
        if (value === null) {
          if (k <= reached) blank += 1;
          return { value: null, share: null, running: false, step: null, notYet: k > reached };
        }
        const share = shares && first !== undefined && first > 0 ? value / first : null;
        const ratio = share ?? (top > 0 ? value / top : 0);
        return { value, share, running: shiftPeriod(start, span, k) === current && newest === current, notYet: false, step: Math.min(4, Math.floor(Math.max(0, Math.min(1, ratio)) * 5)) };
      }),
    };
  });
  return { ok: true, span, rows, columns, earlierStarts, laterPeriods, blank, running: newest === current, shares: shares && rows.some((r) => r.cells.some((c) => c.share !== null)) };
}
