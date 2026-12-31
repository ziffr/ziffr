// The status list of one Dashboard (GLOSSARY: Dashboard status): for every Metric on it that the person may see, how
// its numbers stand right now. Visibility first: Metrics are filtered before anything else is read about them, so a
// hidden one is neither named nor counted. It reads in a fixed number of queries, however many Metrics there are.
// It gives no value, only states, dates and counts.
import { ADDRESS_WAITING, feedTimings, UNCHECKED_TIMING } from "./feed-frequency";
import { allSeriesFor, readableActions, visibleMetricIds } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { offeredTiles } from "./offered-dashboards";
import { groupOf } from "./overdue-board-rules";
import { dashboardWidgets } from "./page-data";
import { askedAgain } from "./period-still-asked";
import { JANUARY, periodLabel, shiftPeriod } from "./periods";
import { askedOnMetrics, dueDateLookup } from "./schedule";
import { canBeLate } from "./section-late";
import { openRows } from "./sealed-columns";
import { widgetMetricIds } from "./widget-metrics";
import { workingPeriod } from "./workflow-rules";
import { allRows, getOrdinaryMetrics, getRecentObservations, mustRead } from "./workspace-data";

/** How one Metric stands, in the order that wants attention first. */
export const STATUS_KINDS = ["late", "missing", "approval", "not_due", "so_far", "none", "in", "archived"] as const;
/** One of `STATUS_KINDS`. */
export type StatusKind = (typeof STATUS_KINDS)[number];

/** One Metric of the list. */
export type StatusRow = {
  /** Null for an Offered Metric (another Workspace's), which has no quick look here. */
  slug: string | null;
  name: string;
  /** The name of the latest value's period; null without a value. */
  period: string | null;
  /** When that value was last written (ISO); null where Ziffr did not write one (calculated, offered). */
  updatedAt: string | null;
  kind: StatusKind;
  /** The state in words, so it never rests on colour. */
  words: string;
  /** The next Due Date as a day label; null without a Workflow. */
  nextDue: string | null;
  /** Open Questions, open Tasks and Threads with a reply, of those this person may read. */
  questions: number;
  tasks: number;
  threads: number;
  /** For Owners and Admins: why a Feed of this Metric runs too rarely, and Feeds whose timing is not checked (spec 0149). */
  feedWarnings?: string[];
  feedNotes?: string[];
};

/** Where `n` days before the day `day` falls (yyyy-mm-dd). */
const daysBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** The rows of a Dashboard's status list, the ones needing attention first. Refused, as the Dashboard is, for a person
 * who may not open it. */
