// Release Reminder rules (spec 0081; GLOSSARY: Release Reminder, Release List): pure. Which period a reminder is for, on which
// day it is due, and the words of the message. A Release List is never refreshed by itself: the reminder only asks the Owner to
// look and publish, so the words hold no number and name only Metrics the Owner sees (the caller leaves the others out).
import { addWorkingDays } from "@ziffr/core/workflow-rules";
import { JANUARY, periodEnd, periodStart, shiftPeriod } from "@ziffr/core/periods";

/** How often an Owner may be reminded: after every week (the seven days from the Workspace's first day of the week), calendar month, quarter, half year or year ("half" is the half year, as in a period Span). */
export const REMIND_EVERY = ["week", "month", "quarter", "half", "year"] as const;
export type RemindEvery = (typeof REMIND_EVERY)[number];

/** The working days after a period ends on which the reminder is due when the Owner chose none (the count a Workflow's Due Date uses). */
export const REMIND_WORKING_DAY = 3;

/** The most working days after a period ends that an Owner may choose: 4 for a week (so the reminder falls inside the next week), 20 otherwise. */
export const remindDaysMax = (every: RemindEvery | null): number => (every === "week" ? 4 : 20);

/** Whether this is a lag the server accepts for that period: a whole number from 0 to `remindDaysMax`, never anything else a browser sends. */
export function isRemindDays(v: unknown, every: RemindEvery | null = null): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= remindDaysMax(every);
}

/** The day a reminder for a period is due: `days` working days after it ends, and 0 is the first day after it ends. */
export function reminderDueOn(periodEnding: string, days: number): string {
  return days === 0 ? new Date(Date.parse(`${periodEnding}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : addWorkingDays(periodEnding, days);
}

/** How many Metric names the message lists; the rest are counted. */
export const REMIND_NAMES_MAX = 15;

/** Whether this is a cadence the server accepts: only the two words, never anything else a browser sends. */
export function isRemindEvery(v: unknown): v is RemindEvery {
  return typeof v === "string" && (REMIND_EVERY as readonly string[]).includes(v);
}

/** The first day of the week a day falls in, for a Workspace whose week starts on `weekStart` (0 Sunday, 1 Monday). */
export function weekBegin(day: string, weekStart: 0 | 1): string {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() - weekStart + 7) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/** The period (its first day) a reminder is due for on `today` (the Workspace's local day): the latest ended period whose due day (`days` working days after
 * it ends) has come and that is not older than the day the reminder was switched on (`from`, a date; a period due before that is
 * never reminded). Null when none. */
export function reminderPeriod(every: RemindEvery, today: string, from: string | null, days = REMIND_WORKING_DAY, weekStart: 0 | 1 = 1): { period: string; dueOn: string } | null {
  // A week is identified by the date it starts on, never by a week number, so it is the same period across a year boundary.
  let period = shiftPeriod(every === "week" ? weekBegin(today, weekStart) : periodStart(today, every, JANUARY), every, -1);
  let dueOn = reminderDueOn(periodEnd(period, every), days);
  // The latest period may not be due yet (its day has not come, up to 20 working days after it ended): then the one before is the latest due.
  for (let back = 0; today < dueOn && back < 3; back++) {
    period = shiftPeriod(period, every, -1);
    dueOn = reminderDueOn(periodEnd(period, every), days);
  }
  if (today < dueOn || (from !== null && dueOn < from)) return null;
  return { period, dueOn };
}

/** The subject and text of the reminder. `names` are Metrics the Owner sees; no value is ever written here. */
export function reminderWords(listName: string, names: string[], count: number): { subject: string; text: string } {
  const shown = names.slice(0, REMIND_NAMES_MAX);
  const more = count - shown.length;
  const lines = shown.map((n) => `- ${n}`);
  if (more > 0) lines.push(`- and ${more} more`);
  const head = count === 1 ? "this Metric has a new value" : `these ${count} Metrics have new values`;
  return {
    subject: `Time to publish the results of ${listName}`,
    text: `Time to publish the results of ${listName}: ${head} since the last Release.\n\n${lines.join("\n")}\n\nReview them and publish a Release when you are ready. Nothing is published until you do, and nobody on the list has been told.`,
  };
}
