// The Schedule (spec 0027, ticket #240; GLOSSARY: Schedule, Due Date, Stand-in, Away, Approval, Task, Question,
// Escalation): what one person has to do in a Workspace, day by day. The API, the MCP Server, the My schedule page and
// the Calendar Link all read this one function and add no rules of their own.
import { tokenFacts } from "./access";
import { firstName } from "./metric-list-words";
import { effectiveLimit } from "./limits";
import { openWorkflowRows, workflowConfigRows } from "./workflow-rows";
import { addDays, differenceInCalendarDays, isValid, isWeekend, parseISO } from "date-fns";
import { assertScope, Forbidden, type Actor, type KeyActor } from "./actor";
import { getGroups, threadReader, visibleMetricIds, peopleFor } from "./access";
import { db } from "./db";
import { workspaceSettingsOf } from "./workspace-row";
import { audit } from "./audit-log";
import { openNames, openRows } from "./sealed-columns";
import { feedIdsAmong } from "./feed-people";
import { yearStartOf } from "./fiscal-year";
import { isPeriodStart, periodEnd, periodLabel, periodStart, shiftPeriod, type YearStart } from "./periods";
import { addWorkingDays, dueDate, workingPeriod } from "./workflow-rules";
import { allRows, getOrdinaryMetrics, memberRows, mustRead } from "./workspace-data";
import { localTime, workspaceClock } from "./workspace-clock";
import { tokenValid, usableToken } from "./tokens";
import { fillInOffer } from "./fill-in-offer";
import { isArchived } from "./metric-row";
import { checklistAbout } from "./checklist-about";
import { weekStartOf, type WeekStart } from "./schedule-calendar";
import type { Metric, Period, WorkflowConfig } from "./types";
import { isoDay } from "./iso-day";

/** What kind of duty an entry is. */
export type ScheduleKind = "value_due" | "approval" | "task" | "question";

/** One duty in a Schedule: what it is about, when, and where in Ziffr it is done. */
export type ScheduleEntry = {
  kind: ScheduleKind;
  /** The day it falls on (YYYY-MM-DD), or null for an undated Task or Question. */
  date: string | null;
  overdue: boolean;
  /** Working days (Saturdays and Sundays skipped) since it became overdue; 0 when it is not. */
  overdueWorkingDays: number;
  /** What it is about: a Metric, or null for a Checklist Task (spec 0045), which is about its Workflow (`workflow`) and period. */
  metric: { id: number; slug: string; name: string; period: Period } | null;
  /** The Workflow a Checklist Task is about; null for every other entry. */
  workflow: { id: number; name: string } | null;
  /** The period it is about, with its name. */
  period: { start: string; label: string };
  /** The Action behind an Approval, Task or Question; null for a value due. */
  actionId: number | null;
  /** A Task's or Question's words, as asked; null for a value due and an Approval (its words hold the value), and
   * when the person asking for a teammate's Schedule may not read that Action's Thread. */
  text: string | null;
  /** A Question the Workflow asked the Metric Owner because a value is missing (GLOSSARY: Escalation). */
  escalation: boolean;
  /** Whom the person stands in for while they are Away (a value due only). */
  standingInFor: { id: string; name: string } | null;
  /** A value due of a Metric without a Workflow: dated the first working day after its period ends. */
  noDueDate: boolean;
  /** The Workflow's Due Date in working days after the period ends; null without a Workflow. */
  dueWorkingDays: number | null;
  /** How many days before the Due Date Ziffr reminds (the Workflow's earliest Remind step), or null. */
  remindDaysBefore: number | null;
  /** An Escalation whose value the person may fill in for its submitter now (fill-in-offer.ts, the core's own rule); set only on their own Schedule. */
  mayFillIn?: boolean;
  /** Where in Ziffr it is done: a path that needs a sign-in and carries no secret. */
  path: string;
};

/** A person's Schedule: overdue entries first (whatever the span), then the span's days that have entries, then the
 * undated Tasks and Questions. */
export type Schedule = { today: string; personId: string; overdue: ScheduleEntry[]; days: { date: string; entries: ScheduleEntry[] }[]; undated: ScheduleEntry[] };

/** The longest span one Schedule covers, in days. */
export const MAX_SCHEDULE_DAYS = 90;
/** How far ahead a Schedule reaches, in days from today. */
export const MAX_SCHEDULE_AHEAD = 366;
/** How far back overdue entries reach, in days from today: the most; a person may choose fewer (limits.ts). */
export const OVERDUE_DAYS_BACK = 90;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const plusDays = (day: string, n: number) => isoDay(addDays(parseISO(day), n));
const isDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && isValid(parseISO(v)) && isoDay(parseISO(v)) === v;
const KIND_ORDER: Record<ScheduleKind, number> = { value_due: 0, approval: 1, task: 2, question: 3 };

/** A Member or Guest asking for someone else's Schedule: a Forbidden with the reason, which the API answers with 403
 * rather than its usual "not found", because the person asked for is not what is hidden. */
export class TeammateRefused extends Forbidden {}

/** A span a Schedule cannot cover, with the sentence that says what to change (the API answers 400 with it). */
export class SpanRefused extends Error {}

/** Working days after `from` up to and including `to` (0 when `to` is not later). Whole weeks are counted at once: a
 * Task's due date is whatever its asker typed, so it may lie centuries back. */
export function workingDaysBetween(from: string, to: string): number {
  const days = differenceInCalendarDays(parseISO(to), parseISO(from));
  if (days <= 0) return 0;
  const weeks = Math.floor(days / 7);
  let n = weeks * 5;
  for (let d = addDays(parseISO(from), weeks * 7 + 1), end = parseISO(to); d <= end; d = addDays(d, 1)) if (!isWeekend(d)) n++;
  return n;
}

