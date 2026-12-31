// The period timeline (GLOSSARY: Period Timeline, Workflow, Prompt, Approval, Lock, Snapshot): what happened in one
// period of a Workflow, in order: who was asked and reminded, which values came in, the Actions and Approvals about
// them, what published and locked, and the Snapshots made. It records nothing: it reads Prompts and their Deliveries,
// values, Actions, Threads, period states and Snapshots, and puts them together for one viewer.
// Security (AGENTS.md rule 3): every row is about a Metric of this Workflow in the actor's Workspace. A Metric the
// viewer cannot see appears only as a count ("1 value"): never its name, its values, who sent them or what was said
// about it. A Thread's words are shown only to someone who may read it (canReadThread), and then only their first
// words, opened from their seal here and nowhere else. A value with a Value Note (spec 0064) is only marked "with a
// note", for whom the note core says may read it; no word of a note is on a timeline.
import { db } from "./db";
import { awayApproval } from "./workflow-engine";
import { openWorkflowRow } from "./workflow-rows";
import { mayReadItem } from "./checklist-rules";
import { finishedFrom } from "./period-finished";
import { assertScope, Forbidden, type Actor, type KeyActor } from "./actor";
import { getGroups, peopleFor, threadReader, visibleDashboards, visibleMetricIds, namesForecastFigure } from "./access";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import { openNames, openRows } from "./sealed-columns";
import { CONNECTORS, type ConnectorId } from "./connectors/index";
import { periodLabel, type YearStart } from "./periods";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { numberStyleOf } from "./workspace-settings";
import { widgetMetricIds } from "./widget-metrics";
import { workingPeriod } from "./workflow-rules";
import { localTime } from "./workspace-clock";
import type { Action, ChecklistItem, Metric, Period, WorkflowConfig } from "./types";
import { combinedListing } from "./internal/combined-delivery";
import { noteKey, periodsWithNotes } from "./value-notes";

/** What kind of thing happened. */
export type TimelineKind = "asked" | "reminded" | "in" | "action" | "approval_asked" | "approved" | "sent_back" | "checked" | "note" | "published" | "locked" | "snapshot" | "checklist_sent" | "checklist_given" | "checklist_done" | "snapshot_sent" | "webhook_called" | "finished";

/** One line of the timeline: one event, or several of the same kind close together. */
export type TimelineEvent = {
  /** When it happened (the first of a group), as an instant. */
  at: string;
  /** The same moment in the Workspace's time zone. */
  day: string;
  time: string;
  kind: TimelineKind;
  /** One sentence. */
  text: string;
  /** How many things it stands for (people asked, values in, …). */
  count: number;
  /** For a group of values that came in: how many of the Workflow's values were in by then. */
  in?: number;
  /** Details a reader may expand: names of visible Metrics, first words of a readable Thread. */
  items: string[];
  /** Where in Ziffr to look, only for something the viewer may open. */
  path?: string;
};

/** A line with the Metrics it is about, only ones the viewer sees: for the Actions page's Timeline to filter by Metric. */
export type TimelineEventAbout = TimelineEvent & { metricIds: number[] };

/** A Workflow's period as one viewer sees it. */
export type PeriodTimeline = {
  workflow: { id: number; name: string };
  period: string;
  label: string;
  /** Values in, of the values the Workflow asks for (Derived and Archived Metrics are not asked). */
  in: number;
  of: number;
  published: number;
  locked: number;
  /** The Workflow's Checklist Tasks of the period (spec 0045): how many were given, and how many of them are done. Counts only. */
  checklist: { done: number; of: number };
  /** Whether the period is finished: every value locked and every Checklist Task of it done (period-finished.ts). */
  finished: boolean;
  events: TimelineEvent[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Events of one kind closer together than this are one line. */
const GROUP_MINUTES = 60;
/** How many first words of a note the timeline keeps. */
const NOTE_WORDS = 70;

type Raw = {
  at: Date;
  kind: TimelineKind;
  /** The Metric it is about, when the viewer sees it; null otherwise. */
  metric: string | null;
  /** The person it concerns, for counting people (never shown for a Metric the viewer does not see). */
  person?: string;
  /** For a value that came in: who entered it for `person` (a Filled-in Value, spec 0046); only for a Metric the viewer sees. */
  enteredBy?: string;
  channel?: string;
  detail?: string;
  path?: string;
  /** For a single event that is not grouped: its whole sentence. */
  text?: string;
  /** A value that came in again, after one that was already in. */
  again?: boolean;
  /** A value whose period has a Value Note the viewer may read; set on the Metric's latest value only. */
  noted?: boolean;
  metricId?: number;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The first words of someone's note, cut at a word. */
export function firstWords(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= NOTE_WORDS) return t;
  return `${t.slice(0, NOTE_WORDS).replace(/\s+\S*$/, "")}…`;
}

/** A moment in the Workspace's time zone: its day and "HH:mm". */
export function inZone(at: Date, zone: string): { day: string; time: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value]));
  return { day: localTime(at, zone).day, time: `${parts.hour}:${parts.minute}` };
}

/** The part of an Approval task's question after its Metric and period: the value and why it waits ("124, up 48 %
 * on the period before"), or nothing when it does not read as one or its figure is held from this viewer. Only ever
 * shown for a Thread the viewer may read. */
function approvalDetail(question: string | null, held: boolean): string | undefined {
  const m = /^Approve .*? for [^:]+: (.*?)\. Reply “approve”/.exec(question ?? "");
  return m && !held ? firstWords(m[1]) : undefined;
}

/** The viewer: a person's Actor or their Access Key; a Feed Key has no person and sees none of this. */
function viewerOf(actor: Actor | KeyActor): string {
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  assertScope(actor, "metrics:read");
  return actor.personId;
}

