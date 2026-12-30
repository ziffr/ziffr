// Approvals, decided Approvals and Snapshots brought in from a Workspace Export (spec 0111; GLOSSARY: Approval, Snapshot,
// Import). Run after the values, Locks, Workflows, Allowed ranges and dashboards of the file are in.
// An open Approval holds its value again, so it is in no number until the importing Owner decides it (the only person of the
// new Workspace who has an account). Nothing is delivered: no message leaves because of an Import.
// Security: the file is untrusted. Labels resolve only to things this Import made. The task goes to the importing Owner
// alone, never to a person the file names, and the recorded sender is a placeholder that is nobody, so no file can decide
// who may approve. A decision is a closed task only the Owner holds; the decider's name from the file stays plain words.
import { db } from "./db";
import type { Actor } from "./actor";
import { insertSealed } from "./sealed-columns";
import { setState } from "./workflow-engine";
import { cleanLine, importedDecisionText } from "./imported-decision";
import { workspaceToday } from "./workspace-clock";
import { sendingLimit } from "./sending-limit";
import { writeSnapshots } from "./workspace-import-snapshots";
import type { AfterTally } from "./workspace-import-after";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

type Of<K extends string> = Extract<WorkspaceExportRecord, { kind: K }>;
type Made = { id: number; derived: boolean } | undefined;

/** Who sent a held value: nobody of the new Workspace (the sender has no account), so the Owner may approve it. */
const UNKNOWN_SENDER = "00000000-0000-0000-0000-000000000000";

/** Stops the Import over a database fault: it is undone as a whole. */
function fail(error: { message: string } | null): never {
  console.error("An imported Approval could not be kept:", error?.message);
  throw new Error("An Approval could not be brought in.");
}

/** Holds one period's value for Approval again, with a task for the importing Owner. */
async function writeApproval(actor: Actor, r: Of<"approval">, metric: Made, tally: AfterTally): Promise<void> {
  if (!metric) return void tally.unknownReferences++;
  const ws = actor.workspaceId;
  // A forecast waits with itself (spec 0131), not through a period's state: its value record holds it.
  if (r.period > (await workspaceToday(ws))) return;
  const [state, latest, flow, open] = await Promise.all([
    db().from("period_states").select("state").eq("metric_id", metric.id).eq("period_start", r.period).maybeSingle(),
    db().from("observations").select("id, created_at").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", r.period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1),
    db().from("metrics").select("workflow_id, workflows!workflow_id(config)").eq("id", metric.id).eq("workspace_id", ws).maybeSingle(),
    db().from("actions").select("id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", r.period).eq("status", "open").eq("purpose", "approval").limit(1),
  ]);
  for (const q of [state, latest, flow, open]) if (q.error) fail(q.error);
  const value = latest.data?.[0];
  // A Locked period takes no hold: its value counts (the question was about a late value). The Owner is told.
  if (state.data?.state === "locked") return void tally.approvalsLeftOut++;
  if (open.data?.length) return;
  const config = (flow.data?.workflows as { config?: { steps?: { type: string }[] } } | null)?.config;
  const byWorkflow = !r.heldForRange && Boolean(config?.steps?.some((s) => s.type === "approve"));
  // Left out of every number: said so by the file, or no task could ever decide it (a Total or formula with no approving Workflow, no value).
  if (r.leftOut || (!byWorkflow && (metric.derived || !value))) {
    const note = cleanLine(r.text, 1000) || "Left out";
    const kept = await setState(metric.id, r.period, { state: "submitted", approval_step: null, approval_action_id: null, note, rejected: true });
    if (kept.error) fail(kept.error);
    tally.valuesKeptOut++;
    return;
  }
  const task: Record<string, unknown> = { metric_id: metric.id, period_start: r.period, asker_id: actor.personId, assignee_id: actor.personId, question: cleanLine(r.text, 1000) || "Approval requested", kind: "task", purpose: "approval" };
  if (!byWorkflow) {
    // With no Workflow to judge it, the task is the range task's kind: decided in one database step, tied to this very value.
    const recording = await db().from("value_recordings").insert({ workspace_id: ws, metric_id: metric.id, period_start: r.period, observation_id: value!.id, op: "insert", sender_id: actor.personId, refusal: "imported", history_mark: 0, value_count: 1, value_created_at: value!.created_at }).select("id").single();
    if (recording.error || !recording.data) fail(recording.error);
    const held = await db().rpc("hold_period_for_range", { p_metric: metric.id, p_period: r.period, p_recording: recording.data.id, p_hold: { approval_for: UNKNOWN_SENDER, note: null } });
    const mark = await db().rpc("range_value_mark", { p_metric: metric.id, p_period: r.period });
    if (held.error || held.data !== true || mark.error) fail(held.error ?? mark.error);
    task.held_recording_id = recording.data.id;
    task.held_value_mark = mark.data;
  }
  const [made] = (await insertSealed("actions", ws, [task], "id")) as { id: number }[];
  if (!made) fail(null);
  if (byWorkflow) {
    // A hold that was not saved would let the value count, so it stops the Import.
    const held = await setState(metric.id, r.period, { state: "approval", approval_step: 0, approval_action_id: made.id, approval_for: UNKNOWN_SENDER });
    if (held.error) fail(held.error);
  } else {
    const tied = await db().from("period_states").update({ approval_action_id: made.id }).eq("metric_id", metric.id).eq("period_start", r.period);
    if (tied.error) fail(tied.error);
  }
  tally.approvals++;
}