/** A span checked: real days, `from` not after `to`, at most MAX_SCHEDULE_DAYS apart, `from` at most
 * OVERDUE_DAYS_BACK days before today and `to` at most MAX_SCHEDULE_AHEAD days after it. Refuses anything else with a sentence that says what to change. */
export function checkSpan(span: { from: unknown; to: unknown }, today: string): { from: string; to: string } {
  if (!isDay(span.from) || !isDay(span.to)) throw new SpanRefused("Give from and to as days, written YYYY-MM-DD.");
  if (span.to < span.from) throw new SpanRefused("from must not be after to.");
  if (differenceInCalendarDays(parseISO(span.to), parseISO(span.from)) > MAX_SCHEDULE_DAYS) throw new SpanRefused(`from and to may be at most ${MAX_SCHEDULE_DAYS} days apart.`);
  // Nothing older than the overdue entries is ever shown; reading further back would only cost work.
  if (span.from < plusDays(today, -OVERDUE_DAYS_BACK)) throw new SpanRefused(`from may be at most ${OVERDUE_DAYS_BACK} days back.`);
  if (span.to > plusDays(today, MAX_SCHEDULE_AHEAD)) throw new SpanRefused(`to may be at most ${MAX_SCHEDULE_AHEAD} days ahead.`);
  return { from: span.from, to: span.to };
}

/** The week a day falls in, from the Workspace's first day of the week (Monday unless it says Sunday): the span a Schedule shows when none is given. */
export function weekOf(day: string, weekStart: WeekStart = 1): { from: string; to: string } {
  const from = weekStartOf(day, weekStart);
  return { from, to: plusDays(from, 6) };
}

/** Whose Schedule it is: the actor's own, or a teammate's for an Owner or Admin. Anyone else naming a person other
 * than themselves is refused, and so is a person who is not in the Workspace. */
async function whose(actor: Actor | KeyActor, personId: unknown): Promise<string> {
  if (personId === undefined || personId === null || personId === actor.personId) return actor.personId;
  if (actor.role !== "owner" && actor.role !== "admin") throw new TeammateRefused("Only Owners and Admins see a teammate's Schedule.");
  if (typeof personId !== "string" || personId.length > 200) throw new Forbidden();
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).eq("user_id", personId).maybeSingle();
  if (!data) throw new Forbidden();
  return personId;
}

/** Records an Owner's or Admin's reading of a teammate's Schedule (spec 0027): one Audit Log event per request, naming
 * whose Schedule it was, the span and the key it came through. Per request, not per entry, and only a name lookup and
 * one insert, so a program polling a teammate's Schedule costs little; its own Schedule is never recorded. */
async function auditTeammateRead(actor: Actor | KeyActor, person: string, from: string, to: string) {
  const { data } = await db().from("profiles").select("id, name").eq("id", person).maybeSingle();
  const [named] = await openNames(actor.workspaceId, data ? [data] : []);
  const key = (actor as KeyActor).key;
  await audit(actor as Actor, { kind: "schedule.read", object: { type: "person", id: person, name: (named?.name as string | undefined) ?? null }, accessKeyId: key && /^\d+$/.test(key.id) ? Number(key.id) : null, details: { from, to } });
}

type TokenFact = { id: number; metric_id: number; submitter_id: string; stand_in_id: string | null; created_at: string };
type ActionRow = { id: number; metric_id: number | null; workflow_id?: number | null; period_start: string; kind: "question" | "task"; purpose: string | null; due_date: string | null; question: string; created_at: string; asker_id: string; assignee_id: string; read_group_id: number | null; workspace_id: string };
type Ctx = { today: string; lo: string; hi: string; timeZone: string; yearStart: YearStart; workflows: Map<number, WorkflowConfig> };

/** The Workspace's today and the facts every entry is worked out from. */
async function loadContext(ws: string, now: Date) {
  const [wsRow, yearStart, { data: flows }] = await Promise.all([
    workspaceSettingsOf(ws),
    yearStartOf(ws),
    workflowConfigRows(ws),
  ]).then(async ([a, b, c]) => [a, b, { data: await openWorkflowRows(ws, c) }] as const);
  const timeZone = String(wsRow?.time_zone ?? "UTC");
  return { timeZone, weekStart: (wsRow?.week_start === 0 ? 0 : 1) as WeekStart, today: localTime(now, timeZone).day, yearStart, workflows: new Map((flows ?? []).map((w) => [w.id as number, w.config as WorkflowConfig])) };
}

/** A value due for a period: built the same for Metrics with and without a Workflow. */
function valueDue(m: Metric, start: string, date: string, ctx: Ctx, cfg: WorkflowConfig | undefined, standingInFor: ScheduleEntry["standingInFor"], forToken?: number): ScheduleEntry {
  const overdue = date < ctx.today;
  const reminds = (cfg?.steps ?? []).flatMap((s) => (s.type === "remind" ? [s.daysBefore] : []));
  return {
    kind: "value_due", date, overdue, overdueWorkingDays: overdue ? workingDaysBetween(date, ctx.today) : 0,
    metric: { id: m.id, slug: m.slug, name: m.name, period: m.period }, workflow: null, period: { start, label: periodLabel(start, m.period, ctx.yearStart) },
    actionId: null, text: null, escalation: false, standingInFor, noDueDate: !cfg, dueWorkingDays: cfg ? Math.max(0, cfg.dueWorkingDays) : null,
    remindDaysBefore: reminds.length ? Math.max(...reminds) : null, // Standing in: the path names whose Token is meant, by its number (no secret, and no identity for a Guest).
    path: `/schedule/submit/${encodeURIComponent(m.slug)}${forToken === undefined ? "" : `?for=${forToken}`}`,
  };
}