/** What one viewer's timelines all start from, read once so that a page of many periods does not redo it. */
export type TimelineContext = {
  /** Whose facts these are: a context is used only for the same person in the same Workspace. */
  personId: string;
  workspaceId: string;
  metrics: Metric[];
  visible: Set<number>;
  groups: Awaited<ReturnType<typeof getGroups>>;
  dashboards: Awaited<ReturnType<typeof visibleDashboards>>;
  guestSees: Set<number> | null;
  yearStart: YearStart;
  numberStyle: Awaited<ReturnType<typeof numberStyleOf>>;
  zone: string;
  shown: Awaited<ReturnType<typeof peopleFor>>;
};

/** The shared facts for this viewer's timelines (the same checks periodTimeline makes, once). */
export async function timelineContext(actor: Actor | KeyActor): Promise<TimelineContext> {
  const viewer = viewerOf(actor);
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const [visible, groups, dashboards, yearStart, numberStyle, { data: clock }, shown] = await Promise.all([
    visibleMetricIds(ws, viewer, metrics), getGroups(ws), visibleDashboards(ws, viewer), yearStartOf(ws), numberStyleOf(ws),
    db().from("workspaces").select("time_zone").eq("id", ws).maybeSingle(), peopleFor(actor),
  ]);
  const guestSees = actor.role === "guest"
    ? new Set(metrics.flatMap((m) => { const id = (m as Metric & { workflow_id?: number | null }).workflow_id; return visible.has(m.id) && typeof id === "number" ? [id] : []; }))
    : null;
  return { personId: viewer, workspaceId: ws, metrics, visible, groups, dashboards, guestSees, yearStart: yearStart as YearStart, numberStyle, zone: (clock?.time_zone as string | undefined) ?? "UTC", shown };
}

/** For a Guest, the Workflows they may know of: those of the Metrics shared with them, since a Guest sees only what
 * is shared with them (GLOSSARY: Workspace Role). Null for everyone else, who sees the Workspace's Workflows. */
export async function guestWorkflowIds(actor: Pick<Actor, "workspaceId" | "personId" | "role">): Promise<Set<number> | null> {
  if (actor.role !== "guest") return null;
  const all = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, all);
  return new Set(all.flatMap((m) => {
    const id = (m as Metric & { workflow_id?: number | null }).workflow_id;
    return seen.has(m.id) && typeof id === "number" ? [id] : [];
  }));
}

/** The Workflow's Metrics, with the ones the viewer sees. */
async function workflowMetrics(ws: string, viewer: string, workflowId: number, ctx?: TimelineContext) {
  if (ctx) return { all: ctx.metrics, mine: ctx.metrics.filter((m) => (m as Metric & { workflow_id?: number | null }).workflow_id === workflowId), visible: ctx.visible };
  const all = await getMetrics(ws);
  const mine = all.filter((m) => (m as Metric & { workflow_id?: number | null }).workflow_id === workflowId);
  const visible = await visibleMetricIds(ws, viewer, all);
  return { all, mine, visible };
}

/** A Metric the Workflow asks a value for: not Derived, not Archived. */
const asked = (m: Metric) => !m.formula && !m.archived_at;

/** The periods of a Workflow that have something to show, newest first, the one running now included: from what the
 * viewer sees of its Metrics. At most `limit` (default 6). */
export async function workflowPeriods(actor: Actor | KeyActor, workflowId: number, limit = 6, ctx?: TimelineContext): Promise<string[]> {
  return (await workflowPeriodsMany(actor, [workflowId], limit, ctx)).get(workflowId)!;
}

/** `workflowPeriods` for several Workflows at once, with the same checks: Forbidden if any of them is not one the actor
 * may know of. The periods of each come from its own Metrics the viewer sees, and nothing else. */
export async function workflowPeriodsMany(actor: Actor | KeyActor, workflowIds: readonly number[], limit = 6, ctx?: TimelineContext): Promise<Map<number, string[]>> {
  const viewer = viewerOf(actor);
  const ws = actor.workspaceId;
  // Another person's or Workspace's facts are never used for this actor.
  if (ctx && (ctx.personId !== actor.personId || ctx.workspaceId !== ws)) throw new Forbidden();
  const wanted = [...new Set(workflowIds)];
  if (!wanted.every(Number.isInteger)) throw new Forbidden();
  if (!wanted.length) return new Map();
  const [{ data: flows }, guestSees] = await Promise.all([
    db().from("workflows").select("id").eq("workspace_id", ws).in("id", wanted),
    ctx ? Promise.resolve(ctx.guestSees) : guestWorkflowIds(actor),
  ]);
  if ((flows ?? []).length !== wanted.length || (guestSees && !wanted.every((id) => guestSees.has(id)))) throw new Forbidden();
  const all = ctx ? ctx.metrics : await getMetrics(ws);
  const visible = ctx ? ctx.visible : await visibleMetricIds(ws, viewer, all);
  const seenBy = new Map(wanted.map((id) => [id, all.filter((m) => (m as Metric & { workflow_id?: number | null }).workflow_id === id && visible.has(m.id))]));
  const [dated, zone, yearStart] = await Promise.all([
    datedPeriods(ws, [...seenBy.values()].map((seen) => seen.map((m) => m.id))),
    ctx ? Promise.resolve(ctx.zone) : db().from("workspaces").select("time_zone").eq("id", ws).maybeSingle().then((r) => (r.data?.time_zone as string | undefined) ?? "UTC"),
    ctx ? Promise.resolve(ctx.yearStart) : yearStartOf(ws),
  ]);
  const today = localTime(new Date(), zone).day;
  return new Map(wanted.map((id, i) => {
    const out = new Set(dated[i]);
    for (const m of seenBy.get(id)!) if (asked(m)) out.add(workingPeriod(today, m.period, yearStart));
    return [id, [...out].sort().reverse().slice(0, Math.max(1, Math.min(24, Math.floor(limit))))];
  }));
}

/** How many rows one PostgREST answer holds: a read that comes back this long may have been cut. */
const ROWS_AT_ONCE = 1000;

/** For each group of Metrics, the periods that have a state or a value. One read of each table answers for all groups; only
 * when that answer may be cut is each group read alone, newest first, so that a long history of one cannot hide another's. */
