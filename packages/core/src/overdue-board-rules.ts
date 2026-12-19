// Overdue board (GLOSSARY: Overdue board, Due Date, Workflow; spec 0126), the pure part: how a Due Date falls into "overdue", "due today" or "due soon" by the Workspace's own day,
// how rows are put in order and cut, and the plain count a Snapshot or deck keeps instead of names. No database and no Actor, so the server read (overdue-board.ts, which decides who
// may see what) and a frozen page work it out the same way. The day always comes from the caller (the Workspace's day, or a Snapshot's own), never from this file's clock.
import { periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import type { Metric, Point } from "./types";

/** The template id of the widget. */
export const OVERDUE_BOARD_KIND = "overdue-board";
/** How many days ahead of today a Due Date still counts as "due soon". */
export const SOON_DAYS = 7;
/** Most rows one board draws; the rest are told as a number. */
export const BOARD_MAX = 30;
/** Most Metrics a person may pick for the widget by id. */
export const BOARD_PICK_MAX = 60;

/** Where a Due Date falls against today. */
export type BoardGroup = "overdue" | "today" | "soon";

/** One value that is late or due soon: what a row draws and nothing more. Every word is untrusted: drawn as text only. */
export type BoardRow = {
  /** Metric id and period, as one key. */
  key: string;
  metricId: number;
  slug: string;
  name: string;
  /** The first day of the period asked for, and its name. */
  start: string;
  period: string;
  /** The Due Date. */
  due: string;
  group: BoardGroup;
  /** Whole days after the Due Date (overdue), or before it (due soon); 0 for today. */
  days: number;
  /** The Metric's owner, only when the viewer may see that person. */
  owner: string | null;
  /** Those who still owe the value, only the ones the viewer may see by name. */
  owedBy: string[];
  /** Whether this viewer may ask again: the Metric's owner, an Admin or an Owner. */
  canAsk: boolean;
};

/** What the server answers for one person: the rows in three groups, how many more they may see, never anything of what they may not. */
export type BoardFacts = { overdue: BoardRow[]; dueToday: BoardRow[]; soon: BoardRow[]; more: number };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Whether `s` is a real calendar day written year-month-day. */
export const isDay = (s: unknown): s is string => typeof s === "string" && DAY.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Whole days from `a` to `b` (both real days; later `b` gives a positive number). */
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The group of a Due Date on a day, or null when it lies more than SOON_DAYS ahead (or either is not a real day). */
export function groupOf(due: string, today: string): BoardGroup | null {
  if (!isDay(due) || !isDay(today)) return null;
  const ahead = daysBetween(today, due);
  if (ahead < 0) return "overdue";
  if (ahead === 0) return "today";
  return ahead <= SOON_DAYS ? "soon" : null;
}

/** Puts rows in order (most late first, then today, then soonest) and cuts them to `max`; what is cut is only counted. */
export function arrange(rows: readonly BoardRow[], max = BOARD_MAX): BoardFacts {
  const sorted = [...rows].sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.metricId - b.metricId);
  const kept = sorted.slice(0, max);
  return { overdue: kept.filter((r) => r.group === "overdue"), dueToday: kept.filter((r) => r.group === "today"), soon: kept.filter((r) => r.group === "soon"), more: Math.max(0, sorted.length - kept.length) };
}

/** The words for a row's lateness: "3 days late", "due today", "due in 2 days". */
export function lateWords(r: Pick<BoardRow, "group" | "days">): string {
  if (r.group === "today") return "due today";
  const n = `${r.days} ${r.days === 1 ? "day" : "days"}`;
  return r.group === "overdue" ? `${n} late` : `due in ${n}`;
}

/** The plain count a Snapshot or deck keeps: of the Metrics it holds, how many had no value for their latest finished period on the page's own day. No names and no Due Dates (a frozen page
 * carries no schedule); a value waiting for Approval counts as in. `today` missing or not a real day gives null, so a page without its day says nothing instead of guessing from a browser. */
export function frozenCount(metrics: readonly Pick<Metric, "id" | "slug" | "period" | "kind" | "archived_at" | "formula" | "inputs_withheld">[], series: Record<string, Point[]>, pending: Record<number, string[]> | undefined, today: string | undefined, yearStart: YearStart): { late: number; of: number } | null {
  if (!today || !isDay(today)) return null;
  let late = 0;
  let of = 0;
  for (const m of metrics) {
    if (m.kind === "rating" || m.archived_at || m.formula || m.inputs_withheld) continue;
    const finished = shiftPeriod(periodStart(today, m.period as Span, yearStart), m.period as Span, -1);
    of += 1;
    const has = (series[m.slug] ?? []).some((p) => p.period === finished) || (pending?.[m.id] ?? []).includes(finished);
    if (!has) late += 1;
  }
  return { late, of };
}