/** The periods of a Metric with a Workflow whose Due Date falls between ctx.lo and ctx.hi, ending on or after `since`. */
function periodsDue(m: Metric, cfg: WorkflowConfig, since: string, ctx: Ctx): { start: string; due: string }[] {
  const out: { start: string; due: string }[] = [];
  // A Due Date is at most 30 working days (under 45 calendar days) after its period ends; the period before that
  // cannot be due in the window.
  const first = [since, plusDays(ctx.lo, -50)].sort().at(-1)!;
  for (let p = periodStart(first, m.period, ctx.yearStart); periodEnd(p, m.period) <= ctx.hi; p = shiftPeriod(p, m.period, 1)) {
    const due = dueDate(p, m.period, cfg);
    if (periodEnd(p, m.period) >= since && due >= ctx.lo && due <= ctx.hi) out.push({ start: p, due });
  }
  return out;
}

/** Who the Workflow asks for a submitter's value on a day: their Stand-in while they are Away, else themselves. */
function askedOn(t: TokenFact, day: string, away: Map<string, { starts: string; ends: string }>): string {
  const a = away.get(t.submitter_id);
  return t.stand_in_id && a && a.starts <= day && day <= a.ends ? t.stand_in_id : t.submitter_id;
}

/** A value asked for and not yet in: the Token it came through, the Metric and its Workflow, the period and its Due Date. */
export type AskedValue = { t: TokenFact; m: Metric; cfg: WorkflowConfig | undefined; start: string; due: string };

/** Of the Tokens given, the values still due in the window, for those `wanted` says is asked on the Due Date (the
 * Submitter, or their Stand-in while they are Away). Shared by one person's Schedule and the Metrics list's chip for
 * others; it checks no Actor, so each caller fixes whose Tokens it passes in. */
async function askedValues(ws: string, all: TokenFact[], metrics: Map<number, Metric>, ctx: Ctx, wanted: (askedPerson: string, t: TokenFact, metricId: number, start: string) => boolean, members?: (t: TokenFact) => boolean): Promise<AskedValue[]> {
  // A Feed is a program: its Metrics' values are never anyone's duty (spec 0012). `members` comes from a caller whose
  // Submitters are all members of the Workspace, which a Feed never is: nothing to look up then.
  const feeds = members ? new Set<string>() : await feedIdsAmong(all.map((t) => t.submitter_id));
  const tokens = all.filter((t) => !feeds.has(t.submitter_id) && metrics.has(t.metric_id) && !metrics.get(t.metric_id)!.formula);
  if (!tokens.length) return [];
  const ids = [...new Set(tokens.map((t) => t.metric_id))];
  // Which periods are due is known without reading any value; the values are asked for only afterwards, and only for those
  // periods (not for everything back to a year before the window).
  const standingIn = [...new Set(tokens.filter((t) => t.stand_in_id && (!members || members(t))).map((t) => t.submitter_id))];
  const [{ data: awayRows }, requested] = await Promise.all([
    // Days away matter only where they can change the answer: a Token with a Stand-in and, for a caller that tells by
  // person alone (`members` says where), one whose Stand-in counts differently from the Submitter.
    standingIn.length ? db().from("away").select("user_id, starts, ends").in("user_id", standingIn) : { data: [] },
    openRequests(ws, ids, plusDays(ctx.lo, -420), ctx.today),
  ]);
  const away = new Map((awayRows ?? []).map((a) => [a.user_id as string, { starts: String(a.starts), ends: String(a.ends) }]));
  const asked = tokens.map((t) => {
    const m = metrics.get(t.metric_id)!;
    const cfg = (m as Metric & { workflow_id?: number | null }).workflow_id ? ctx.workflows.get((m as Metric & { workflow_id: number }).workflow_id) : undefined;
    // Nobody owes a value for a period that ended before the Metric, or their Token, existed, unless they were asked for it.
    const since = [m.created_at, t.created_at].map((s) => localTime(new Date(s), ctx.timeZone).day).sort().at(-1)!;
    const early = askedBefore(m, cfg, requested.get(`${m.id}:${t.submitter_id}`) ?? [], since, ctx);
    return { t, m, cfg, candidates: [...early, ...(cfg ? periodsDue(m, cfg, since, ctx) : noDueDatePeriod(m, since, ctx))].filter(({ start, due }) => wanted(askedOn(t, due, away), t, m.id, start)) };
  });
  const starts = [...new Set(asked.flatMap((a) => a.candidates.map((c) => c.start)))];
  // The dates go in as a range, not a list: hundreds of daily starts would pass the address length a hosted database
  // accepts, and the refused read would look like "no values" (allRows). Exact pairs are matched in memory below. The
  // Metric ids go in chunks of 100 for the same reason.
  const sorted = [...starts].sort();
  const idChunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const values = starts.length
    ? (
        await Promise.all(
          idChunks.map((chunk) =>
            allRows<{ metric_id: number; period_start: string }>(async (from, to) => {
              const page = await db().from("observations").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", chunk).gte("period_start", sorted[0]).lte("period_start", sorted.at(-1)!).order("id").range(from, to);
              // Fails closed: a refused read must not pass for "no values", which would show every period as due.
              if (page.error) throw new Error("The values could not be read. Try again in a moment.");
              return page;
            }),
          ),
        )
      ).flat()
    : [];
  const has = new Set(values.map((v) => `${v.metric_id}:${v.period_start}`));
  return asked.flatMap(({ t, m, cfg, candidates }) => candidates.filter(({ start }) => !has.has(`${m.id}:${start}`)).map(({ start, due }) => ({ t, m, cfg, start, due })));
}