async function datedPeriods(ws: string, groups: number[][]): Promise<string[][]> {
  const read = async (table: "period_states" | "observations", ids: number[]) =>
    ids.length ? ((await db().from(table).select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", ids).order("period_start", { ascending: false }).limit(ROWS_AT_ONCE)).data ?? []) : [];
  const each = async (table: "period_states" | "observations") => {
    const together = await read(table, groups.flat());
    if (together.length < ROWS_AT_ONCE || groups.length === 1) return groups.map((ids) => together.filter((r) => ids.includes(r.metric_id as number)));
    return Promise.all(groups.map((ids) => read(table, ids)));
  };
  const [states, values] = await Promise.all([each("period_states"), each("observations")]);
  return groups.map((_, i) => [...states[i], ...values[i]].map((r) => String(r.period_start)));
}

/** An Approval that stays with an Away Approver because nobody else may take it says why (spec 0094): only for a task the
 * viewer may read (`readable`), and never with the value. The caller leaves a Guest out. */
async function awayLines(ws: string, states: { metric_id: unknown; state: unknown; approval_action_id: unknown }[], day: string, readable: ReadonlyMap<number, unknown>, named: (id: number) => string | null, nameOf: (id: string) => string): Promise<Raw[]> {
  const out: Raw[] = [];
  for (const s of states) {
    const actionId = s.approval_action_id as number | null;
    if (s.state !== "approval" || !actionId || !readable.has(actionId)) continue;
    const away = await awayApproval(ws, actionId, day);
    if (!away || away.to) continue;
    const metricId = s.metric_id as number;
    out.push({ at: new Date(), kind: "approval_asked", metric: named(metricId), text: `${nameOf(away.approverId)} is Away and nobody else may take the approval of ${named(metricId) ?? "a value"}, so it waits for them`, metricId, path: `/actions/${actionId}` });
  }
  return out;
}

/** One Workflow's period, as named by its first day. */
export type PeriodOf = { workflowId: number; period: string };

/** The rows behind several Period Timelines, read together so a page of many periods costs the same few reads as one. */
export type PeriodRows = Awaited<ReturnType<typeof periodRows>>;

type Row = Record<string, unknown>;
const CHUNK = 200;
const chunks = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));
/** Every row for every id, a few ids per request (the URL has a limit), each request read to its end. */
async function byIds<I>(ids: I[], page: (some: I[], from: number, to: number) => PromiseLike<{ data: unknown[] | null }>): Promise<Row[]> {
  const parts = await Promise.all(chunks(ids).map((some) => allRows<Row>((from, to) => page(some, from, to) as PromiseLike<{ data: Row[] | null }>)));
  return parts.flat();
}
const inOrder = (rows: Row[], column: string) => rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])) || (a.id as number) - (b.id as number));

/** Reads what periodTimelineAbout needs for every Workflow period in `pairs`, for one viewer (`c`).
 * Security (AGENTS.md rule 3): this only loads. What the viewer is told is decided here the same way for one period as
 * for many: Threads and their words are opened only for Actions the viewer may read, and periodTimelineAbout cuts
 * every line to the Metrics they see. */
