// The one Schedule timeline (GLOSSARY: Schedule, Action, Period Timeline, Due Date): what waits for the person (values
// due, Approvals, Tasks, Questions), what they asked of others, and what happened (a Workflow's Period Timeline), as one
// list, earliest first, for one calendar quarter. It adds no reading of its own: it merges `schedule`, `actionsAskedByMe`
// and `actionsTimeline`, so the viewer sees exactly what those three let them see, and a path is kept only where the
// source gave one. Late items (overdue, undated, answered and waiting to be closed) come apart from the quarter, so they
// show whichever quarter is open.
import { WAY_LABEL } from "./prompt-route";
import { myUploadReminders, type UploadReminderNext } from "./upload-reminders";
import { expectedNumbers, expectedWords, type ExpectedNumber } from "./expected-feeds";
import type { Actor } from "./actor";
import { addDays, format, parseISO } from "date-fns";
import { approvalQuestionForWeb } from "./approval-question";
import { actionsAskedByMe, actionsTimeline, type AskedRow, type TimelineItem } from "./actions-overview";
import { entryTitle, MAX_SCHEDULE_AHEAD, MAX_SCHEDULE_DAYS, OVERDUE_DAYS_BACK, schedule, type ScheduleEntry, type Schedule } from "./schedule";
import { localTime, workspaceClock } from "./workspace-clock";
import { isoDay } from "./iso-day";

/** The three kinds of line the timeline can show, as the "Show" choice names them. */
export type TimelineGroup = "needs" | "asked" | "activity";
/** The groups the "Show" choice offers, in the order they are listed. */
export const TIMELINE_GROUPS: { id: TimelineGroup; label: string }[] = [{ id: "needs", label: "Needs me" }, { id: "asked", label: "Asked by me" }, { id: "activity", label: "Activity" }];

/** One line of the timeline. `path` is where it opens, or null for plain text. */
export type TimelineRow = {
  /** Unique within the list; the page uses it as the anchor a back link returns to. */
  id: string;
  group: TimelineGroup;
  /** The day it sits on in the Workspace's time zone (YYYY-MM-DD); null for what has no date. */
  day: string | null;
  time: string | null;
  text: string;
  note: string | null;
  path: string | null;
  tone: "attention" | "finished" | "neutral";
  /** Late: overdue, undated, or answered and waiting to be closed. */
  late: boolean;
  /** Set on a number a Feed sends: its note is shown whole, and `path` leads to the Feed when it is late and the person
   * may see it. */
  feed?: { path: string | null };
  /** What the person asked, for the badge and the name of the Assignee (asked rows only). */
  asked: { kind: "question" | "task"; status: AskedRow["status"]; assigneeId: string; done: boolean } | null;
  /** The value of an Escalation the person may fill in: the Metric and the period (needs rows only). */
  fillIn: { slug: string; period: string } | null;
  workflowId: number | null;
  metricIds: number[];
};

/** The timeline of one quarter. */
export type ScheduleTimeline = {
  today: string;
  quarter: string;
  /** The first and last day the window shows (today onwards in the current quarter, unless the earlier days are asked for). */
  from: string;
  to: string;
  /** The quarter's first day: the window starts here when the earlier days of the current quarter are shown. */
  quarterStart: string;
  /** Late lines, whichever quarter is open. */
  pinned: TimelineRow[];
  /** The quarter's lines in the window, earliest first. */
  rows: TimelineRow[];
  /** Whether earlier days of this quarter exist behind "Earlier this quarter". */
  hasEarlier: boolean;
  workflows: { id: number; name: string }[];
  metrics: { id: number; name: string }[];
};

/** What the timeline can be narrowed by. */
export type TimelineOptions = { quarter?: string | null; earlier?: boolean; show?: TimelineGroup[] | null; workflowId?: number | null; metricId?: number | null };

const QUARTER = /^(\d{4})-Q([1-4])$/;