/** What the person was asked for in someone's place who is Away today, and has not answered, as "metric:period:absent". */
async function askedInPlace(ws: string, person: string, absent: string[], today: string): Promise<Set<string>> {
  if (!absent.length) return new Set();
  const [{ data: away, error }, rows] = await Promise.all([
    db().from("away").select("user_id").in("user_id", absent).lte("starts", today).gte("ends", today),
    allRows<{ metric_id: number; period_start: string; stands_in_for: string }>(async (a, b) => mustRead(db().from("prompts").select("metric_id, period_start, stands_in_for").eq("workspace_id", ws).eq("submitter_id", person).not("stands_in_for", "is", null).is("answered_at", null).order("id").range(a, b), "Your Schedule could not be read.")),
  ]);
  if (error) throw new Error("Your Schedule could not be read.", { cause: error });
  const out = new Set((away ?? []).map((a) => a.user_id as string));
  return new Set(rows.filter((r) => out.has(r.stands_in_for)).map((r) => `${r.metric_id}:${r.period_start}:${r.stands_in_for}`));
}

/** The values the person must submit: their own Tokens' Metrics, those they stand in for on the Due Date, and those they
 * were asked for in the place of someone who is Away today (a value overdue from before the Away days, ticket #3652). */
async function valuesDue(ws: string, person: string, metrics: Map<number, Metric>, ctx: Ctx, guest = false): Promise<ScheduleEntry[]> {
  const held = (await tokenFacts(ws)).filter((t) => !t.stands_in_for);
  const own = held.filter((t) => t.submitter_id === person);
  const standIn = held.filter((t) => t.stand_in_id === person);
  const inPlace = await askedInPlace(ws, person, [...new Set(standIn.map((t) => t.submitter_id))], ctx.today);
  const due = await askedValues(ws, [...own, ...standIn], metrics, ctx, (who, t, metricId, start) => who === person || (t.stand_in_id === person && inPlace.has(`${metricId}:${start}:${t.submitter_id}`)));
  if (!due.length) return [];
  const others = [...new Set(due.filter(({ t }) => t.submitter_id !== person).map(({ t }) => t.submitter_id))];
  const { data: names } = others.length ? await db().from("profiles").select("id, name").in("id", others) : { data: [] as { id: string; name: string }[] };
  const nameOf = new Map((await openNames(ws, names)).map((p) => [p.id as string, p.name as string]));
  const out = new Map<string, ScheduleEntry>();
  for (const { t, m, cfg, start, due: date } of due) {
    const key = `${m.id}:${start}`;
    const mineToo = out.get(key);
    // Their own Token wins over standing in for someone else for the same value.
    if (mineToo && !mineToo.standingInFor) continue;
    // A Guest does not see who else is in the Workspace (peopleFor): they stand in for "a colleague", unnamed.
    const standingInFor = t.submitter_id === person ? null : guest ? { id: "", name: "a colleague" } : { id: t.submitter_id, name: nameOf.get(t.submitter_id) ?? "a colleague" };
    out.set(key, valueDue(m, start, date, ctx, cfg, standingInFor, standingInFor ? t.id : undefined));
  }
  return [...out.values()];
}

/** For the Metrics list (spec 0080, #1764): per Metric, the earliest day a value is due or late from somebody OTHER than
 * the actor, within the 90 days back and `daysAhead` days ahead of today, with the first name of who owes that earliest
 * one and how many more people owe one (`more`). One read for all Metrics. Naming them shows nothing new: whoever is told
 * here sees the Metric, whose page lists who submits it; the name comes through `peopleFor`, and is null ("another
 * person") where that does not give it. Only the first name and a number leave, never an id. Only an Owner or Admin (every Metric they see) or a Metric Owner (their own
 * Metrics) is told; a Guest, a key and a Feed get nothing. Archived and calculated Metrics ask for nothing, and people
 * who are no longer in the Workspace owe nothing. `now` is for tests. */
export async function othersValuesDue(actor: Actor, daysAhead: number, now = new Date(), shared?: { all: Metric[]; seen: Set<number> }): Promise<Map<number, OthersDue>> {
  const out = new Map<number, OthersDue>();
  const { asked, today } = await othersAsked(actor, daysAhead, now, "list", shared);
  if (!asked.length) return out;
  const names = new Map((await peopleFor(actor)).map((p) => [p.id, firstName(p.name)]));
  // Per Metric, each person's earliest Due Date.
  const byMetric = new Map<number, Map<string, string>>();
  for (const { m, t, due } of asked) {
    const people = byMetric.get(m.id) ?? byMetric.set(m.id, new Map()).get(m.id)!;
    const had = people.get(t.submitter_id);
    if (!had || due < had) people.set(t.submitter_id, due);
  }
  for (const [id, people] of byMetric) {
    const [[who, date]] = [...people].sort(([a, x], [b, y]) => x.localeCompare(y) || (names.get(a) ?? "").localeCompare(names.get(b) ?? ""));
    out.set(id, { date, late: date < today, who: names.get(who) || null, more: people.size - 1 });
  }
  return out;
}

/** A value of one Metric that others owe: the earliest day, whether it has passed, who owes that one and how many more do. */
export type OthersDue = { date: string; late: boolean; who: string | null; more: number };

/** What Home's "Stuck with others" shows (spec 0080, #1678): values of Metrics the actor is Metric Owner of that somebody
 * else is asked for and is late with or owes today, with who and the Due Date. Only an Owner or Admin gets anything, and
 * only for Metrics they own themselves (a Member, a Guest, a key and a Feed get nothing). People who left owe nothing.
 * Internal to the core; `now` is for tests. */
export async function othersOwedOnMyMetrics(actor: Actor, now = new Date()): Promise<{ today: string; owed: { metricId: number; metricName: string; submitterId: string; start: string; due: string }[] }> {
  const { asked, today } = await othersAsked(actor, 1, now, "owned-admin");
  return { today, owed: asked.filter(({ due }) => due <= today).map(({ m, t, start, due }) => ({ metricId: m.id, metricName: m.name, submitterId: t.submitter_id, start, due })) };
}