async function periodRows(actor: Actor | KeyActor, pairs: PeriodOf[], c: TimelineContext) {
  const viewer = viewerOf(actor);
  const ws = actor.workspaceId;
  const wfIds = [...new Set(pairs.map((p) => p.workflowId))];
  const periods = [...new Set(pairs.map((p) => p.period))];
  const wfOf = (m: Metric) => (m as Metric & { workflow_id?: number | null }).workflow_id ?? null;
  const metrics = c.metrics.filter((m) => wfIds.includes(wfOf(m) as number));
  const ids = metrics.map((m) => m.id);
  const lessHeld = actor.role === "guest" || "key" in actor && !!actor.key;

  const [{ data: flowRows }, prompts, valueRows, actions, states, tasks, stepRuns] = await Promise.all([
    wfIds.length ? db().from("workflows").select("id, name, owner_id, config").eq("workspace_id", ws).in("id", wfIds) : Promise.resolve({ data: [] }),
    byIds(ids, (some, from, to) => db().from("prompts").select("id, metric_id, submitter_id, sent_at, period_start").eq("workspace_id", ws).in("metric_id", some).in("period_start", periods).is("update_request_id", null).order("sent_at").order("id").range(from, to)),
    byIds(ids, (some, from, to) => db().from("observations").select("id, metric_id, value, value_sealed, submitter_id, entered_by, created_at, period_start").eq("workspace_id", ws).in("metric_id", some).in("period_start", periods).order("created_at").order("id").range(from, to)),
    byIds(ids, (some, from, to) => db().from("actions").select("id, metric_id, asker_id, assignee_id, read_group_id, purpose, kind, question, created_at, workspace_id, moved_from, moved_by, period_start").eq("workspace_id", ws).in("metric_id", some).in("period_start", periods).order("id").range(from, to)),
    byIds(ids, (some, from, to) => db().from("period_states").select("metric_id, state, updated_at, approval_action_id, period_start").eq("workspace_id", ws).in("metric_id", some).in("period_start", periods).order("metric_id").order("period_start").range(from, to)),
    // The Workflows' Checklist Tasks of these periods: no Metric, so they are found by their Workflow.
    byIds(wfIds, (some, from, to) => db().from("actions").select("id, asker_id, assignee_id, previous_assignee_id, read_group_id, status, question, created_at, updated_at, workspace_id, metric_id, workflow_id, period_start, checklist_item_id").eq("workspace_id", ws).in("workflow_id", some).eq("purpose", "checklist").in("period_start", periods).order("id").range(from, to)),
    byIds(wfIds, (some, from, to) => db().from("workflow_step_runs").select("workflow_id, period_start, step_id, kind, ran_at, sent, skipped, snapshot_id").eq("workspace_id", ws).in("workflow_id", some).in("period_start", periods).in("kind", ["checklist", "send_snapshot", "call_webhook"]).order("ran_at").order("workflow_id").order("period_start").order("step_id").range(from, to)),
  ]);
  // The order matters: which values are held is read only AFTER the values themselves, never beside them. A value that
  // arrives held between the two reads would otherwise be shown to a Guest or an Access Key.
  // Fail closed: a read that fails must not leave the list empty and show the value.
  const held = lessHeld && ids.length ? await allRows<Row>((from, to) => mustRead<Row>(db().from("period_states").select("metric_id, state, rejected, period_start").eq("workspace_id", ws).in("metric_id", ids).in("period_start", periods).order("metric_id").order("period_start").range(from, to), "Could not read the period states.")) : [];
  // The queries answer for every pair of these Metrics and periods; periodTimelineAbout takes only its own.
  inOrder(prompts, "sent_at");
  inOrder(valueRows, "created_at");
  actions.sort((a, b) => (a.id as number) - (b.id as number));
  tasks.sort((a, b) => (a.id as number) - (b.id as number));
  stepRuns.sort((a, b) => String(a.ran_at).localeCompare(String(b.ran_at)));

  // Values are sealed with the Workspace Key: one that does not open still counts as in, but is not shown.
  const values = (await openRows("observations", ws, valueRows, "display")) as Row[];
  const promptIds = prompts.map((p) => p.id as number);
  const deliveries = await byIds(promptIds, (some, from, to) => db().from("deliveries").select("id, prompt_id, connector").eq("workspace_id", ws).in("prompt_id", some).order("id").range(from, to));
  // A Prompt sent with others (GLOSSARY: Combined Prompt) has its way on the Delivery that lists it.
  const listed = (await Promise.all(chunks(promptIds).map((some) => combinedListing(ws, some)))).flat();
  const together = await byIds([...new Set(listed.map((l) => l.deliveryId))], (some, from, to) => db().from("deliveries").select("id, connector").eq("workspace_id", ws).in("id", some).order("id").range(from, to));

  // Threads: only the ones this viewer may read are opened at all.
  const owners = new Map(metrics.map((m) => [m.id, m.owner_id]));
  const readable = threadReader(viewer, c.groups, (id) => owners.get(id), ws, c.visible, actor.role);
  // Only Threads of Metrics they see, and that they may read, are opened: the columns decided on are not sealed.
  const allowed = actions.filter((a) => c.visible.has(a.metric_id as number) && readable(a as unknown as Action & { workspace_id: string }));
  const opened = (await openRows("actions", ws, allowed)) as Row[];
  // A Checklist Task is read by the same rule (no Metric to see): its words and Thread only for someone who may read it.
  const openedTasks = (await openRows("actions", ws, tasks.filter((a) => readable(a as unknown as Action & { workspace_id: string })))) as Row[];
  const readableIds = [...opened, ...openedTasks].map((a) => a.id as number);
  const messageRows = inOrder(await byIds(readableIds, (some, from, to) => db().from("thread_messages").select("id, action_id, author_id, body, correction_status, created_at").eq("workspace_id", ws).eq("status_line", false).in("action_id", some).order("created_at").order("id").range(from, to)), "created_at");
  const messages = (await openRows("thread_messages", ws, messageRows)) as Row[];

  // Dashboards of this viewer that draw one of these Metrics, and their shown Snapshots of these periods.
  const widgets = await byIds(c.dashboards.map((d) => d.id), (some, from, to) => db().from("widgets").select("id, dashboard_id, metric_ids, settings").eq("workspace_id", ws).in("dashboard_id", some).order("id").range(from, to));
  const asked = new Set(ids);
  const drawn = widgets.map((w) => ({ dashboardId: w.dashboard_id as number, metricIds: widgetMetricIds(w.metric_ids as number[], w.settings as never).filter((id) => asked.has(id)) })).filter((w) => w.metricIds.length);
  const snapshots = await byIds([...new Set(drawn.map((w) => w.dashboardId))], (some, from, to) => db().from("dashboard_snapshots").select("id, dashboard_id, label, interim, shown_at, period_start").eq("workspace_id", ws).in("dashboard_id", some).in("period_start", periods).is("deleted_at", null).not("shown_at", "is", null).order("id").range(from, to));

  // The dashboard a sent Snapshot belongs to is the one the run kept (not whatever the step names now).
  const snaps = await byIds(stepRuns.flatMap((r) => (r.snapshot_id ? [r.snapshot_id as number] : [])), (some, from, to) => db().from("dashboard_snapshots").select("id, dashboard_id").eq("workspace_id", ws).in("id", some).order("id").range(from, to));

  // Names of everyone these rows speak of; periodTimelineAbout keeps only those on its own visible lines.
  const peopleIds = new Set<unknown>();
  for (const p of prompts) peopleIds.add(p.submitter_id);
  for (const v of values) peopleIds.add(v.submitter_id).add(v.entered_by);
  for (const a of [...opened, ...openedTasks]) peopleIds.add(a.asker_id).add(a.assignee_id).add(a.moved_from).add(a.moved_by);
  for (const m of messages) peopleIds.add(m.author_id);
  const profileRows = await byIds([...peopleIds].filter(Boolean) as string[], (some, from, to) => db().from("profiles").select("id, name").in("id", some).order("id").range(from, to));
  // A Guest is told only their own name (peopleFor): everyone else reads "Someone".
  const known = new Set(c.shown.map((s) => s.id));
  const names = new Map((await openNames(ws, profileRows)).filter((p) => known.has(p.id as string)).map((p) => [p.id as string, String(p.name)]));

  // The mark, never the words: only for Metrics the viewer sees, and only where the note core finds a note for them.
  const withValues = [...new Map(values.filter((v) => c.visible.has(v.metric_id as number)).map((v) => [noteKey(v.metric_id as number, String(v.period_start)), { metricId: v.metric_id as number, period: String(v.period_start) }])).values()];
  const noted = await periodsWithNotes(actor, withValues);

  const flows = new Map((await Promise.all((flowRows ?? []).map((r) => openWorkflowRow(ws, r as Row & { config?: unknown })))).map((r) => [(r as Row).id as number, r as Row]));
  return { flows, prompts, values, actions, states, tasks, stepRuns, held, deliveries, listed, together, readable, opened, openedTasks, messages, drawn, snapshots, snaps, names, noted };
}

