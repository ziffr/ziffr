// Check-in status words (GLOSSARY: Check-in status, Check-in, Due Date; spec 0124 section 6). Pure, no database and no Actor, so the server that reads a person's
// facts and the browser that draws a Snapshot's counts say the same things. The state is always said in words ("Due today", "3 days late"), never by colour alone.
import type { Metric, Point } from "./types";

/** Where one Goal stands: checked in for the period asked, still to come, past its Due Date, or without a schedule. */
export type CheckInState = "done" | "due" | "late" | "none";

/** One Goal in the list: only what a row draws (the slug opens its Metric page). Names are untrusted: drawn as text only. */
export type CheckInRow = { id: number; slug: string; name: string; state: CheckInState; words: string; /** Who is expected, only those this viewer may see by name. */ who: string[]; /** Expected people beyond the first few that this viewer may see. */ whoMore: number };

/** What the widget draws for one person. */
export type CheckInFacts = {
  /** Goals checked in for the period asked, of `total` that have a schedule (a Goal with none is in neither). */
  done: number;
  total: number;
  rows: CheckInRow[];
  /** Goals this viewer sees beyond the cap, which are not drawn. */
  more: number;
};

const DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The progress line: "5 of 7 checked in this period". */
export const progressLine = (done: number, total: number): string => (total ? `${done} of ${total} checked in this period` : "No Goal has a schedule yet");

/** The status in words. `doneDay` is the calendar day (in the Workspace) the answer arrived, `lateDays` the working days past the Due Date. */
export function checkInWords(s: { state: CheckInState; today: string; due?: string | null; doneDay?: string | null; lateDays?: number }): string {
  if (s.state === "none") return "no schedule";
  if (s.state === "done") {
    const ago = s.doneDay ? Math.round((utc(s.today) - utc(s.doneDay)) / DAY) : -1;
    if (!s.doneDay || Number.isNaN(ago)) return "Done";
    if (ago === 0) return "Done today";
    if (ago > 0 && ago < 7) return `Done ${WEEKDAYS[new Date(utc(s.doneDay)).getUTCDay()]}`;
    const d = new Date(utc(s.doneDay));
    return `Done ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }
  if (s.state === "late") {
    const n = Math.max(1, s.lateDays ?? 1);
    return `${n} ${n === 1 ? "day" : "days"} late`;
  }
  const left = s.due ? Math.round((utc(s.due) - utc(s.today)) / DAY) : 0;
  return left <= 0 ? "Due today" : left === 1 ? "Due tomorrow" : `Due in ${left} days`;
}

/** The counts alone, from the series a Snapshot (or any copy) carries: of these Ratings, how many have a check-in in the latest period any of them has.
 * No names, no due or late (a copy holds no schedule), so a Snapshot tells nothing about who is late. */
export function checkInCounts(ratings: Pick<Metric, "slug">[], series: Record<string, Point[]>): { done: number; total: number } {
  const latest = ratings.reduce((p, m) => [p, series[m.slug]?.at(-1)?.period ?? ""].sort().at(-1)!, "");
  return { total: ratings.length, done: latest ? ratings.filter((m) => series[m.slug]?.at(-1)?.period === latest).length : 0 };
}