/** The values others are asked for, within the 90 days back and `daysAhead` ahead; `scope` says whose Metrics: "list" every
 * Metric an Owner or Admin sees and a Metric Owner's own (the Metrics list's chip), "owned-admin" only those an Owner or
 * Admin is Metric Owner of (Stuck with others). Nobody is read for who may not see this: a Guest, a key and a Feed get nothing. */
async function othersAsked(actor: Actor, daysAhead: number, now: Date, scope: "list" | "owned-admin", shared?: { all: Metric[]; seen: Set<number> }): Promise<{ asked: AskedValue[]; today: string }> {
  // A whole number of days from 1 to 60: an exported function must not be handed a window that reads far more than the Schedule does.
  daysAhead = Number.isFinite(daysAhead) ? Math.min(60, Math.max(1, Math.trunc(daysAhead))) : 1;
  const base = await loadContext(actor.workspaceId, now);
  const none = { asked: [] as AskedValue[], today: base.today };
  if ((actor as { feed?: boolean }).feed || (actor as { key?: unknown }).key || typeof actor.personId !== "string") return none;
  if (scope === "owned-admin" ? actor.role !== "owner" && actor.role !== "admin" : actor.role !== "owner" && actor.role !== "admin" && actor.role !== "member") return none;
  const ws = actor.workspaceId;
  const all = shared?.all ?? (await getOrdinaryMetrics(ws, { submits: actor.personId, owns: actor.personId }));
  const seen = shared?.seen ?? (await visibleMetricIds(ws, actor.personId, all));
  const mine = (m: Metric) => (scope === "list" && (actor.role === "owner" || actor.role === "admin")) || m.owner_id === actor.personId;
  const metrics = new Map(all.filter((m) => !isArchived(m) && seen.has(m.id) && mine(m)).map((m) => [m.id, m]));
  if (!metrics.size) return none;
  const { asked } = await askedOnMetrics(ws, metrics, daysAhead, now, (who) => who !== actor.personId, base);
  return { asked, today: base.today };
}

/** When each of these Metrics' value for one period is due: by its Workflow, else the first working day after the period
 * ends, as a Schedule dates it. A date only; it reads no value and checks no Actor, so the caller fixes which Metrics. */
export async function dueDays(ws: string, metrics: readonly Metric[], start: string, now = new Date()): Promise<Map<number, string>> {
  const { due } = await dueDateLookup(ws, now);
  return new Map(metrics.map((m) => [m.id, due(m, start)]));
}

/** The same rule for many periods after one read: the Workspace's day and year, and the due day of a Metric's period. It reads no value and checks no Actor. */
export async function dueDateLookup(ws: string, now = new Date()): Promise<{ today: string; yearStart: YearStart; due: (m: Metric, start: string) => string }> {
  const ctx = await loadContext(ws, now);
  return {
    today: ctx.today,
    yearStart: ctx.yearStart,
    due: (m, start) => {
      const workflowId = (m as Metric & { workflow_id?: number | null }).workflow_id;
      const cfg = workflowId ? ctx.workflows.get(workflowId) : undefined;
      return cfg ? dueDate(start, m.period, cfg) : addWorkingDays(periodEnd(start, m.period), 1);
    },
  };
}

/** The values asked for and not yet in on these Metrics, within the 90 days back and `daysAhead` ahead (1 to 60), by who owes them and the Due Date. It checks no Actor: the
 * caller fixes which Metrics may be read and whom they may be told about. People who left owe nothing, and a Feed, a calculated or an Archived Metric asks for nothing. `wanted`
 * narrows whose values count. Internal to the core. */
export async function askedOnMetrics(ws: string, metrics: Map<number, Metric>, daysAhead: number, now: Date, wanted: (who: string) => boolean = () => true, loaded?: Awaited<ReturnType<typeof loadContext>>): Promise<{ asked: AskedValue[]; today: string }> {
  daysAhead = Number.isFinite(daysAhead) ? Math.min(60, Math.max(1, Math.trunc(daysAhead))) : 1;
  const base = loaded ?? (await loadContext(ws, now));
  if (!metrics.size) return { asked: [], today: base.today };
  const ctx: Ctx = { ...base, lo: plusDays(base.today, -OVERDUE_DAYS_BACK), hi: plusDays(base.today, daysAhead - 1) };
  // The Workspace's Tokens, kept for the render like its members.
  const tokens = (await tokenFacts(ws)).filter((t) => !t.stands_in_for && metrics.has(t.metric_id));
  // Every member, read in pages and kept for the render: a page that draws Sections has asked for them already.
  const members = await memberRows(ws);
  const current = new Set(members.map((r) => r.user_id));
  const counts = (who: string) => wanted(who) && current.has(who);
  const asked = await askedValues(ws, tokens.filter((t) => current.has(t.submitter_id)), metrics, ctx, counts, (t) => counts(t.submitter_id) !== counts(t.stand_in_id!));
  return { asked, today: ctx.today };
}

/** A Metric without a Workflow has no Due Date: only its latest ended period, when it has no value, is due, on the
 * first working day after it ends, so a daily Metric nobody fills in does not flood the Schedule. */
function noDueDatePeriod(m: Metric, since: string, ctx: Ctx): { start: string; due: string }[] {
  const start = workingPeriod(ctx.today, m.period, ctx.yearStart);
  if (periodEnd(start, m.period) < since) return [];
  const due = addWorkingDays(periodEnd(start, m.period), 1);
  return due >= ctx.lo && due <= ctx.hi ? [{ start, due }] : [];
}

/** The periods Ziffr asked for and has no answer to, by Metric and by the Submitter whose value it is (the one stood in
 * for, where a Stand-in was asked). Only the first days of the periods are read. */