/** Several Period Timelines at once, in the order asked, each exactly as periodTimelineAbout gives it alone. */
export async function periodTimelinesAbout(actor: Actor | KeyActor, pairs: PeriodOf[], ctx: TimelineContext) {
  // Another person's or Workspace's facts are never used for this actor.
  if (ctx.personId !== actor.personId || ctx.workspaceId !== actor.workspaceId) throw new Forbidden();
  const good = pairs.filter((p) => DAY.test(String(p.period)) && Number.isInteger(p.workflowId));
  const rows = good.length ? await periodRows(actor, good, ctx) : undefined;
  return Promise.all(pairs.map((p) => periodTimelineAbout(actor, p.workflowId, p.period, ctx, rows)));
}

/** A Workflow's period as the actor may see it: ordered events, grouped where that reads better, with "N of M in". A
 * Metric they cannot see is a count ("1 value"), never a name or a word. `period` is a period's first day. */
export async function periodTimeline(actor: Actor | KeyActor, workflowId: number, period: string): Promise<PeriodTimeline> {
  const t = await periodTimelineAbout(actor, workflowId, period);
  return { ...t, events: t.events.map((e) => { const line: TimelineEvent & { metricIds?: number[] } = { ...e }; delete line.metricIds; return line; }) };
}

/** The same as periodTimeline, each line also naming the visible Metrics it is about (never a hidden one). */
export async function periodTimelineAbout(actor: Actor | KeyActor, workflowId: number, period: string, ctx?: TimelineContext, preloaded?: PeriodRows): Promise<Omit<PeriodTimeline, "events"> & { events: TimelineEventAbout[] }> {
  const viewer = viewerOf(actor);
  if (!DAY.test(String(period))) throw new Error("Pick a period: its first day, as YYYY-MM-DD.");
  // Another person's or Workspace's facts are never used for this actor.
  if (ctx && (ctx.personId !== actor.personId || ctx.workspaceId !== actor.workspaceId)) throw new Forbidden();
  if (!Number.isInteger(workflowId)) throw new Forbidden();
  const c = ctx ?? (await timelineContext(actor));
  const rows = preloaded ?? (await periodRows(actor, [{ workflowId, period }], c));
  // Forbidden is the same for a Workflow that is missing, in another Workspace or not a Guest's to know.
  const flow = rows.flows.get(workflowId);
  if (!flow || (c.guestSees && !c.guestSees.has(workflowId))) throw new Forbidden();
  const wf = { id: workflowId, name: flow.name as string };
  const ws = actor.workspaceId;
  const { mine, visible } = await workflowMetrics(ws, viewer, workflowId, c);
  const ids = mine.map((m) => m.id);
  const byId = new Map(mine.map((m) => [m.id, m]));
  // The name of a Metric, only when the viewer sees it.
  const named = (id: number) => (visible.has(id) ? byId.get(id)!.name : null);
  const countable = mine.filter(asked);
  const { yearStart, numberStyle, zone } = c;
  const label = periodLabel(period, ((countable[0] ?? mine[0])?.period ?? "month") as Period, yearStart as YearStart);
  const base = { workflow: wf, period, label };
  if (!ids.length) return { ...base, in: 0, of: 0, published: 0, locked: 0, checklist: { done: 0, of: 0 }, finished: false, events: [] };

  const here = (r: Record<string, unknown>) => byId.has(r.metric_id as number) && r.period_start === period;
  const prompts = rows.prompts.filter(here);
  const values = rows.values.filter(here);
  const actions = rows.actions.filter(here);
  const states = rows.states.filter(here);
  const taskRows = rows.tasks.filter((t) => t.workflow_id === workflowId && t.period_start === period) as unknown as (Action & { workspace_id: string; checklist_item_id: unknown })[];
  const promptIds = new Set(prompts.map((p) => p.id as number));
  const channelOf = new Map([
    ...rows.listed.filter((l) => promptIds.has(l.promptId)).flatMap((l) => rows.together.filter((d) => d.id === l.deliveryId).map((d) => [l.promptId, d.connector as ConnectorId] as const)),
    ...rows.deliveries.filter((d) => promptIds.has(d.prompt_id as number)).map((d) => [d.prompt_id as number, d.connector as ConnectorId] as const),
  ]);

  const { groups, dashboards } = c;
  const allowedIds = new Set(actions.map((a) => a.id as number));
  const taskIds = new Set<number>(taskRows.map((t) => t.id));
  const opened = rows.opened.filter((a) => allowedIds.has(a.id as number));
  const openedTasks = rows.openedTasks.filter((a) => taskIds.has(a.id as number));
  const mayRead = new Set([...opened, ...openedTasks].map((a) => a.id as number));
  const messages = rows.messages.filter((m) => mayRead.has(m.action_id as number));
  const actionById = new Map(opened.map((a) => [a.id as number, a]));
  const taskById = new Map(openedTasks.map((a) => [a.id as number, a]));

  const drawing = new Set(rows.drawn.filter((w) => w.metricIds.some((id) => byId.has(id))).map((w) => w.dashboardId));
  const snapshots = rows.snapshots.filter((s) => drawing.has(s.dashboard_id as number) && s.period_start === period);

  // Names of the people on visible lines only.
  const peopleIds = new Set<string>();
  for (const p of prompts) if (visible.has(p.metric_id as number)) peopleIds.add(p.submitter_id as string);
  for (const v of values) if (visible.has(v.metric_id as number) && v.submitter_id) { peopleIds.add(v.submitter_id as string); if (v.entered_by) peopleIds.add(v.entered_by as string); }
  for (const a of [...opened, ...openedTasks]) if (mayRead.has(a.id as number)) { peopleIds.add(a.asker_id as string); peopleIds.add(a.assignee_id as string); for (const p of [a.moved_from, a.moved_by]) if (p) peopleIds.add(p as string); }
  for (const m of messages) peopleIds.add(m.author_id as string);
  const nameOf = (id: string) => (peopleIds.has(id) ? rows.names.get(id) : undefined) ?? "Someone";

  const raw: Raw[] = [];
  // Asked and reminded: a person's first Prompt for a Metric asks, the later ones remind.
  const firstAsk = new Set<string>();
  for (const p of prompts) {
    const key = `${p.metric_id}:${p.submitter_id}`;
    const again = firstAsk.has(key);
    firstAsk.add(key);
    const seen = visible.has(p.metric_id as number);
    raw.push({ at: new Date(p.sent_at as string), kind: again ? "reminded" : "asked", metric: seen ? named(p.metric_id as number) : null, person: p.submitter_id as string, channel: channelOf.get(p.id as number), metricId: p.metric_id as number });
  }
  // A viewer who may not review a value (a Guest, an Access Key) is not told one that waits for approval or was rejected (AGENTS.md rule 3, spec 0107).
  const heldHere = new Set<number>(rows.held.filter((r) => here(r) && (r.state === "approval" || r.rejected)).map((r) => r.metric_id as number));
  // Values: the Metric's own formatting, for Metrics the viewer sees.
  for (const v of values) {
    const m = byId.get(v.metric_id as number)!;
    const seen = visible.has(m.id);
    raw.push({ at: new Date(v.created_at as string), kind: "in", metric: seen ? m.name : null, person: seen && v.submitter_id ? (v.submitter_id as string) : undefined, enteredBy: seen && !c.guestSees && v.submitter_id && v.entered_by ? (v.entered_by as string) : undefined, detail: seen && !heldHere.has(m.id) && typeof v.value === "number" ? formatValue(m, v.value, numberStyle) : undefined, metricId: m.id });
  }
  const counted = new Set<number>();
  for (const r of raw) if (r.kind === "in") { r.again = counted.has(r.metricId!); counted.add(r.metricId!); }
  // The mark, never the words, on the newest value: periodRows asked the note core for this viewer.
  const noted = new Set(rows.noted);
  for (const r of [...raw].reverse()) if (r.kind === "in" && noted.delete(noteKey(r.metricId!, period))) r.noted = true;
  // Actions and what was said in their Threads.
  for (const a of opened) {
    const metricId = a.metric_id as number;
    const at = new Date(a.created_at as string);
    const metric = named(metricId);
    // A Thread this viewer may not read is not on their timeline at all: that it exists is part of it.
    if (!mayRead.has(a.id as number)) continue;
    const path = `/actions/${a.id}`;
    const purpose = a.purpose as string | null;
    // A moved Approval says from whom, to whom and why, never the value (spec 0094).
    if (purpose === "approval" && a.moved_from) raw.push({ at, kind: "approval_asked", metric, text: a.moved_by ? `${nameOf(a.moved_by as string)} handed the approval of ${metric} from ${nameOf(a.moved_from as string)} to ${nameOf(a.assignee_id as string)}` : `The approval of ${metric} moved from ${nameOf(a.moved_from as string)}, who is Away, to ${nameOf(a.assignee_id as string)}`, path, metricId });
    else if (purpose === "approval") raw.push({ at, kind: "approval_asked", metric, text: `${nameOf(a.assignee_id as string)} was asked to approve ${metric}`, detail: approvalDetail(a.question as string | null, heldHere.has(metricId!) || ((actor.role === "guest" || ("key" in actor && !!actor.key)) && namesForecastFigure(a.question as string | null))), path, metricId });
    else if (purpose === "self_check") raw.push({ at, kind: "action", metric, text: `${nameOf(a.assignee_id as string)} was asked to check their own value of ${metric}`, path, metricId });
    else if (purpose === "escalation") raw.push({ at, kind: "action", metric, text: `${metric} was missing: ${nameOf(a.assignee_id as string)} was asked to follow up`, path, metricId });
    else raw.push({ at, kind: "action", metric, text: `${nameOf(a.asker_id as string)} ${a.kind === "task" ? "gave" : "asked"} ${nameOf(a.assignee_id as string)} ${a.kind === "task" ? "a task" : "a question"} about ${metric}`, detail: typeof a.question === "string" ? firstWords(a.question) : undefined, path, metricId });
  }
  // Checklist Tasks given and ticked off: the words only where the viewer may read the Task, else that one was.
  for (const t of taskRows) {
    const a = taskById.get(t.id);
    const path = a ? `/actions/${t.id}` : undefined;
    raw.push({ at: new Date(t.created_at), kind: "checklist_given", metric: null, text: a ? `“${firstWords(String(a.question ?? ""))}” was given to ${nameOf(String(a.assignee_id))}` : "A checklist task was given", path });
    if (t.status === "closed") {
      const last = [...messages].reverse().find((m) => m.action_id === t.id && m.author_id === (a?.assignee_id ?? ""));
      raw.push({ at: new Date(t.updated_at), kind: "checklist_done", metric: null, text: a ? `“${firstWords(String(a.question ?? ""))}” was ticked off` : "A checklist task was ticked off", detail: a && typeof last?.body === "string" && last.body ? firstWords(last.body) : undefined, path });
    }
  }
  for (const msg of messages) {
    const action = actionById.get(msg.action_id as number);
    if (!action) continue;
    const metric = named(action.metric_id as number);
    const at = new Date(msg.created_at as string);
    const who = nameOf(msg.author_id as string);
    const body = typeof msg.body === "string" ? msg.body : null;
    const path = `/actions/${msg.action_id}`;
    const metricId = action.metric_id as number;
    if (body === "Approved.") raw.push({ at, kind: "approved", metric, text: `${who} approved ${metric}`, path, metricId });
    else if (body !== null && /^Sent back:/.test(body)) raw.push({ at, kind: "sent_back", metric, text: `${who} sent ${metric} back`, detail: firstWords(body.replace(/^Sent back:\s*/, "")), path, metricId });
    else if (body === "Confirmed by the submitter." || body === "Corrected by the submitter.") raw.push({ at, kind: "checked", metric, text: `${who} ${body.startsWith("Confirmed") ? "confirmed" : "corrected"} their own value of ${metric}`, path, metricId });
    else raw.push({ at, kind: "note", metric, text: `${who} ${msg.correction_status === "proposed" ? "proposed a Correction to" : "left a note on"} ${metric}`, detail: body ? firstWords(body) : undefined, path, metricId });
  }
  for (const s of states) {
    if (s.state !== "published" && s.state !== "locked") continue;
    const seen = visible.has(s.metric_id as number);
    raw.push({ at: new Date(s.updated_at as string), kind: s.state, metric: seen ? named(s.metric_id as number) : null, metricId: s.metric_id as number });
  }
  if (actor.role !== "guest") raw.push(...await awayLines(ws, states as Parameters<typeof awayLines>[1], localTime(new Date(), zone).day, actionById, named, nameOf));
  for (const s of snapshots) {
    const dash = dashboards.find((d) => d.id === s.dashboard_id)!;
    raw.push({ at: new Date(s.shown_at as string), kind: "snapshot", metric: null, text: `${s.interim ? "Interim Snapshot" : "Snapshot"} ${s.label} of ${dash.name} is ready`, path: `/dashboards/${dash.id}/snapshots/${s.id}` });
  }

  const own = await workflowLines({ ws, workflowId, period, label, viewer, role: actor.role, groups, dashboards, flow, stepRuns: rows.stepRuns.filter((r) => r.workflow_id === workflowId && r.period_start === period), snaps: rows.snaps, mine, states, tasks: taskRows });
  raw.push(...own.lines);
  const finished = own.finished;

  raw.sort((a, b) => a.at.getTime() - b.at.getTime());
  const totalOf = countable.length;
  const events = group(raw, totalOf, zone, new Set(countable.map((m) => m.id)), nameOf);
  const inNow = new Set(values.map((v) => v.metric_id as number).filter((id) => countable.some((m) => m.id === id))).size;
  const stateOf = (s: string) => states.filter((r) => r.state === s && countable.some((m) => m.id === r.metric_id)).length;
  return { ...base, in: inNow, of: totalOf, published: stateOf("published") + stateOf("locked"), locked: stateOf("locked"), checklist: { done: taskRows.filter((t) => t.status === "closed").length, of: taskRows.length }, finished, events };
}