export async function dashboardStatus(actor: Actor, dashboardId: number, now = new Date()): Promise<StatusRow[]> {
  const ws = actor.workspaceId;
  const widgets = await dashboardWidgets(actor, dashboardId);
  const placed = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)))].filter(Number.isInteger);
  if (!placed.length) return [];
  const [own, offered] = await Promise.all([getOrdinaryMetrics(ws, { ids: placed }), offeredTiles(actor, placed, actor.role === "guest" ? "beyond" : "member")]);
  const sees = await visibleMetricIds(ws, actor.personId, own);
  const metrics = own.filter((m) => placed.includes(m.id) && sees.has(m.id));
  const offeredRows: StatusRow[] = Object.values(offered ?? {}).flatMap((tile) => {
    if (tile.state !== "available") return [];
    const last = tile.metric.series.at(-1);
    return [{ slug: null, name: tile.metric.name, period: last ? periodLabel(last.period, tile.metric.period, JANUARY, true) : null, updatedAt: null, kind: last ? "in" : "none", words: last ? "In, from another Workspace" : "No value yet, from another Workspace", nextDue: null, questions: 0, tasks: 0, threads: 0 }];
  });
  if (!metrics.length) return sortRows(offeredRows);
  const ids = metrics.map((m) => m.id);

  const dates = await dueDateLookup(ws, now);
  const late = metrics.filter(canBeLate);
  const [data, observations, states, asked, actions] = await Promise.all([
    allSeriesFor(actor, { ids, points: 12 }),
    // A Guest is told nothing of a period nobody has vouched for.
    // As far back as the series, so the shown latest period's value is among them when newer ones still wait.
    getRecentObservations(ws, 12, ids, { withHeld: actor.role !== "guest" }),
    allRows<{ metric_id: number; period_start: string; state: string; so_far: boolean; rejected: boolean; unapproved: boolean; note: string | null }>((from, to) =>
      mustRead(db().from("period_states").select("metric_id, period_start, state, so_far, rejected, unapproved, note").eq("workspace_id", ws).in("metric_id", ids).in("state", ["approval", "submitted"])
        .gte("period_start", daysBefore(dates.today, 800)).order("metric_id").order("period_start").range(from, to), "The status list did not load.")).then((rows) => openRows("period_states", ws, rows)),
    askedOnMetrics(ws, new Map(late.map((m) => [m.id, m])), 1, now),
    readableActions(ws, actor.personId),
  ]);

  // SECURITY: only those who manage Feeds, and only about the Metrics they see here.
  const timing = !actor.key && (actor.role === "owner" || actor.role === "admin") ? await timingOf(actor, ids) : new Map<number, { feedWarnings: string[]; feedNotes: string[] }>();
  const mine = actions.filter((a) => a.metric_id !== null && sees.has(a.metric_id));
  const talked = await threadsWithReplies(ws, mine.map((a) => a.id));
  // The earliest Due Date a value of each Metric is past (the Section's rule, section-late.ts).
  const lateSince = new Map<number, string>();
  for (const a of asked.asked) if (groupOf(a.due, asked.today) === "overdue" && !(lateSince.get(a.m.id)! <= a.due)) lateSince.set(a.m.id, a.due);
  // When the value of each period was written, one per period (the latest).
  const written = new Map(observations.map((o) => [`${o.metric_id} ${o.period_start}`, o.created_at]));

  const day = (d: string) => periodLabel(d, "day", dates.yearStart, true);
  const rows = metrics.map((m): StatusRow => {
    const points = (data.series[m.slug] ?? []).filter((p) => !p.forecast);
    const latest = points.at(-1)?.period;
    // A Guest gets no words from a period nobody has vouched for (waiting for Approval or sent back).
    const its = states.filter((s) => s.metric_id === m.id && !(actor.role === "guest" && (s.state === "approval" || s.rejected || s.unapproved)));
    const ended = workingPeriod(dates.today, m.period, dates.yearStart);
    const next = shiftPeriod(ended, m.period, 1);
    const askedFor = !m.formula && !m.total && m.kind !== "rating";
    // The ended period is open until it has a value that was not sent back.
    const sentBack = askedAgain(its.find((s) => s.period_start === ended) ?? null);
    const open = !latest || latest < ended || sentBack;
    const soFar = its.some((s) => s.period_start === latest && s.state === "submitted" && s.so_far);
    const since = lateSince.get(m.id);
    let kind: StatusKind;
    let words: string;
    if (m.archived_at) [kind, words] = ["archived", "Archived"];
    else if (since) [kind, words] = ["late", `Late since ${day(since)}`];
    else if (its.some((s) => s.state === "approval")) [kind, words] = ["approval", "Waiting for Approval"];
    else if (sentBack) [kind, words] = ["missing", `Missing for ${periodLabel(ended, m.period, dates.yearStart, true)}, sent back`];
    else if (askedFor && open && canBeLate(m) && dates.due(m, ended) >= dates.today) [kind, words] = ["not_due", `Not due yet for ${periodLabel(ended, m.period, dates.yearStart, true)}`];
    else if (askedFor && open && latest) [kind, words] = ["missing", `Missing for ${periodLabel(ended, m.period, dates.yearStart, true)}`];
    else if (soFar) [kind, words] = ["so_far", "So far"];
    else if (latest) [kind, words] = ["in", "In"];
    else if (askedFor && canBeLate(m)) [kind, words] = ["missing", "Missing, no value yet"];
    else [kind, words] = ["none", "No value yet"];
    const nextDue = canBeLate(m) ? day(open && dates.due(m, ended) >= dates.today ? dates.due(m, ended) : dates.due(m, next)) : null;
    const about = mine.filter((a) => a.metric_id === m.id);
    return {
      slug: m.slug,
      name: m.name,
      period: latest ? periodLabel(latest, m.period, dates.yearStart, true) : null,
      updatedAt: latest ? (written.get(`${m.id} ${latest}`) ?? null) : null,
      kind,
      words,
      nextDue,
      questions: about.filter((a) => a.kind === "question" && a.status !== "closed").length,
      tasks: about.filter((a) => a.kind === "task" && a.status !== "closed" && a.purpose !== "approval").length,
      threads: about.filter((a) => talked.has(a.id)).length,
      ...timing.get(m.id),
    };
  });
  return sortRows([...rows, ...offeredRows]);
}

/** What to say about the Feeds of these Metrics, by Metric id. */
async function timingOf(actor: Actor, ids: number[]): Promise<Map<number, { feedWarnings: string[]; feedNotes: string[] }>> {
  const { data: tokens } = await mustRead(db().from("tokens").select("submitter_id, metric_id").eq("workspace_id", actor.workspaceId).in("metric_id", ids).is("stands_in_for", null), "The status list did not load.");
  const senders = [...new Set((tokens ?? []).map((t) => String(t.submitter_id)))];
  const out = new Map<number, { feedWarnings: string[]; feedNotes: string[] }>();
  // Senders that are no Feed have no row in `feeds`, so nothing is said about them.
  const timings = await feedTimings(actor, senders, new Set(ids));
  const of = (id: number) => out.get(id) ?? out.set(id, { feedWarnings: [], feedNotes: [] }).get(id)!;
  for (const [feedId, t] of Object.entries(timings)) {
    for (const w of t.warnings) of(w.metricId).feedWarnings.push(w.words);
    if (t.addressWaiting) for (const x of tokens ?? []) if (String(x.submitter_id) === feedId) of(Number(x.metric_id)).feedNotes.push(ADDRESS_WAITING);
    if (t.unchecked) for (const x of tokens ?? []) if (String(x.submitter_id) === feedId) of(Number(x.metric_id)).feedNotes.push(UNCHECKED_TIMING);
  }
  return out;
}

/** Late, missing and waiting first, then those with something open to answer, then the rest; by name within each. */
function sortRows(rows: StatusRow[]): StatusRow[] {
  const rank = (r: StatusRow) => {
    const state = STATUS_KINDS.indexOf(r.kind);
    return state <= 2 ? state : r.questions + r.tasks > 0 ? 3 : state + 1;
  };
  return rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Which of these Actions have at least one reply (a line saying who changed the state is none). */
async function threadsWithReplies(ws: string, actionIds: number[]): Promise<Set<number>> {
  const found = new Set<number>();
  for (let i = 0; i < actionIds.length; i += 200) {
    const chunk = actionIds.slice(i, i + 200);
    const rows = await allRows<{ action_id: number }>((from, to) => mustRead(db().from("thread_messages").select("action_id").eq("workspace_id", ws).in("action_id", chunk).eq("status_line", false).order("id").range(from, to), "The status list did not load."));
    for (const r of rows) found.add(r.action_id);
  }
  return found;
}
