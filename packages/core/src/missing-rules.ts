// What a Snapshot was taken without, and when a period closes: the pure rules (GLOSSARY: Closing Snapshot, Interim
// Snapshot, Send Snapshot; spec 0139). A Snapshot keeps only ids of what was missing. Every word, name and Metric is
// looked up for the reader when the Snapshot is opened (missing.ts), so what someone may not see now is not in the box,
// and erasing a person or a Question leaves no copy behind.
import { addWorkingDays } from "./workflow-rules";
import { shiftPeriod } from "./periods";

/** A Metric's periods that had no value (or, with `waits`, one that waited for approval), who was asked, and the most days one was late. */
export type KeptMissingValue = { m: number; starts: string[]; by: string[]; late: number; waits?: true };
/** A Checklist Task not done: its Workflow, its item, the Workflow's period (its first day), whose it was and the days it was late. */
export type KeptMissingTask = { w: number; item: string; p: string; by: string | null; late: number };
/** What was missing on the day a Snapshot was taken, as ids only. `at` is that day (yyyy-mm-dd). */
export type KeptMissing = { at: string; values: KeptMissingValue[]; tasks: KeptMissingTask[]; questions: number[] };

/** One line of what is missing, as one reader may see it. `since` says what came later: the Snapshot itself never changes. */
export type MissingLine =
  | { kind: "value"; metricId: number; name: string; periods: string[]; people: string[]; waits: boolean; late: number; since: { start: string; on: string | null; value: number }[] }
  | { kind: "task"; text: string; person: string | null; late: number; since: { on: string | null } | null }
  | { kind: "question"; id: number; text: string; from: string | null; to: string | null; since: { on: string | null } | null };
/** What was missing as one reader reads it: the day and the lines they may see. */
export type MissingShown = { at: string; lines: MissingLine[] };

/** The most lines of each sort a Snapshot keeps. */
export const MAX_MISSING = 200;
/** The working days after a period ends that a new Send Snapshot step waits before it sends anyway. */
export const DEFAULT_SEND_ANYWAY = 5;
/** The most working days a Send Snapshot step may wait before it sends anyway: well inside the 60 days it looks back. */
export const MAX_SEND_ANYWAY = 30;

/** Whether nothing at all was missing. */
export const isComplete = (m: Pick<KeptMissing, "values" | "tasks" | "questions"> | null | undefined) => !m || (!m.values.length && !m.tasks.length && !m.questions.length);

/** Reads what a stored Snapshot says was missing; null for one taken before this was kept, or anything of another shape. */
export function keptMissing(raw: unknown): KeptMissing | null {
  const m = raw as KeptMissing | null | undefined;
  return m && typeof m === "object" && typeof m.at === "string" && Array.isArray(m.values) && Array.isArray(m.tasks) && Array.isArray(m.questions) ? m : null;
}

/** The set day and hour of a Send Snapshot step: 1 is Monday, 7 Sunday; `time` is a whole hour, "08:00". */
export type SendWhen = { weekday: number; time: string };

/** A set day and hour as it may be stored, or null when it is not one. Browsers and programs send it. */
export function cleanWhen(raw: unknown): SendWhen | null {
  const w = raw as Partial<SendWhen> | null | undefined;
  if (!w || typeof w !== "object") return null;
  const weekday = Number(w.weekday);
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7 || typeof w.time !== "string" || !/^([01]\d|2[0-3]):00$/.test(w.time)) return null;
  return { weekday, time: w.time };
}

/** 1 for Monday to 7 for Sunday, of a day (yyyy-mm-dd). */
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** The first set moment ("yyyy-mm-ddThh:mm", the Workspace's own time) at or after another. */
export function nextSlot(when: SendWhen, from: string): string {
  const day = from.slice(0, 10);
  const at = `${shiftPeriod(day, "day", (when.weekday - weekdayOf(day) + 7) % 7)}T${when.time}`;
  return at >= from ? at : `${shiftPeriod(at.slice(0, 10), "day", 7)}T${when.time}`;
}

/** The working day a step sends anyway on for a period that ended on `end`; null for a step that keeps waiting. */
export const sendAnywayDay = (end: string, sendAnyway: number | undefined): string | null => (sendAnyway ? addWorkingDays(end, sendAnyway) : null);

/** The latest day a step's Snapshot goes out: the working day it sends anyway on, or the first set day from then. Null when it keeps waiting. */
export function latestSend(end: string, step: { sendAnyway?: number; when?: SendWhen }): string | null {
  const day = sendAnywayDay(end, step.sendAnyway);
  return day && step.when ? nextSlot(step.when, `${day}T00:00`).slice(0, 10) : day;
}

/** Whether a step sends now. `ready` is the moment everything was in, or null; `now` is the Workspace's own time. With a set
 * day it goes at the first such moment since it was ready (or since the day it sends anyway), so a run that comes late still sends it. */
export function sendsNow(end: string, step: { sendAnyway?: number; when?: SendWhen }, ready: string | null, now: string): boolean {
  const after = `${shiftPeriod(end, "day", 1)}T00:00`;
  const anyway = sendAnywayDay(end, step.sendAnyway);
  const from = [ready === null ? null : ready < after ? after : ready, anyway && `${anyway}T00:00`].filter((x): x is string => !!x).sort()[0];
  if (!from) return false;
  return (step.when ? nextSlot(step.when, from) : from) <= now;
}