/** What the Workflow itself did for a period (spec 0045), as timeline lines for one viewer, and whether the period is finished:
 * the Checklist Items and the Snapshot it sent (the claim says when and to how many, the config says what), and the moment it
 * finished. The words of a Checklist Item are shown only to someone who may read it; everyone else reads that one was sent. The
 * counts of people left out are the owner's alone. The words are the item's current ones, not the ones it had when it went
 * out: the claim keeps no words (rule 3). A Guest who may not open the Snapshot's dashboard is shown no line of it. */
async function workflowLines(a: { ws: string; workflowId: number; period: string; label: string; viewer: string; role: Actor["role"]; groups: Awaited<ReturnType<typeof getGroups>>; dashboards: Awaited<ReturnType<typeof visibleDashboards>>; flow: Record<string, unknown>; stepRuns: Record<string, unknown>[]; snaps: Record<string, unknown>[]; mine: Metric[]; states: Record<string, unknown>[]; tasks: { status: unknown; updated_at: unknown; checklist_item_id: unknown }[] }): Promise<{ lines: Raw[]; finished: boolean }> {
  const { ws, label, viewer, groups } = a;
  const lines: Raw[] = [];
  const { flow, stepRuns } = a;
  const steps = (flow.config as WorkflowConfig | undefined)?.steps ?? [];
  const owner = flow.owner_id === viewer;
  const items = new Map(steps.filter((x): x is ChecklistItem => x.type === "checklist").map((x) => [x.id, x]));
  const dashOf = new Map(a.snaps.map((x) => [x.id as number, x.dashboard_id as number]));
  const me = { id: viewer, role: a.role, groupIds: groups.filter((g) => g.members.includes(viewer)).map((g) => g.id) };
  for (const r of stepRuns) {
    const left = Number(r.skipped);
    const to = plural(Number(r.sent), "person", "people");
    const at = new Date(r.ran_at as string);
    if (r.kind === "send_snapshot") {
      // The dashboard's name and the link only to someone who may open it; a Guest who may not is shown no line at all.
      const dash = a.dashboards.find((d) => d.id === dashOf.get(r.snapshot_id as number));
      if (dash || a.role !== "guest") lines.push({ at, kind: "snapshot_sent", metric: null, text: dash ? `Sent the Snapshot ${label} of ${dash.name} to ${to}${owner && left ? `, ${left} not sent` : ""}` : `The Snapshot was sent to ${to}`, path: dash ? `/dashboards/${dash.id}/snapshots/${r.snapshot_id}` : undefined });
      continue;
    }
    if (r.kind === "call_webhook") {
      // Where the numbers go is the Workspace's business: a Guest is shown no line of it.
      if (a.role === "guest") continue;
      const step = steps.find((x) => x.type === "call_webhook" && x.id === r.step_id) as { name?: string } | undefined;
      lines.push({ at, kind: "webhook_called", metric: null, text: step?.name ? `The Webhook step “${step.name}” ran` : "A Webhook step ran" });
      continue;
    }
    const item = items.get(String(r.step_id));
    const may = Boolean(item && mayReadItem(item, me, String(flow.owner_id)));
    lines.push({ at, kind: "checklist_sent", metric: null, text: may ? `Sent “${firstWords(item!.text)}” to ${to}` : "A checklist item was sent", detail: owner && left ? `${plural(left, "person", "people")} could not be told` : undefined });
  }
  // The same rule as the Send Snapshot step uses (period-finished.ts); the line is for Workflows with a checklist or the step, where it means something.
  const due = a.mine.filter(asked);
  const locks = a.states.filter((r) => r.state === "locked" && due.some((m) => m.id === r.metric_id)) as { updated_at: unknown }[];
  const at = !due.length || new Set(due.map((m) => m.period)).size > 1 ? null : await finishedFrom(ws, a.period, due[0].period as Period, due.length, locks, a.tasks, steps);
  const finished = at !== null;
  if (at && (a.tasks.length > 0 || steps.some((x) => x.type === "send_snapshot"))) lines.push({ at: new Date(at), kind: "finished", metric: null, text: `${label} is finished` });
  return { lines, finished };
}