async function openRequests(ws: string, metricIds: number[], from: string, today: string): Promise<Map<string, string[]>> {
  const rows = await allRows<{ metric_id: number; submitter_id: string; stands_in_for: string | null; period_start: string }>((a, b) => db().from("prompts").select("metric_id, submitter_id, stands_in_for, period_start").eq("workspace_id", ws).in("metric_id", metricIds).is("answered_at", null).gte("period_start", from).lt("period_start", today).is("update_request_id", null).order("id").range(a, b));
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const key = `${r.metric_id}:${r.stands_in_for ?? r.submitter_id}`;
    out.set(key, [...(out.get(key) ?? []), String(r.period_start)]);
  }
  return out;
}

/** Of the periods asked for, those that ended before `since` and are due between ctx.lo and ctx.hi: a Workflow asks for
 * the period that ended last, also of a Metric made after it ended. Without a Workflow only the latest ended one. */
function askedBefore(m: Metric, cfg: WorkflowConfig | undefined, asked: string[], since: string, ctx: Ctx): { start: string; due: string }[] {
  const latest = workingPeriod(ctx.today, m.period, ctx.yearStart);
  return [...new Set(asked)].sort().flatMap((start) => {
    if (!isPeriodStart(start, m.period, ctx.yearStart) || periodEnd(start, m.period) >= since || (!cfg && start !== latest)) return [];
    const due = cfg ? dueDate(start, m.period, cfg) : addWorkingDays(periodEnd(start, m.period), 1);
    return due >= ctx.lo && due <= ctx.hi ? [{ start, due }] : [];
  });
}

/** Whether a Schedule still reaches a period that was asked for: a Due Date at most OVERDUE_DAYS_BACK days ago or,
 * without a Workflow, no earlier than the latest period that ended. Internal to the core; `now` is for tests. */
export async function scheduleReach(ws: string, now = new Date()): Promise<(m: Metric, start: string) => boolean> {
  const ctx = await loadContext(ws, now);
  const oldestDue = plusDays(ctx.today, -OVERDUE_DAYS_BACK);
  return (m, start) => {
    const workflowId = (m as Metric & { workflow_id?: number | null }).workflow_id;
    const cfg = workflowId ? ctx.workflows.get(workflowId) : undefined;
    return cfg ? dueDate(start, m.period, cfg) >= oldestDue : start >= workingPeriod(ctx.today, m.period, ctx.yearStart);
  };
}

/** Of some periods of one Metric that were asked for, those whose value is still due as a Schedule means it, in the
 * order given: no value is in (one sent back at Approval is in), and the Schedule still reaches the period
 * (scheduleReach). A request is a record of its own, so a period that ended before the Metric or the Token existed
 * counts. Internal to the core: it checks no Actor and returns no value. `now` is for tests. */
export async function periodsStillDue(ws: string, m: Metric, starts: string[], now = new Date()): Promise<string[]> {
  if (!starts.length) return [];
  const reaches = await scheduleReach(ws, now);
  const reached = starts.filter((s) => reaches(m, s));
  if (!reached.length) return [];
  const values = await allRows<{ period_start: string }>(async (from, to) => {
    const page = await db().from("observations").select("period_start").eq("workspace_id", ws).eq("metric_id", m.id).in("period_start", reached).order("id").range(from, to);
    // Fails closed: a period whose values cannot be read is never offered as one without a value.
    if (page.error) throw new Error("The values could not be read. Try again in a moment.");
    return page;
  });
  const has = new Set(values.map((v) => v.period_start));
  return reached.filter((s) => !has.has(s));
}

/** The open Approvals, Tasks and Questions assigned to the person. `metrics` are the Metrics their Actions may be
 * about: being the Assignee is enough to have one (as on the Actions page), even on a Metric they do not see. */
async function actionEntries(ws: string, person: string, metrics: Map<number, Metric>, ctx: Ctx, readable: (a: ActionRow) => boolean): Promise<ScheduleEntry[]> {
  const rows = await openRows("actions", ws, await allRows<ActionRow>((from, to) => db().from("actions").select("id, metric_id, workflow_id, period_start, kind, purpose, due_date, question, created_at, asker_id, assignee_id, previous_assignee_id, read_group_id, workspace_id").eq("workspace_id", ws).eq("assignee_id", person).eq("status", "open").order("id").range(from, to)));
  const out: ScheduleEntry[] = [];
  const about = await checklistAbout(ws, rows);
  for (const a of rows) {
    // A Checklist Task has no Metric: it is about its Workflow and period, dated by its Due Date (spec 0045).
    if (a.metric_id === null) {
      const w = about(a.workflow_id, a.period_start);
      if (!w.workflow) continue;
      const date = a.due_date ? String(a.due_date).slice(0, 10) : null;
      const overdue = date !== null && date < ctx.today;
      out.push({
        kind: "task", date, overdue, overdueWorkingDays: overdue ? workingDaysBetween(date!, ctx.today) : 0,
        metric: null, workflow: w.workflow, period: { start: a.period_start, label: w.period },
        actionId: a.id, text: readable(a) ? (a.question ?? "").slice(0, 300) : null, escalation: false, standingInFor: null, noDueDate: false,
        dueWorkingDays: null, remindDaysBefore: null, path: `/actions/${a.id}`,
      });
      continue;
    }
    const m = metrics.get(a.metric_id);
    if (!m) continue;
    const cfg = (m as Metric & { workflow_id?: number | null }).workflow_id ? ctx.workflows.get((m as Metric & { workflow_id: number }).workflow_id) : undefined;
    const due = cfg ? dueDate(a.period_start, m.period, cfg) : null;
    const approval = a.purpose === "approval";
    const escalation = a.purpose === "escalation" && a.kind === "question";
    let date: string | null;
    let overdueFrom: string | null;
    if (approval) {
      // Dated the day it was asked, overdue from the day after its period's Due Date.
      date = localTime(new Date(a.created_at), ctx.timeZone).day;
      overdueFrom = due;
    } else if (escalation) {
      date = due;
      overdueFrom = due;
    } else if (a.kind === "task") {
      date = a.due_date ? String(a.due_date).slice(0, 10) : null;
      overdueFrom = date;
    } else {
      // Every other Question is undated: it is not a duty with a day.
      date = null;
      overdueFrom = null;
    }
    const overdue = overdueFrom !== null && overdueFrom < ctx.today;
    out.push({
      kind: approval ? "approval" : a.kind === "task" ? "task" : "question",
      date, overdue, overdueWorkingDays: overdue ? workingDaysBetween(overdueFrom!, ctx.today) : 0,
      metric: { id: m.id, slug: m.slug, name: m.name, period: m.period }, workflow: null, period: { start: a.period_start, label: periodLabel(a.period_start, m.period, ctx.yearStart) },
      actionId: a.id, text: approval || !readable(a) ? null : (a.question ?? "").slice(0, 300), escalation, standingInFor: null, noDueDate: false,
      dueWorkingDays: cfg ? Math.max(0, cfg.dueWorkingDays) : null, remindDaysBefore: null, path: `/actions/${a.id}`,
    });
  }
  return out;
}

