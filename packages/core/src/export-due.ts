// When a Scheduled Export is due (GLOSSARY: Scheduled Export; spec 0132, ticket #3516): pure, from the schedule, the time zone and
// the clock. The job runs the latest due time that has passed and nothing older, so a job that was away runs once, not many times.
import type { FeedSchedule } from "./feed-schedule-rules";

const DAY = 86_400_000;

function parts(at: number, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return p as { year: number; month: number; day: number; hour: number; minute: number };
}

/** How far the zone's clock is ahead of UTC at an instant. */
function ahead(at: number, timeZone: string): number {
  const p = parts(at, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at / 60_000) * 60_000;
}

/** The instant a zone's clock shows this time of this day (`day` as milliseconds of its midnight in UTC terms). */
function instant(day: number, hour: number, minute: number, timeZone: string): number {
  const wall = day + hour * 3_600_000 + minute * 60_000;
  return wall - ahead(wall - ahead(wall, timeZone), timeZone);
}

const dayOf = (at: number, timeZone: string) => {
  const p = parts(at, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day);
};

/** The latest time at or before `now` at which the schedule was due, or null when there is none since `since`. "Every few days"
 * counts from the day of `anchor` (when the Scheduled Export was made) in the zone. */
export function lastDue(schedule: FeedSchedule, timeZone: string, now: Date, since: Date, anchor: Date): Date | null {
  let due: number | null = null;
  if (schedule.kind === "hourly") {
    due = now.getTime() - parts(now.getTime(), timeZone).minute * 60_000 - (now.getTime() % 60_000);
  } else {
    const today = dayOf(now.getTime(), timeZone);
    const first = dayOf(anchor.getTime(), timeZone);
    for (let back = 0; back <= 32 && due === null; back++) {
      const day = today - back * DAY;
      if (schedule.kind === "weekdays" && !schedule.days.includes(new Date(day).getUTCDay())) continue;
      if (schedule.kind === "days" && Math.round((day - first) / DAY) % schedule.every !== 0) continue;
      const at = instant(day, schedule.hour, schedule.minute, timeZone);
      if (at <= now.getTime()) due = at;
    }
  }
  return due !== null && due >= since.getTime() ? new Date(due) : null;
}