/** Raw events in time order as lines: some kinds merge when close together, the rest stand alone. */
function group(raw: Raw[], total: number, zone: string, countable: ReadonlySet<number>, nameOf: (id: string) => string): TimelineEventAbout[] {
  const MERGE: TimelineKind[] = ["asked", "reminded", "in", "published", "locked"];
  const out: TimelineEventAbout[] = [];
  const seenIn = new Set<number>();
  let i = 0;
  while (i < raw.length) {
    const first = raw[i];
    let j = i + 1;
    if (MERGE.includes(first.kind)) while (j < raw.length && raw[j].kind === first.kind && raw[j].at.getTime() - raw[j - 1].at.getTime() <= GROUP_MINUTES * 60_000) j++;
    const chunk = raw.slice(i, j);
    i = j;
    // Only Metrics the viewer sees (`metric` is null for the others) are named by id.
    const metricIds = [...new Set(chunk.filter((r) => r.metric !== null && r.metricId !== undefined).map((r) => r.metricId!))];
    out.push({ at: first.at.toISOString(), ...inZone(first.at, zone), ...line(chunk, total, seenIn, countable, nameOf), metricIds });
  }
  return out;
}

/** The sentence, count and details of one line made of one or more raw events of one kind. Metrics the viewer does not
 * see (`metric` null) are only counted, as "1 value". */
