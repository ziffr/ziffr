// How a Send Snapshot step stands, period by period (GLOSSARY: Send Snapshot, Closing Snapshot; spec 0139): waiting and for
// what, sent, sent with things missing, or not sent and why; and what its owner can do about a period that waits: remind
// people, or send it now. Security: who looks sees what they may see anyway. A missing value is named only to someone who
// sees the Metric, a Task only to who may read it, how many people it went to only to the Workflow's owner (as is that a draft
// was written in or that the owner lost the dashboard), a dashboard and
// a Snapshot only to who may open them. A Guest gets nothing. Reminding and sending are the owner's alone, as the step is.
import { refuseInDemo } from "./demo";
import { visibleDashboards, visibleMetricIds } from "./access";
import type { Actor } from "./actor";
import { MAX_WAIT_DAYS } from "./auto-snapshots";
import { workflowPeriod } from "./checklist-rules";
import { db } from "./db";
import { deliver } from "./deliveries";
import { yearStartOf } from "./fiscal-year";
import { gatherMissing, readMissing } from "./missing";
import { isComplete, latestSend, type KeptMissing, type MissingLine } from "./missing-rules";
import { periodFinishedAt } from "./period-finished";
import { shiftPeriod } from "./periods";
import { Refused } from "./actor";
import { remindSubmitters } from "./remind-again";
import { askedOnMetrics } from "./schedule";
import { anywayFor, claimSnapshotStep, locks, sendPeriodNow, sendStep, type SendOutcome } from "./send-snapshot";
import { snapshotPeriod, type SnapshotPeriod, type SnapshotPeriodKind } from "./snapshot-periods";
import { mayTakeSnapshot, missingOfSnapshot } from "./snapshots";
import { DEMO_WORKSPACE_ID } from "./team";
import { openWorkflowRow } from "./workflow-rows";
import { allRows, getMetrics } from "./workspace-data";
import { workspaceToday } from "./workspace-clock";
import type { Metric, Workflow } from "./types";

/** How many periods back the Workflow page shows. */
const PERIODS_SHOWN = 6;

/** Why a period was not sent. */
export type NotSentWhy = "lost" | "draft" | "failed" | "late" | "setup" | "archived";
/** One period of a Send Snapshot step, as one reader may see it. */
export type SnapshotStepPeriod = {
  /** The period's first day, which names it in an action. */
  period: string; label: string;
  state: "waiting" | "sent" | "gaps" | "not_sent";
  /** What is missing (waiting), or was when it was sent: the lines this reader may see. */
  lines: MissingLine[];
  /** The latest day it goes out by itself; null when it keeps waiting. */
  latest: string | null;
  /** When it was sent, and to how many people (the owner only). */
  sentAt: string | null; people: number | null;
  /** The Snapshot that was sent, when this reader may open it. */
  snapshotId: number | null;
  /** The dashboard an openable Snapshot is listed under; null when there is none this viewer may open. */
  dashboardId: number | null;
  /** Null on a period that was not sent: the reason is the owner's alone ("draft" and "lost"). */
  why: NotSentWhy | null;
  /** The dashboard's name with `why`, for someone who may open it. */
  dashboard: string | null;
  /** Whether this reader may remind and send now (the Workflow's owner). */
  canAct: boolean;
};

type Flow = Workflow;

async function flowOf(ws: string, id: number): Promise<Flow | null> {
  const { data } = await db().from("workflows").select("id, name, owner_id, config").eq("id", id).eq("workspace_id", ws).maybeSingle();
  return (await openWorkflowRow(ws, data)) as unknown as Flow | null;
}

/** The Workflow, for its owner only: anyone else is told it is not there. */
async function ownFlow(actor: Actor, id: number): Promise<Flow> {
  const wf = await flowOf(actor.workspaceId, id);
  if (!wf || wf.owner_id !== actor.personId || actor.role === "guest" || !sendStep(wf.config)) throw new Refused("Only the owner of a Workflow can do this.");
  return wf;
}

/** The Metrics a Workflow asks for, and its period now. */
async function askedOf(ws: string, wf: Flow, today: string) {
  const [all, yearStart] = await Promise.all([getMetrics(ws), yearStartOf(ws)]);
  const metrics = all.filter((m) => (m as Metric & { workflow_id?: number | null }).workflow_id === wf.id && !m.formula && !(m as { archived_at?: string | null }).archived_at);
  return { all, metrics, yearStart, when: workflowPeriod(metrics, today, yearStart) };
}

/** What a period of a Workflow still waits for, as ids: a value that is not there, one that is there and not locked, a
 * Checklist Task not done. For no reader yet (missing.ts). */
