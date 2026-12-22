// The rules of how often a Feed's automation runs (spec 0130, decision 2; GLOSSARY: Feed): the shape, its checking, its
// words and the rule of an n8n Schedule trigger. Pure, so the Feed page, the download and the database tests share them.

/** Whether the runtime knows this IANA time zone name (the same test as the Workspace's clock; kept here so this file stays free of the database). */
export function knownTimeZone(name: unknown): name is string {
  if (typeof name !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$|^UTC$/.test(name)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: name }); return true; } catch { return false; }
}

/** When a Feed's automation runs: every hour, every day, every N days or on chosen weekdays (0 Sunday to 6 Saturday), at a time of day. */
export type FeedSchedule =
  | { kind: "hourly" }
  | { kind: "daily"; hour: number; minute: number }
  | { kind: "days"; every: number; hour: number; minute: number }
  | { kind: "weekdays"; days: number[]; hour: number; minute: number };

/** A schedule with the time zone it counts in. */
export type FeedScheduleSetting = { schedule: FeedSchedule; timeZone: string; isDefault: boolean };

/** Once a day at 06:00, when nobody chose. */
export const DEFAULT_FEED_SCHEDULE: FeedSchedule = { kind: "daily", hour: 6, minute: 0 };

const WEEKDAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const int = (v: unknown, min: number, max: number, what: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new Error(`${what} is a whole number from ${min} to ${max}.`);
  return v;
};

/** Checks a schedule from outside and rebuilds it from known fields only; throws a sentence a person can read. */
export function cleanFeedSchedule(input: unknown): FeedSchedule {
  const s = (input ?? null) as Record<string, unknown> | null;
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("Choose how often it runs.");
  if (s.kind === "hourly") return { kind: "hourly" };
  if (s.kind !== "daily" && s.kind !== "days" && s.kind !== "weekdays") throw new Error("Choose every hour, every day, every few days or on chosen weekdays.");
  const hour = int(s.hour, 0, 23, "The hour");
  const minute = int(s.minute, 0, 59, "The minute");
  if (s.kind === "daily") return { kind: "daily", hour, minute };
  if (s.kind === "days") return { kind: "days", every: int(s.every, 1, 31, "The number of days"), hour, minute };
  if (!Array.isArray(s.days) || s.days.length === 0 || s.days.length > 7) throw new Error("Choose at least one weekday.");
  const days = [...new Set(s.days.map((d) => int(d, 0, 6, "A weekday")))].sort((a, b) => a - b);
  return { kind: "weekdays", days, hour, minute };
}

const at = (s: { hour: number; minute: number }) => `${String(s.hour).padStart(2, "0")}:${String(s.minute).padStart(2, "0")}`;

/** The schedule in words, as the page and the notes say it: "Every day at 06:00". */
export function scheduleSentence(s: FeedSchedule): string {
  if (s.kind === "hourly") return "Every hour";
  if (s.kind === "daily") return `Every day at ${at(s)}`;
  if (s.kind === "days") return s.every === 1 ? `Every day at ${at(s)}` : `Every ${s.every} days at ${at(s)}`;
  return `${s.days.map((d) => WEEKDAY_NAMES[d]).join(", ")} at ${at(s)}`;
}

/** The rule of an n8n Schedule trigger (version 1.2) for a schedule; the weekday numbers are n8n's too (0 Sunday). */
export function n8nScheduleRule(s: FeedSchedule): { interval: Record<string, unknown>[] } {
  if (s.kind === "hourly") return { interval: [{ field: "hours", hoursInterval: 1, triggerAtMinute: 0 }] };
  if (s.kind === "daily") return { interval: [{ field: "days", daysInterval: 1, triggerAtHour: s.hour, triggerAtMinute: s.minute }] };
  if (s.kind === "days") return { interval: [{ field: "days", daysInterval: s.every, triggerAtHour: s.hour, triggerAtMinute: s.minute }] };
  return { interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: s.days, triggerAtHour: s.hour, triggerAtMinute: s.minute }] };
}

/** What a stored row says: its own schedule if it holds a valid one, else the default; the time zone likewise falls back to the Workspace's. */
export function resolveFeedSchedule(row: { schedule?: unknown; schedule_time_zone?: unknown } | null | undefined, workspaceZone: string): FeedScheduleSetting {
  let schedule: FeedSchedule | null = null;
  try { schedule = row?.schedule == null ? null : cleanFeedSchedule(row.schedule); } catch { schedule = null; }
  const zone = typeof row?.schedule_time_zone === "string" && knownTimeZone(row.schedule_time_zone) ? row.schedule_time_zone : workspaceZone;
  return { schedule: schedule ?? DEFAULT_FEED_SCHEDULE, timeZone: zone, isDefault: schedule === null };
}