/** An entry in a few words, the same on the My schedule page and in a calendar: "Revenue for October 2026 due",
 * "Approve: Cost for October 2026", "Task: Renegotiate the shipping rate". */
export function entryTitle(e: ScheduleEntry): string {
  // A Checklist Task is about its Workflow and period where a Metric's name would be.
  const about = `${e.metric?.name ?? e.workflow?.name ?? "A Workflow"} for ${e.period.label}`;
  if (e.kind === "value_due") return `${about} due`;
  if (e.kind === "approval") return `Approve: ${about}`;
  return `${e.kind === "task" ? "Task" : "Question"}: ${e.text ?? about}`;
}

const byKindAndName = (a: ScheduleEntry, b: ScheduleEntry) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.metric?.name ?? a.workflow?.name ?? "").localeCompare(b.metric?.name ?? b.workflow?.name ?? "") || a.period.start.localeCompare(b.period.start) || (a.actionId ?? 0) - (b.actionId ?? 0);

/** A person's Schedule in the actor's Workspace from `from` to `to` (days, both included, at most 90 days apart, `to`
 * at most 366 days ahead), with every overdue entry of the last 90 days whatever the span. The actor's own by default;
 * an Owner or Admin may name a teammate with `personId`, and then sees only entries about Metrics both may see, and no
 * words of an Action whose Thread they may not read. Needs "metrics:read" from a key. "Today" is the Workspace's.
 * `now` is the instant taken as now, for tests. */
export async function schedule(actor: Actor | KeyActor, span: { from?: unknown; to?: unknown; personId?: unknown } = {}, now = new Date()): Promise<Schedule> {
  // A Feed Key is nobody and has no Schedule; its actor has no person.
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  assertScope(actor, "metrics:read");
  const person = await whose(actor, span.personId);
  // The look-back is the person's own choice (ticket #518) and shapes only their own view: an Owner or Admin reading a
  // teammate's Schedule sees everything overdue, so nobody hides work from them by choosing a short one.
  const [base, lookBack] = await Promise.all([loadContext(actor.workspaceId, now), person === actor.personId ? effectiveLimit("overdueDaysBack", actor.workspaceId, person) : OVERDUE_DAYS_BACK]);
  const week = weekOf(base.today, base.weekStart);
  const { from, to } = checkSpan({ from: span.from ?? week.from, to: span.to ?? week.to }, base.today);
  const entries = await entriesOf(actor, person, base, from, to, lookBack);
  if (person !== actor.personId) await auditTeammateRead(actor, person, from, to);
  const overdue = entries.filter((e) => e.overdue && e.date !== null && e.date >= plusDays(base.today, -lookBack))
    .sort((a, b) => b.overdueWorkingDays - a.overdueWorkingDays || a.date!.localeCompare(b.date!) || byKindAndName(a, b));
  const byDay = new Map<string, ScheduleEntry[]>();
  for (const e of entries) if (!e.overdue && e.date !== null && e.date >= from && e.date <= to) (byDay.get(e.date) ?? byDay.set(e.date, []).get(e.date)!).push(e);
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, entries: list.sort(byKindAndName) }));
  const undated = entries.filter((e) => e.date === null).sort(byKindAndName);
  return { today: base.today, personId: person, overdue, days, undated };
}

/** Every entry of a person's Schedule dated from the overdue limit (or `from`, if earlier) to `to`, and the undated,
 * after the visibility checks. The span is checked by the caller. */