/** The quarter a day falls in, written "2026-Q4". Pure. */
export function quarterOf(day: string): string {
  return `${day.slice(0, 4)}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
}

/** A quarter written "2026-Q4" checked, or null for anything else (years 2000 to 2100). Pure. */
export function parseQuarter(q: unknown): string | null {
  const m = typeof q === "string" ? QUARTER.exec(q) : null;
  return m && Number(m[1]) >= 2000 && Number(m[1]) <= 2100 ? q as string : null;
}

/** The first and last day of a quarter. Pure. */
export function quarterBounds(q: string): { from: string; to: string } {
  const [, y, n] = QUARTER.exec(q)!;
  const month = (Number(n) - 1) * 3 + 1;
  const pad = (v: number) => String(v).padStart(2, "0");
  const from = `${y}-${pad(month)}-01`;
  return { from, to: isoDay(addDays(parseISO(`${month + 3 > 12 ? Number(y) + 1 : y}-${pad(month + 3 > 12 ? 1 : month + 3)}-01`), -1)) };
}

/** The quarter `by` quarters from `q` (negative for earlier ones). Pure. */
export function shiftQuarter(q: string, by: number): string {
  const [, y, n] = QUARTER.exec(q)!;
  const index = Number(y) * 4 + (Number(n) - 1) + by;
  return `${Math.floor(index / 4)}-Q${(index % 4) + 1}`;
}

/** A quarter in words: "Q4 2026". Pure. */
export function quarterName(q: string): string {
  const [, y, n] = QUARTER.exec(q)!;
  return `Q${n} ${y}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dayName = (d: string) => format(parseISO(d), "EEE d MMM");
const reminderDay = (daysBefore: number) => (daysBefore === 0 ? "on the due date" : daysBefore === 1 ? "the day before" : `${daysBefore} days before`);

/** What else to say about a Schedule entry, in a few words. Pure. */
export function entryNotes(e: ScheduleEntry): string[] {
  const out: string[] = [];
  if (e.overdue) out.push(`${e.date ? `${e.kind === "approval" ? "asked" : "due"} ${dayName(e.date)}, ` : ""}${plural(e.overdueWorkingDays, "working day")} late`);
  if (e.standingInFor) out.push(`standing in for ${e.standingInFor.name}`);
  if (e.noDueDate) out.push("no Due Date set");
  if (e.escalation) out.push("Escalation");
  if (e.kind === "value_due" && !e.overdue && e.remindDaysBefore !== null) out.push(`Ziffr reminds you ${reminderDay(e.remindDaysBefore)}`);
  if (e.text && e.kind !== "value_due") out.push(`${e.metric?.name ?? e.workflow?.name}, ${e.period.label}`);
  return out;
}

/** An anchor-safe id from the parts of a line. */
const idOf = (...parts: (string | number | null | undefined)[]) => parts.filter((p) => p !== null && p !== undefined && p !== "").join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

/** A Schedule entry as a line. A value due opens its form for that period; the rest open where the Schedule says. */
export function needsRow(e: ScheduleEntry, i: number): TimelineRow {
  const path = e.kind === "value_due" ? `${e.path}${e.path.includes("?") ? "&" : "?"}period=${e.period.start}` : e.path;
  const late = e.overdue || e.date === null;
  return {
    id: idOf("n", e.kind, e.metric?.id ?? (e.workflow ? `w${e.workflow.id}` : null), e.period.start, e.actionId, e.standingInFor?.id, i),
    group: "needs", day: e.date, time: null, text: entryTitle(e), note: entryNotes(e).join(" · ") || null, path, tone: e.overdue ? "attention" : "neutral", late,
    asked: null, fillIn: e.mayFillIn && e.metric ? { slug: e.metric.slug, period: e.period.start } : null,
    workflowId: e.workflow?.id ?? null, metricIds: e.metric ? [e.metric.id] : [],
  };
}

/** An Action the person asked as a line, placed on the day it was asked; an answered one waits to be closed, so it is late. */
export function askedRow(a: AskedRow, day: string, time: string): TimelineRow {
  return {
    id: idOf("a", a.id), group: "asked", day, time, text: a.isApproval ? approvalQuestionForWeb(a.question) : a.question,
    note: [`${a.metricName}, ${a.periodLabel}`, a.value ? `${a.value}${a.changePercent !== null ? `, ${a.changePercent >= 0 ? "up" : "down"} ${Math.abs(a.changePercent).toFixed(1)} %` : ""}` : null, a.status === "answered" ? "answered, waiting for you to close" : null].filter(Boolean).join(" · "),
    path: `/actions/${a.id}`, tone: "neutral", late: a.status === "answered",
    asked: { kind: a.kind, status: a.status, assigneeId: a.assigneeId, done: a.group === "done" }, fillIn: null,
    workflowId: a.workflowId, metricIds: a.metricId === null ? [] : [a.metricId],
  };
}

/** A line of a Period Timeline or an Action's start, as a line. */
export function activityRow(e: TimelineItem, i: number): TimelineRow {
  return {
    id: idOf("t", e.kind, e.path, e.at, i), group: "activity", day: e.day, time: e.time, text: e.text,
    note: [...e.items, [e.workflowName, e.periodLabel].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || null,
    path: e.path ?? null, tone: e.tone, late: false, asked: null, fillIn: null, workflowId: e.workflowId, metricIds: e.metricIds,
  };
}

/** The line of one Upload Reminder to come, on the actor's own Schedule only. Pure. */
export function uploadRow(r: UploadReminderNext): TimelineRow {
  return {
    id: idOf("u", "upload", r.metricId, r.day), group: "needs", day: r.day, time: `${String(r.hour).padStart(2, "0")}:00`, text: `Upload your new file for ${r.name}`,
    note: r.way ? `Reminder by ${WAY_LABEL[r.way]}` : "No way to remind you yet",
    path: `/metrics/${r.slug}/upload`, tone: "neutral", late: false, asked: null, fillIn: null, workflowId: null, metricIds: [r.metricId],
  };
}

/** A number a Feed sends, as a line: on the day it arrived, else the day it is expected. It is nobody's to do here, so it
 * stands with what others owe the person (`asked`). Pure. */
export function expectedRow(n: ExpectedNumber, today: string): TimelineRow {
  const late = !n.arrived && n.day < today;
  return {
    id: idOf("f", "feed", n.metricId, n.period), group: "asked", day: n.arrived ?? n.day, time: null, text: `${n.name}, ${n.label}`,
    note: expectedWords(n), path: `/metrics/${n.slug}`, tone: late ? "attention" : n.arrived ? "finished" : "neutral", late, asked: null, fillIn: null,
    workflowId: null, metricIds: [n.metricId], feed: { path: late ? n.feedPath : null },
  };
}

/** Merges the lines of the three sources for the window: keeps the chosen groups, drops an activity line that repeats an
 * Action another line already opens, sorts earliest first. Pure. */
export function mergeRows(input: { needs: TimelineRow[]; asked: TimelineRow[]; activity: TimelineRow[]; show: ReadonlySet<TimelineGroup> }): TimelineRow[] {
  const kept = [...(input.show.has("needs") ? input.needs : []), ...(input.show.has("asked") ? input.asked : [])];
  const opened = new Set(kept.flatMap((r) => (r.path?.startsWith("/actions/") ? [r.path] : [])));
  const activity = input.show.has("activity") ? input.activity.filter((r) => !(r.path && opened.has(r.path))) : [];
  const order: Record<TimelineGroup, number> = { needs: 0, asked: 1, activity: 2 };
  return [...kept, ...activity].sort((a, b) => (a.day ?? "").localeCompare(b.day ?? "") || order[a.group] - order[b.group] || (a.time ?? "").localeCompare(b.time ?? "") || a.id.localeCompare(b.id));
}

/** Splits the days from `from` to `to` into spans the Schedule answers (at most MAX_SCHEDULE_DAYS apart). Pure. */
export function scheduleSpans(from: string, to: string): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let start = from; start <= to; ) {
    const end = isoDay(addDays(parseISO(start), MAX_SCHEDULE_DAYS));
    out.push({ from: start, to: end < to ? end : to });
    start = isoDay(addDays(parseISO(end), 1));
  }
  return out;
}