async function waitsFor(ws: string, wf: Flow, metrics: Metric[], p: SnapshotPeriod, today: string): Promise<KeptMissing> {
  const ids = metrics.map((m) => m.id);
  const [locked, there] = await Promise.all([
    allRows<{ metric_id: number }>((from, to) => db().from("period_states").select("metric_id").eq("workspace_id", ws).eq("period_start", p.start).eq("state", "locked").in("metric_id", ids).order("metric_id").range(from, to)),
    allRows<{ metric_id: number }>((from, to) => db().from("observations").select("id, metric_id").eq("workspace_id", ws).eq("period_start", p.start).in("metric_id", ids).order("id").range(from, to)),
  ]);
  const [isLocked, has] = [new Set(locked.map((r) => r.metric_id)), new Set(there.map((r) => r.metric_id))];
  return gatherMissing(ws, { metrics, p, today, flows: [wf.id], questions: false, stands: (m) => (isLocked.has(m.id) ? "in" : has.has(m.id) ? "waits" : "out") });
}

/** The last periods of a Workflow's Send Snapshot step, newest first, as the actor may see them; empty without a step, for
 * a Guest, and for a Workflow whose Metrics share no period of a week or longer. */
export async function snapshotStepStatus(actor: Actor, workflowId: number, opts: { today?: string } = {}): Promise<SnapshotStepPeriod[]> {
  const ws = actor.workspaceId;
  if (actor.role === "guest" || ws === DEMO_WORKSPACE_ID) return [];
  const wf = await flowOf(ws, workflowId);
  const step = wf && sendStep(wf.config);
  if (!wf || !step) return [];
  const today = opts.today ?? (await workspaceToday(ws));
  const { all, metrics, yearStart, when } = await askedOf(ws, wf, today);
  if (!when.ok || when.span === "day") return [];
  const mine = wf.owner_id === actor.personId;
  const [{ data: runs }, seenIds, boards, { data: owner }] = await Promise.all([
    db().from("workflow_step_runs").select("period_start, step_id, kind, ran_at, sent, snapshot_id").eq("workflow_id", wf.id).eq("workspace_id", ws).in("kind", ["send_snapshot", "snapshot_note"]),
    visibleMetricIds(ws, actor.personId, all),
    visibleDashboards(ws, actor.personId),
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", wf.owner_id).maybeSingle(),
  ]);
  const seen = all.filter((m) => seenIds.has(m.id));
  const board = boards.find((d) => d.id === step.dashboardId);
  const setUp = step.dashboardId > 0 && locks(wf.config);
  const able = setUp && !!owner && (await mayTakeSnapshot({ personId: wf.owner_id, workspaceId: ws, role: owner.role as Actor["role"] }, step.dashboardId));
  const began = step.addedOn ?? "";

  const out: SnapshotStepPeriod[] = [];
  let period = when.period;
  for (let n = 0; n <= PERIODS_SHOWN; n++, period = shiftPeriod(period, when.span, -1)) {
    const p = snapshotPeriod(when.span as SnapshotPeriodKind, period, yearStart);
    if (!p || p.end >= today) continue;
    const sent = (runs ?? []).find((r) => r.kind === "send_snapshot" && r.period_start === period);
    if (!sent && p.end < began) continue;
    const base: SnapshotStepPeriod = { period, label: p.label, state: "waiting", lines: [], latest: null, sentAt: null, people: null, snapshotId: null, why: null, dashboard: null, dashboardId: null, canAct: mine };
    if (sent) {
      // What was missing is read from the Snapshot by the rules of whoever opens it; who may not open it sees "sent" only.
      const was = sent.snapshot_id ? await missingOfSnapshot(actor, sent.snapshot_id as number) : null;
      out.push({ ...base, state: was?.lines.some((l) => l.kind !== "question") ? "gaps" : "sent", lines: was?.lines ?? [], sentAt: String(sent.ran_at), people: mine ? Number(sent.sent ?? 0) : null, snapshotId: was ? (sent.snapshot_id as number) : null, dashboardId: was ? step.dashboardId : null, canAct: false });
      continue;
    }
    const told = new Set((runs ?? []).filter((r) => r.kind === "snapshot_note" && r.period_start === period).map((r) => String(r.step_id)));
    const [kept, finished] = await Promise.all([waitsFor(ws, wf, metrics, p, today), periodFinishedAt(ws, wf.id, period)]);
    const lines = finished ? [] : await readMissing(actor, kept, { metrics: seen, now: null });
    const late = shiftPeriod(p.end, "day", MAX_WAIT_DAYS) < today;
    const draft = able && told.has("snapshot-wait") && (await writtenDraft(ws, step.dashboardId, p));
    const why: NotSentWhy | null = !setUp ? "setup" : board?.archived_at ? "archived" : !able ? "lost" : late ? "late" : draft ? "draft" : told.has("snapshot-failed") ? "failed" : null;
    out.push({ ...base, state: why ? "not_sent" : "waiting", why: !mine && (why === "draft" || why === "lost") ? null : why, lines, latest: why ? null : latestSend(p.end, anywayFor(step, p.end)), dashboard: board ? String(board.name) : null, canAct: mine && setUp && able && !draft && !board?.archived_at });
  }
  return out;
}