async function entriesOf(actor: Actor | KeyActor, person: string, base: Awaited<ReturnType<typeof loadContext>>, from: string, to: string, lookBack: number = OVERDUE_DAYS_BACK): Promise<ScheduleEntry[]> {
  const ws = actor.workspaceId;
  const lo = [from, plusDays(base.today, -lookBack)].sort()[0];
  const hi = [to, base.today].sort().at(-1)!;
  const ctx: Ctx = { ...base, lo, hi };
  // Hierarchy cells come where the person submits to them, stands in for them, or has an open Action on them: an
  // Approval or a Task is a duty of its Assignee whether or not they send the cell's values.
  const assigned = await allRows<{ metric_id: number }>((from, to) =>
    mustRead(db().from("actions").select("metric_id").eq("workspace_id", ws).eq("assignee_id", person).eq("status", "open").not("metric_id", "is", null).order("id").range(from, to), "Your Schedule could not be read."));
  const all = await getOrdinaryMetrics(ws, { submits: person, ids: assigned.map((a) => a.metric_id) });
  // Only Metrics the person may see now; for a teammate's, only those the asking Owner or Admin may see too.
  const seen = await visibleMetricIds(ws, person, all);
  const asker = person === actor.personId ? seen : await visibleMetricIds(ws, actor.personId, all);
  // An archived Metric asks for nothing (GLOSSARY: Archived Metric): no value due, reminder or Escalation, so it is left out here.
  const metrics = new Map(all.filter((m) => !isArchived(m) && seen.has(m.id) && asker.has(m.id)).map((m) => [m.id, m]));
  // An Action the person is assigned shows even on a Metric they do not see, such as an Approval of one never shared
  // with them (ticket 323): they may read it as its Assignee. For a teammate's, the asker must see the Metric still.
  const onActions = new Map(all.filter((m) => person === actor.personId || asker.has(m.id)).map((m) => [m.id, m]));
  let readable: (a: ActionRow) => boolean = () => true;
  if (person !== actor.personId) {
    const groups = await getGroups(ws);
    const can = threadReader(actor.personId, groups, (id) => all.find((m) => m.id === id)?.owner_id, ws, asker, actor.role);
    readable = (a) => can(a);
  }
  const [due, ones] = await Promise.all([valuesDue(ws, person, metrics, ctx, actor.role === "guest"), actionEntries(ws, person, onActions, ctx, readable)]);
  const entries = [...due, ...ones];
  // The button on an Escalation is offered only where the core would let this person fill in (never a Guest or a key, and only in their own Schedule).
  // An offer that still waits (before the Due Date, the submitter not Away) is none yet.
  if (person === actor.personId && !("key" in actor && actor.key)) await Promise.all(entries.map(async (e) => {
    if (e.escalation && e.metric) e.mayFillIn = (await fillInOffer(actor as Actor, e.metric.id, e.period.start))?.people.some((p) => p.wait === null) ?? false;
  }));
  return entries;
}

/** How far back a Calendar Link's events reach, in days: the most; a person may choose fewer (limits.ts). */
export const CALENDAR_DAYS_BACK = 30;
/** How far ahead a Calendar Link's events reach, in days: the most; a person may choose fewer (limits.ts). */
export const CALENDAR_DAYS_AHEAD = 90;

/** The dated entries a Calendar Link shows: the person's own, from their days back (30 at most) to their days ahead (90 at most), overdue ones on
 * their own date, in date order. Undated Tasks and Questions are never in a calendar. Only for the person themselves:
 * the caller has checked the link and that they still belong to the Workspace. */
export async function calendarEntries(actor: Actor, now = new Date()): Promise<{ today: string; timeZone: string; entries: ScheduleEntry[] }> {
  const base = await loadContext(actor.workspaceId, now);
  const [back, ahead, lookBack] = await Promise.all([effectiveLimit("calendarDaysBack", actor.workspaceId, actor.personId), effectiveLimit("calendarDaysAhead", actor.workspaceId, actor.personId), effectiveLimit("overdueDaysBack", actor.workspaceId, actor.personId)]);
  const from = plusDays(base.today, -back);
  const to = plusDays(base.today, ahead);
  const entries = (await entriesOf(actor, actor.personId, base, from, to, lookBack)).filter((e) => e.date !== null && e.date >= from && e.date <= to)
    .sort((a, b) => a.date!.localeCompare(b.date!) || byKindAndName(a, b));
  return { today: base.today, timeZone: base.timeZone, entries };
}

/** Where a value due of the Schedule is entered: the person's own form link for the Metric (their Token, or their
 * Stand-in's Token while it counts), or null when they have none. The link holds the Token's code, a credential, so it
 * is only ever given to the Token's own person, signed in, and never written into the Schedule itself. */
export async function ownFormCode(actor: Actor, slug: unknown, forToken?: unknown): Promise<string | null> {
  if (actor.key || typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) return null;
  const { data: m } = await db().from("metrics").select("id, formula").eq("workspace_id", actor.workspaceId).eq("slug", slug).maybeSingle();
  if (!m || m.formula) return null;
  const { data: tokens } = await db().from("tokens").select("id, code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", actor.workspaceId).eq("metric_id", m.id);
  const all = tokens ?? [];
  const today = localTime(new Date(), (await workspaceClock(actor)).timeZone).day;
  if (forToken === undefined || forToken === null || forToken === "") return (usableToken(all, actor.personId, today)?.code as string | undefined) ?? null;
  // Standing in: only the actor's own valid Stand-in Token for that person, never their own form; the number comes from the browser.
  const absent = all.find((t) => t.id === Number(forToken) && !t.stands_in_for)?.submitter_id;
  const theirs = absent === undefined ? undefined : all.find((t) => t.submitter_id === actor.personId && t.stands_in_for === absent && tokenValid(t, all, today));
  return (theirs?.code as string | undefined) ?? null;
}

/** `ownFormCode` for several Metrics in two reads (Home's "Give it" rows): slug to the signed-in person's own code.
 * Same rule and audience as `ownFormCode`: only this person's Tokens, never a key's, never a formula Metric's. */
export async function ownFormCodes(actor: Actor, slugs: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(slugs.filter((s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{0,99}$/.test(s)))].slice(0, 50);
  if (actor.key || !wanted.length) return out;
  const { data: ms } = await db().from("metrics").select("id, slug, formula").eq("workspace_id", actor.workspaceId).in("slug", wanted);
  const metrics = (ms ?? []).filter((m) => !m.formula);
  if (!metrics.length) return out;
  const { data: tokens } = await db().from("tokens").select("code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", actor.workspaceId).in("metric_id", metrics.map((m) => m.id));
  const today = localTime(new Date(), (await workspaceClock(actor)).timeZone).day;
  for (const m of metrics) {
    const all = (tokens ?? []).filter((t) => t.metric_id === m.id);
    const usable = usableToken(all, actor.personId, today);
    if (usable?.code) out.set(m.slug as string, usable.code as string);
  }
  return out;
}
