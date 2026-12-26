// The marks on a row of the Metrics list (spec 0080, ticket #1675; GLOSSARY: Metric, Schedule, Due Date, Action, Question,
// Task): when the person's own value is due or late, who is waited for where somebody else owes it, which colleagues ask
// the person something, and how many other Questions and Tasks are open. One read for the whole list, not one per row.
// Security (AGENTS.md rules 2 and 3): the Actor comes first and a key or a Feed gets nothing. The own chip is read from the
// person's OWN Schedule (`schedule`, which has already dropped Metrics they may not see). Others' duty (`othersDue`, #1764)
// goes only to a Metric's owner and to Owners and Admins, for Metrics they see (see othersValuesDue). `asks` and the count
// hold only Actions this person may read (`readableActions`) about a Metric they see now; an Action they may not read is in
// no count and names no asker. A Guest is named no asker: they are shown no names but their own (peopleFor). Only days,
// flags, numbers and first names leave here: no words of an Action, and no ids of people or Actions, since the page only
// draws the words and an id would let a browser link people across rows.
import { addDays, parseISO } from "date-fns";
import { type Actor } from "./actor";
import { peopleFor, readableActions, visibleMetricIds } from "./access";
import { firstName } from "./metric-list-words";
import { othersValuesDue, schedule, type OthersDue, type Schedule } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { getOrdinaryMetrics } from "./workspace-data";
import { localTime, workspaceClock } from "./workspace-clock";
import { isoDay } from "./iso-day";

/** How many days ahead a value due still shows "Due {date}"; the same reach as Home's list. */
const DAYS_AHEAD = 14;

/** What one row shows: the person's own value due; the value others owe; who asks the person something (`who` null: not
 * to be named) and how many more do; and the other Questions and Tasks still open. */
export type MetricListMark = { due: { date: string; late: boolean } | null; othersDue: OthersDue | null; asks: { who: string | null; more: number } | null; openActions: number };

/** The marks of the Metrics this person sees, by Metric id; a Metric with no mark has no entry. */
/** `now` is the instant taken as now, for tests. */
/** `sharedSchedule`, when given, reads this actor's `scheduleAroundToday` (the same window), kept for the request; it is called with the function's own actor, so it cannot be another person's. */
export async function metricListMarks(actor: Actor, now = new Date(), sharedSchedule?: (actor: Actor) => Promise<Schedule>): Promise<Map<number, MetricListMark>> {
  const marks = new Map<number, MetricListMark>();
  if ((actor as { feed?: boolean }).feed || actor.key || typeof actor.personId !== "string") return marks;
  const ws = actor.workspaceId;
  const { timeZone, weekStart } = await workspaceClock(actor);
  const today = localTime(now, timeZone).day;
  const last = isoDay(addDays(parseISO(today), DAYS_AHEAD - 1));
  const all = await getOrdinaryMetrics(ws);
  const seen = await visibleMetricIds(ws, actor.personId, all);
  // `all` and `seen` are read once and handed to the others' read, which would otherwise read them again.
  const [s, readable, others] = await Promise.all([sharedSchedule ? sharedSchedule(actor) : schedule(actor, calendarSpan(today, weekStart), now), readableActions(ws, actor.personId), othersValuesDue(actor, DAYS_AHEAD, now, { all, seen })]);
  const mark = (id: number) => marks.get(id) ?? marks.set(id, { due: null, othersDue: null, asks: null, openActions: 0 }).get(id)!;
  // The earliest value due of a Metric is the one shown; a late one comes before any that is still ahead.
  const entries = [...s.overdue, ...s.days.filter((d) => d.date <= last).flatMap((d) => d.entries)];
  for (const e of entries) {
    if (e.kind !== "value_due" || !e.metric || e.date === null || !seen.has(e.metric.id)) continue;
    const m = mark(e.metric.id);
    if (!m.due || e.date < m.due.date) m.due = { date: e.date, late: e.overdue };
  }
  // Already limited to Metrics this person owns or, as Owner or Admin, sees; `seen` is checked again here.
  for (const [id, d] of others) if (seen.has(id)) mark(id).othersDue = d;
  // A Question or Task a colleague addressed to this person and that still waits for them reads "… asks you" and leaves
  // the plain count. One Ziffr made itself (it has a `purpose`) is no colleague's asking. A Guest keeps the plain count.
  const askers = new Map<number, Set<string>>();
  for (const a of [...readable].sort((x, y) => x.id - y.id)) {
    if (a.status === "closed" || a.metric_id === null || !seen.has(a.metric_id)) continue;
    if (actor.role !== "guest" && a.status === "open" && !a.purpose && a.assignee_id === actor.personId && a.asker_id !== actor.personId) (askers.get(a.metric_id) ?? askers.set(a.metric_id, new Set()).get(a.metric_id)!).add(a.asker_id);
    else mark(a.metric_id).openActions += 1;
  }
  if (askers.size) {
    const names = new Map((await peopleFor(actor)).map((p) => [p.id, firstName(p.name)]));
    // The one waiting longest is named.
    for (const [id, who] of askers) mark(id).asks = { who: names.get([...who][0]) || null, more: who.size - 1 };
  }
  return marks;
}