/** The timeline of one quarter (the current one by default) for the actor's own Schedule, Actions and Workflows. Every
 * line comes from `schedule`, `actionsAskedByMe` or `actionsTimeline`, which check what the actor may see; nothing is
 * read here that those do not read. Days with nothing are not invented. `now` is the instant taken as now, for tests. */
export async function scheduleTimeline(actor: Actor, opts: TimelineOptions = {}, now = new Date()): Promise<ScheduleTimeline> {
  const { timeZone } = await workspaceClock(actor);
  const today = localTime(now, timeZone).day;
  const quarter = parseQuarter(opts.quarter) ?? quarterOf(today);
  const bounds = quarterBounds(quarter);
  const current = quarter === quarterOf(today);
  const from = current && !opts.earlier ? today : bounds.from;
  const show = new Set<TimelineGroup>(opts.show?.length ? opts.show : ["needs", "asked", "activity"]);
  // The core's Schedule reaches 90 days back and 366 ahead, at most 90 days apart per ask: a quarter is asked in pieces.
  const lo = [from, isoDay(addDays(parseISO(today), -OVERDUE_DAYS_BACK))].sort().at(-1)!;
  const hi = [bounds.to, isoDay(addDays(parseISO(today), MAX_SCHEDULE_AHEAD))].sort()[0];
  const spans = lo <= hi ? scheduleSpans(lo, hi) : [];
  // Independent reads, started together.
  const [[first, ...more], asked, timeline, uploads, expected] = await Promise.all([
    Promise.all((spans.length ? spans : [{ from: today, to: today }]).map((s): Promise<Schedule> => schedule(actor, s, now))),
    actionsAskedByMe(actor),
    actionsTimeline(actor, { workflowId: opts.workflowId, metricId: opts.metricId }),
    myUploadReminders(actor, now),
    expectedNumbers(actor, now),
  ]);

  const entries = [...first.days, ...more.flatMap((s) => s.days)].filter((d) => spans.length > 0 && d.date >= lo && d.date <= hi).flatMap((d) => d.entries);
  const needsAll = [...[...first.overdue, ...entries, ...first.undated].map((e, i) => needsRow(e, i)), ...uploads.map(uploadRow)];
  const dayOf = (iso: string) => localTime(new Date(iso), timeZone).day;
  const timeOf = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
  const askedAll = [...asked.map((a) => askedRow(a, dayOf(a.createdAt), timeOf(a.createdAt))), ...expected.map((n) => expectedRow(n, today))];
  const activityAll = timeline.items.map((e, i) => activityRow(e, i));

  // A Workflow filter keeps the lines about the Metrics that Workflow's lines name, as Schedule entries carry no Workflow of their own.
  const inWorkflow = new Set(timeline.items.filter((i) => i.workflowId === opts.workflowId).flatMap((i) => i.metricIds));
  const wanted = (r: TimelineRow) =>
    (!opts.workflowId || r.workflowId === opts.workflowId || r.metricIds.some((m) => inWorkflow.has(m))) && (!opts.metricId || r.metricIds.includes(opts.metricId));
  const metricNames = new Map<number, string>(timeline.metrics.map((m) => [m.id, m.name]));
  for (const e of [...first.overdue, ...entries]) if (e.metric) metricNames.set(e.metric.id, e.metric.name);
  for (const u of uploads) metricNames.set(u.metricId, u.name);
  for (const n of expected) metricNames.set(n.metricId, n.name);
  for (const a of asked) if (a.metricId !== null) metricNames.set(a.metricId, a.metricName);

  const inWindow = (r: TimelineRow) => !r.late && r.day !== null && r.day >= from && r.day <= bounds.to;
  const pinned = mergeRows({ needs: needsAll.filter((r) => r.late && wanted(r)), asked: askedAll.filter((r) => r.late && wanted(r)), activity: [], show });
  const rows = mergeRows({ needs: needsAll.filter((r) => inWindow(r) && wanted(r)), asked: askedAll.filter((r) => inWindow(r) && wanted(r)), activity: activityAll.filter((r) => r.day !== null && r.day >= from && r.day <= bounds.to && wanted(r)), show });
  // Earlier days of the current quarter exist if any line (of any shown group) falls between its first day and today.
  const hasEarlier = current && !opts.earlier && [...askedAll, ...activityAll].some((r) => r.day !== null && !r.late && r.day >= bounds.from && r.day < today && wanted(r) && show.has(r.group));
  return {
    today, quarter, from, to: bounds.to, quarterStart: bounds.from, pinned, rows, hasEarlier,
    workflows: timeline.workflows,
    metrics: [...metricNames].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
