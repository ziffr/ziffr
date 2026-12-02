// The actor's Schedule around today (GLOSSARY: Schedule): the one window that Home's count and the Metrics list's chips both
// read, so a page that shows both can read the Schedule once (apps/web/src/lib/request-reads.ts keeps it for one request).
// Security: it is `schedule` for this Actor, which has already dropped what they may not see; nothing is decided here.
import { type Actor } from "./actor";
import { schedule, type Schedule } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { localTime, workspaceClock } from "./workspace-clock";

/** The Schedule of the actor for the calendar window around today in their Workspace. `now` is the instant taken as now, for tests. */
export async function scheduleAroundToday(actor: Actor, now = new Date()): Promise<Schedule> {
  const { timeZone, weekStart } = await workspaceClock(actor);
  const today = localTime(now, timeZone).day;
  return schedule(actor, calendarSpan(today, weekStart), now);
}
