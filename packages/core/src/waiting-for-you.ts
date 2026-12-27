// Home's "Waiting for you" (spec 0080, ticket #1670; GLOSSARY: Home, Schedule, Action, Approval, Stand-in, Away): what is
// the person's own to do now, as rows with a button. It is the Schedule's To do view read through the same loaders
// (`schedule` and `actionsAskedByMe`), so it adds no rule of its own about who may see what: only the person's own
// duties, only about Metrics they may see (an Approval assigned to them shows as the Schedule shows it), and while
// someone is Away the item is on their Stand-in's Home. What leaves here is only what Home draws: words, a day, a path
// that needs a sign-in. No Metric or Workflow id (a row has no key; the page numbers its rows), no Token or code, and no other person's data besides the name of someone the person
// stands in for, which the Schedule shows too.
import { addDays, parseISO } from "date-fns";
import { Forbidden, type Actor } from "./actor";
import { actionsAskedByMe } from "./actions-overview";
import { approvalQuestionForWeb } from "./approval-question";
import { groupHeldRows, type HeldGroup } from "./held-approvals";
import { schedule, type Schedule, type ScheduleEntry } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { localTime, workspaceClock } from "./workspace-clock";
import { isoDay } from "./iso-day";

/** How many days ahead Home looks, today included: the Schedule's To do list shows the same. */
export const WAITING_DAYS_AHEAD = 14;
/** The longest words of a Task or Question sent to the browser. */
const MOST_WORDS = 300;
/** The most numbers a row names; the rest are counted in `items` only. */
const MOST_NAMED = 12;

/** What a row is about. */
export type WaitingKind = "values" | "approval" | "task" | "question" | "answered";

/** One row of Waiting for you: one thing, or the values due together as one row. */
export type WaitingRow = {
  kind: WaitingKind;
  /** The words of the row: a Metric and period, or a Task's or Question's own words. */
  title: string;
  /** The numbers of a values row, by name, each with where it is entered, its slug and the first day of its period (the Metric's own address, which the combined form sends back); empty for every other kind. */
  numbers: { name: string; path: string; slug: string; period: string }[];
  /** The day it is due (YYYY-MM-DD), or null when it has none. */
  date: string | null;
  overdue: boolean;
  overdueWorkingDays: number;
  /** Whom the person stands in for on this row, when they do. */
  standingInFor: string | null;
  /** How many things the row counts: seven numbers asked for are seven. */
  items: number;
  /** The words of its one main button. */
  button: string;
  /** Where the work is done: a path inside Ziffr. */
  path: string;
  /** Set on an Approval row that stands for two or more values of one Metric held outside its Allowed range (held-approvals.ts). */
  held?: HeldGroup;
};

/** Home's Waiting for you: the rows, and the count of things (not of rows). */
export type WaitingForYou = { today: string; count: number; rows: WaitingRow[] };

const words = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, MOST_WORDS);

function rowOf(e: ScheduleEntry): WaitingRow {
  const about = `${e.metric?.name ?? e.workflow?.name ?? "A Workflow"}, ${e.period.label}`;
  const common = { date: e.date, overdue: e.overdue, overdueWorkingDays: e.overdueWorkingDays, standingInFor: e.standingInFor?.name ?? null, items: 1, path: e.path };
  // A value is asked for one period: the path names it, so the form opens on the period the row says, not on the latest.
  if (e.kind === "value_due") { const path = `${e.path}${e.path.includes("?") ? "&" : "?"}period=${e.period.start}`; return { ...common, path, kind: "values", title: about, numbers: e.metric ? [{ name: e.metric.name, path, slug: e.metric.slug, period: e.period.start }] : [], button: "Give it" }; }
  if (e.kind === "approval") return { ...common, kind: "approval", title: about, numbers: [], button: "Review" };
  return { ...common, kind: e.kind, title: words(e.text) || about, numbers: [], button: e.kind === "question" ? "Reply" : "Open" };
}

/** Values due the same day for the same period are one row: "2 numbers for November". */
function together(entries: ScheduleEntry[]): WaitingRow[] {
  const rows: WaitingRow[] = [];
  const groups = new Map<string, WaitingRow>();
  const period = new Map<WaitingRow, string>();
  for (const e of entries) {
    const row = rowOf(e);
    if (row.kind !== "values") { rows.push(row); continue; }
    const id = `${e.date}|${e.period.label}|${e.standingInFor?.id ?? ""}`;
    const held = groups.get(id);
    if (!held) { groups.set(id, row); period.set(row, e.period.label); rows.push(row); continue; }
    held.items += 1;
    if (held.numbers.length < MOST_NAMED) held.numbers.push(...row.numbers);
  }
  for (const r of rows) {
    if (r.kind !== "values" || r.items < 2) continue;
    r.title = `${r.items} numbers for ${period.get(r)}`;
    r.button = r.items === 2 ? "Give both" : `Give all ${r.items}`;
  }
  return rows;
}

/** What waits for the person in the actor's Workspace: values to give, Approvals, Tasks and Questions that are theirs
 * to do (overdue first, then by day, then without a day), and Questions they asked that were answered, to close or
 * reply to. The same open items as the Schedule's To do view for the same person. Only the person's own: never a
 * teammate's, never a Feed Key's. `now` is the instant taken as now, for tests. */
export async function waitingForYou(actor: Actor, now = new Date(), sharedSchedule?: (actor: Actor) => Promise<Schedule>): Promise<WaitingForYou> {
  // A Feed Key is nobody and has nothing waiting; an Access Key is read through the same refusal as the Schedule.
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  // Today is the Workspace's, as the core counts it.
  const { timeZone, weekStart } = await workspaceClock(actor);
  const today = localTime(now, timeZone).day;
  const last = isoDay(addDays(parseISO(today), WAITING_DAYS_AHEAD - 1));
  // `sharedSchedule`, when given, reads this actor's `scheduleAroundToday` (the same window), kept for the request; it is called with the function's own actor, so it cannot be another person's.
  const [s, asked] = await Promise.all([sharedSchedule ? sharedSchedule(actor) : schedule(actor, calendarSpan(today, weekStart), now), actionsAskedByMe(actor)]);
  // Values not due yet (a daily Metric's coming days) are not waiting: only values due today or overdue are. Approvals,
  // Tasks and Questions that are open stay for the whole look-ahead. The menu's count is this same read.
  const entries = [...s.overdue, ...s.days.filter((d) => d.date <= last).flatMap((d) => d.entries.filter((e) => e.kind !== "value_due" || e.date === null || e.date <= today)), ...s.undated];
  const taken = new Set(entries.map((e) => e.actionId).filter((id): id is number => id !== null));
  const answered: WaitingRow[] = asked.filter((a) => a.group === "answered" && !taken.has(a.id)).map((a) => ({
    kind: "answered", numbers: [], date: null, overdue: false, overdueWorkingDays: 0, standingInFor: null, items: 1,
    title: words(a.isApproval ? approvalQuestionForWeb(a.question) : a.question) || `${a.metricName}, ${a.periodLabel}`,
    button: "Close or reply", path: `/actions/${a.id}`,
  }));
  const rows = [...(await groupHeldRows(actor, together(entries))), ...answered];
  return { today: s.today, count: rows.reduce((n, r) => n + r.items, 0), rows };
}