function line(chunk: Raw[], total: number, seenIn: Set<number>, countable: ReadonlySet<number>, nameOf: (id: string) => string): Pick<TimelineEvent, "kind" | "text" | "count" | "items" | "in" | "path"> {
  const first = chunk[0];
  const kind = first.kind;
  const hidden = chunk.filter((r) => r.metric === null).length;
  const shown = chunk.filter((r) => r.metric !== null);
  const values = (n: number) => plural(n, "value");
  const unseen = hidden ? [values(hidden)] : [];
  if (kind === "asked" || kind === "reminded") {
    const people = new Set(chunk.map((r) => r.person));
    // The Connections of Prompts for Metrics the viewer sees only.
    const channels = [...new Set(shown.map((r) => r.channel).filter((c): c is ConnectorId => Boolean(c)))].map((c) => CONNECTORS[c]?.label ?? c);
    return {
      kind, count: people.size,
      text: `${kind === "asked" ? "Asked" : "Reminded"} ${plural(people.size, "person", "people")}${channels.length ? ` by ${list(channels)}` : ""}`,
      items: [...shown.map((r) => `${nameOf(r.person!)}: ${r.metric}`), ...unseen],
    };
  }
  if (kind === "in") {
    for (const r of chunk) if (r.metricId !== undefined && countable.has(r.metricId)) seenIn.add(r.metricId);
    const n = chunk.length;
    // A Filled-in Value says who entered it for whom (GLOSSARY: Filled-in Value), by the same name rules as the others.
    const entered = chunk.filter((r) => r.enteredBy).length;
    const by = (r: Raw) => `entered by ${nameOf(r.enteredBy!)} for ${nameOf(r.person!)}`;
    const mark = (r: Raw) => (r.noted ? ", with a note" : "");
    const sentence = n === 1 ? (first.metric ? `${first.metric} came in: ${first.detail}${first.enteredBy ? `, ${by(first)}` : ""}${mark(first)}` : "1 value came in") : `${values(n)} came in${entered ? `, ${entered} entered for someone` : ""}`;
    return {
      kind, count: n, in: seenIn.size,
      text: `${sentence} (${seenIn.size} of ${total} in)`,
      items: [...shown.map((r) => `${r.metric}: ${r.detail}${r.again ? " (a new value)" : ""}${r.enteredBy ? `, ${by(r)}` : r.person ? `, from ${nameOf(r.person)}` : ""}${mark(r)}`), ...unseen],
    };
  }
  if (kind === "published" || kind === "locked") {
    const n = chunk.length;
    const what = kind === "locked" ? "locked" : "published";
    return { kind, count: n, text: `${n === 1 && first.metric ? first.metric : values(n)} ${what}`, items: [...shown.map((r) => r.metric!), ...unseen] };
  }
  // A single event, with its own sentence.
  return { kind, count: 1, text: first.text ?? "", items: first.detail ? [first.detail] : [], path: first.path };
}

/** The workspace's Workflows by id and name, one page after the id `after` (scope metrics:read): to find the one to ask
 * about. Names only: a Workflow is shown to everyone in its Workspace. */
export async function listWorkflowNames(actor: Actor | KeyActor, page: { after?: number | null; limit: number }): Promise<{ items: { id: number; name: string }[]; next: number | null }> {
  viewerOf(actor);
  const limit = Math.max(1, Math.min(100, Math.floor(page.limit) || 50));
  const after = Number.isInteger(page.after) ? (page.after as number) : 0;
  // A Guest's list holds only the Workflows of the Metrics shared with them.
  const guestSees = await guestWorkflowIds(actor);
  let q = db().from("workflows").select("id, name").eq("workspace_id", actor.workspaceId).gt("id", after);
  if (guestSees) q = q.in("id", [...guestSees]);
  const { data } = await q.order("id").limit(limit + 1);
  const rows = (data ?? []) as { id: number; name: string }[];
  const items = rows.slice(0, limit);
  return { items, next: rows.length > limit ? items[items.length - 1].id : null };
}
