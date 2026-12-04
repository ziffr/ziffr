// The marks on a row of the Metrics list (spec 0080, ticket #1675; GLOSSARY: Metric, Schedule, Due Date, Action, Question,
// Task): "Due {date}" or "Late" when the person is asked for a value of the Metric, and how many Questions and Tasks are
// open on it. `othersDue` (#1764) says only that a value asked of somebody else is due or late, to a Metric's owner and to
// Owners and Admins; it holds a day and a flag, never who owes it (see othersValuesDue). One read for the whole list, not one per row.
// Security (AGENTS.md rules 2 and 3): the Actor comes first and a key or a Feed gets nothing. The chip is read from the
// person's OWN Schedule (`schedule`, which has already dropped Metrics they may not see), so it says nothing of anybody
// else's duty. The count holds only Actions this person may read (`readableActions`) about a Metric they see now; an
// Action they may not read is in no count, and a Metric they do not see has no entry. Only a day, a flag and a number per
// Metric leave here: no words of an Action, no names, no ids of people or Actions.
import { addDays, format, parseISO } from "date-fns";
import { type Actor } from "./actor";
import { readableActions, visibleMetricIds } from "./access";
import { othersValuesDue, schedule, type Schedule } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { getMetrics } from "./workspace-data";
import { localTime, workspaceClock } from "./workspace-clock";

/** How many days ahead a value due still shows "Due {date}"; the same reach as Home's list. */
const DAYS_AHEAD = 14;

/** What one row shows: the day its value is due and whether that has passed; and the Questions and Tasks still open. */
export type MetricListMark = { due: { date: string; late: boolean } | null; othersDue: { date: string; late: boolean } | null; openActions: number };

/** The marks of the Metrics this person sees, by Metric id; a Metric with neither mark has no entry. */
/** `now` is the instant taken as now, for tests. */
/** `sharedSchedule`, when given, reads this actor's `scheduleAroundToday` (the same window), kept for the request; it is called with the function's own actor, so it cannot be another person's. */
export async function metricListMarks(actor: Actor, now = new Date(), sharedSchedule?: (actor: Actor) => Promise<Schedule>): Promise<Map<number, MetricListMark>> {
  const marks = new Map<number, MetricListMark>();
  if ((actor as { feed?: boolean }).feed || actor.key || typeof actor.personId !== "string") return marks;
  const ws = actor.workspaceId;
  const { timeZone, weekStart } = await workspaceClock(actor);
  const today = localTime(now, timeZone).day;
  const last = format(addDays(parseISO(today), DAYS_AHEAD - 1), "yyyy-MM-dd");
  const all = await getMetrics(ws);
  const seen = await visibleMetricIds(ws, actor.personId, all);
  // `all` and `seen` are read once and handed to the others' read, which would otherwise read them again.
  const [s, readable, others] = await Promise.all([sharedSchedule ? sharedSchedule(actor) : schedule(actor, calendarSpan(today, weekStart), now), readableActions(ws, actor.personId), othersValuesDue(actor, DAYS_AHEAD, now, { all, seen })]);
  const mark = (id: number) => marks.get(id) ?? marks.set(id, { due: null, othersDue: null, openActions: 0 }).get(id)!;
  // The earliest value due of a Metric is the one shown; a late one comes before any that is still ahead.
  const entries = [...s.overdue, ...s.days.filter((d) => d.date <= last).flatMap((d) => d.entries)];
  for (const e of entries) {
    if (e.kind !== "value_due" || !e.metric || e.date === null || !seen.has(e.metric.id)) continue;
    const m = mark(e.metric.id);
    if (!m.due || e.date < m.due.date) m.due = { date: e.date, late: e.overdue };
  }
  // Already limited to Metrics this person owns or, as Owner or Admin, sees; `seen` is checked again here.
  for (const [id, d] of others) if (seen.has(id)) mark(id).othersDue = d;
  for (const a of readable) if (a.status !== "closed" && a.metric_id !== null && seen.has(a.metric_id)) mark(a.metric_id).openActions += 1;
  return marks;
}