/** Whether the period's Closing Snapshot is still a draft. */
async function writtenDraft(ws: string, dashboardId: number, p: SnapshotPeriod): Promise<boolean> {
  const { data } = await db().from("dashboard_snapshots").select("id").eq("workspace_id", ws).eq("dashboard_id", dashboardId).eq("period_kind", p.kind).eq("period_start", p.start).eq("interim", false).is("deleted_at", null).is("shown_at", null).limit(1);
  return !!data?.length;
}

const REFUSAL: Record<Exclude<SendOutcome, "sent">, string> = {
  before: "This period cannot be sent.", setup: "Pick a dashboard first, and let the Workflow lock what it publishes.",
  no_period: "This Workflow has no such period.", not_over: "This period is not over yet.", late: "This period ended too long ago.",
  waiting: "This period is still waiting.", already: "This period was sent already.", blocked: "This cannot be sent now.",
  lost: "You no longer edit the dashboard, or no longer see every Metric on it. Pick the dashboard again.",
  draft: "The Snapshot of this period is a draft that somebody has written in. Show it first.",
  failed: "The Snapshot could not be taken. Look at the dashboard's Snapshots and try again.",
  archived: "This dashboard is archived. Bring it back to send its Snapshot.",
};

/** Closes a period of a Workflow and sends its Snapshot now, whatever is missing (the Snapshot lists it). The Workflow's
 * owner only; it is sent once and cannot be undone. */
export async function sendSnapshotNow(actor: Actor, workflowId: number, period: unknown, opts: { today?: string } = {}): Promise<void> {
  refuseInDemo(actor);
  const wf = await ownFlow(actor, workflowId);
  const today = opts.today ?? (await workspaceToday(actor.workspaceId));
  await periodOf(actor.workspaceId, wf, period, today);
  const came = await sendPeriodNow(actor.workspaceId, wf, String(period), actor.personId, today);
  if (came !== "sent") throw new Refused(REFUSAL[came]);
}

/** A period named by a browser: one of the Workflow's own that is over. */
async function periodOf(ws: string, wf: Flow, period: unknown, today: string): Promise<{ p: SnapshotPeriod; metrics: Metric[]; all: Metric[] }> {
  const { all, metrics, yearStart, when } = await askedOf(ws, wf, today);
  const p = when.ok && when.span !== "day" && typeof period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period) ? snapshotPeriod(when.span as SnapshotPeriodKind, period, yearStart) : null;
  if (!p || p.start !== period) throw new Refused(REFUSAL.no_period);
  if (p.end >= today) throw new Refused(REFUSAL.not_over);
  return { p, metrics, all };
}

/** Reminds everyone a period still waits for: who owes a value of a Metric the owner sees, and whose Checklist Task is open.
 * Nobody is reminded of the same thing twice within the rest every reminder has. Returns how many were reminded. */
export async function remindMissing(actor: Actor, workflowId: number, period: unknown, opts: { today?: string; at?: Date } = {}): Promise<number> {
  const ws = actor.workspaceId;
  const wf = await ownFlow(actor, workflowId);
  const today = opts.today ?? (await workspaceToday(ws));
  const at = opts.at ?? new Date();
  const { p, metrics, all } = await periodOf(ws, wf, period, today);
  const kept = await waitsFor(ws, wf, metrics, p, today);
  if (isComplete(kept)) return 0;
  const seen = await visibleMetricIds(ws, actor.personId, all);
  const owed = kept.values.filter((v) => !v.waits && seen.has(v.m)).map((v) => v.m);
  let reminded = 0;
  if (owed.length) {
    const { asked } = await askedOnMetrics(ws, new Map(metrics.filter((m) => owed.includes(m.id)).map((m) => [m.id, m])), 1, at);
    const mine = asked.filter((a) => a.start === p.start);
    for (const metricId of owed) {
      const them = mine.filter((a) => a.m.id === metricId);
      if (them.length) reminded += await remindSubmitters(actor, { metricId, start: p.start, submitterIds: them.map((a) => a.t.submitter_id), dueDay: them[0].due, at });
    }
  }
  const { data: tasks } = await db().from("actions").select("id, assignee_id").eq("workspace_id", ws).eq("workflow_id", wf.id).eq("purpose", "checklist").eq("period_start", p.start).neq("status", "closed").not("assignee_id", "is", null);
  for (const t of tasks ?? []) {
    if (t.assignee_id === actor.personId) continue;
    // Once an hour for a Task, whoever presses how often: the claim is made before anything is sent.
    if ((await claimSnapshotStep(ws, wf.id, `remind-${t.id}-${at.toISOString().slice(0, 13)}`, p.start, "snapshot_note")) === null) continue;
    await deliver({ kind: "reminder", actionId: t.id as number, senderId: actor.personId, recipientId: String(t.assignee_id), queue: true, source: { type: "workflow" } } as Parameters<typeof deliver>[0]);
    reminded++;
  }
  return reminded;
}
