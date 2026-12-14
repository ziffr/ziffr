// The Schedule's look-ahead (GLOSSARY: Schedule, Action, Due Date): the lines the core gave, cut into Late, This week,
// Next week, Later in <month> and next month, and the count for the headline. Pure: it only sorts lines the person may
// already see (the core's `scheduleTimeline` decided that); it reads nothing and adds nothing.
import { addDays, format, lastDayOfMonth, parseISO } from "date-fns";
import type { TimelineRow } from "@ziffr/core/schedule-timeline";

/** One group of the look-ahead, with the lines in it, earliest first. */
export type LookGroup<T> = { id: string; label: string; late: boolean; rows: T[] };

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
/** The last day of the week (Sunday) a day falls in. Pure. */
export function weekEnd(day: string): string {
  const d = parseISO(day);
  return ymd(addDays(d, (7 - d.getDay()) % 7));
}
/** The last day the look-ahead reaches: the end of next month. Pure. */
export function lookAheadEnd(today: string): string {
  return ymd(lastDayOfMonth(addDays(lastDayOfMonth(parseISO(today)), 1)));
}

/** Cuts lines into the look-ahead groups; empty groups are left out and lines past the end of next month are dropped. Pure. */
export function lookAhead<T extends { day: string | null }>(today: string, late: T[], coming: T[]): LookGroup<T>[] {
  const thisWeek = weekEnd(today);
  const nextWeek = ymd(addDays(parseISO(thisWeek), 7));
  const end = lookAheadEnd(today);
  const month = today.slice(0, 7);
  const groups: LookGroup<T>[] = [
    { id: "late", label: "Late", late: true, rows: late },
    { id: "this-week", label: "This week", late: false, rows: [] },
    { id: "next-week", label: "Next week", late: false, rows: [] },
    { id: "this-month", label: `Later in ${format(parseISO(today), "MMMM")}`, late: false, rows: [] },
  ];
  const months = new Map<string, LookGroup<T>>();
  for (const r of coming) {
    if (r.day === null || r.day < today || r.day > end) continue;
    if (r.day <= thisWeek) groups[1].rows.push(r);
    else if (r.day <= nextWeek) groups[2].rows.push(r);
    else if (r.day.slice(0, 7) === month) groups[3].rows.push(r);
    else {
      const key = r.day.slice(0, 7);
      if (!months.has(key)) months.set(key, { id: `m-${key}`, label: format(parseISO(r.day), "MMMM"), late: false, rows: [] });
      months.get(key)!.rows.push(r);
    }
  }
  return [...groups, ...months.values()].filter((g) => g.rows.length > 0);
}

/** How many lines need the person now: what is late for them and what is due today, not the answered Questions waiting to be closed. Pure. */
export function needNow(today: string, rows: Pick<TimelineRow, "group" | "day" | "late">[]): number {
  return rows.filter((r) => r.group === "needs" && (r.late || (r.day !== null && r.day <= today))).length;
}