/** Keeps a decided Approval as a closed task of the importing Owner: it asks nothing and changes no value. */
export async function writeDecision(actor: Actor, r: Of<"decision">, metric: Made, tally: AfterTally): Promise<void> {
  if (!metric) return void tally.unknownReferences++;
  const by = cleanLine(r.by, 80) || undefined;
  try {
    await insertSealed("actions", actor.workspaceId, [{ metric_id: metric.id, period_start: r.period, asker_id: actor.personId, assignee_id: actor.personId, question: importedDecisionText(by, r.outcome), kind: "task", purpose: "approval", status: "closed", created_at: r.at, updated_at: r.at }]);
  } catch (e) {
    console.error("An imported decision could not be kept:", e instanceof Error ? e.message : e);
    tally.decisionsLeftOut++;
    return;
  }
  tally.decisions++;
}

/** How many figures of Snapshots an Import holds in memory at most: the file's own limits multiply to far more. */
export const MAX_HELD_FIGURES = 1_000_000;

/** What one Snapshot holds, counted against MAX_HELD_FIGURES: its figures, what each names as rested on, and the lists named. */
const weightOf = (r: Of<"snapshot">): number => r.figures.reduce((n, f) => n + 1 + (f.rests?.length ?? 0), 0) + (r.rests ?? []).reduce((n, e) => n + e.parts.length, 0);

/** What waits for the end of the file: open Approvals (they need the values, Locks and Allowed ranges) and Snapshots (their
 * Targets, and newest first). Bounded: one Approval per period, and only the newest Snapshots a dashboard may keep. Decided
 * Approvals rest on nothing but their Metric, so they are written as they are read (`writeDecision`). */
export class Held {
  private readonly approvals = new Map<string, Of<"approval">>();
  private readonly snapshots = new Map<string, Of<"snapshot">[]>();
  private figures = 0;

  approval(r: Of<"approval">): void {
    const key = `${r.metric}:${r.period}`;
    // One hold per period; of two, the one that leaves the value out wins.
    if (!this.approvals.has(key) || r.leftOut) this.approvals.set(key, r);
  }

  async snapshot(r: Of<"snapshot">, tally: AfterTally, budget = MAX_HELD_FIGURES): Promise<void> {
    const most = await sendingLimit("snapshotsPerDashboard");
    const list = this.snapshots.get(r.dashboard) ?? [];
    this.snapshots.set(r.dashboard, list);
    list.push(r);
    this.figures += weightOf(r);
    // Over the dashboard's limit, or over what is held in all: the oldest of this dashboard goes.
    while (list.length && (list.length > most || this.figures > budget)) {
      const oldest = list.reduce((a, b) => (b.takenAt < a.takenAt ? b : a));
      list.splice(list.indexOf(oldest), 1);
      this.figures -= weightOf(oldest);
      tally.snapshotsLeftOut++;
    }
  }

  /** Writes what was held; `metricOf` and `dashboardOf` know only what this Import made. `stillMine` throws once another
   * run or the sweep has taken the job, and is asked before each Approval and before the Snapshots. */
  async write(actor: Actor, metricOf: (label: string) => Made, dashboardOf: (label: string) => number | undefined, tally: AfterTally, stillMine: () => Promise<void> = async () => undefined): Promise<void> {
    for (const r of this.approvals.values()) {
      await stillMine();
      await writeApproval(actor, r, metricOf(r.metric), tally);
    }
    await stillMine();
    await writeSnapshots(actor, [...this.snapshots.values()].flat(), dashboardOf, metricOf, tally);
  }
}
