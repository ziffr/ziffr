// Values held outside a Metric's Allowed range, grouped for the person who must decide them (GLOSSARY: Approval, Held value,
// Allowed range; spec 0107, ticket 4b, #2580). Each held period keeps its own task; this module only (1) folds the tasks of
// one Metric into one row of Home's Waiting for you and (2) decides several of them in one press, each one through the same
// per-value core functions as a single decision, so the value mark, who may decide and the audit are checked again per value.
// Security: the range, the values and who sent them are shown only for a Metric the person sees now; otherwise the tasks stay
// separate rows, as before. "Approve all" acts only on the task ids the person was shown (at most 100), never on "every
// value of the Metric", so a value that changed meanwhile (its task was made again, with a new id) is not approved blindly.
import type { Actor } from "./actor";
import { db } from "./db";
import { visibleMetricIds } from "./access";
import { rangeWords } from "./allowed-range";
import { formatValue } from "./format";
import { periodLabel } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { numberStyleOf } from "./workspace-settings";
import { openNames, openRows } from "./sealed-columns";
import { currentValue, noticeSentBack, rangeForWrite, type SentBackBatch } from "./range-hold";
import { Forbidden, Refused } from "./actor";
import { approveValue, sendValueBack } from "./workflows";
import type { WaitingRow } from "./waiting-for-you";
import type { Metric } from "./types";

/** The most values one group lists and one press decides. */
export const MOST_HELD_TOGETHER = 100;
/** What the core says when a value changed after the task was made (range-hold.ts). */
const CHANGED = "The value changed. Look at it again.";

/** Two or more values of one Metric that wait for the person: the reason once, then each value with who sent it. */
export type HeldGroup = {
  reason: string;
  values: { actionId: number; period: string; value: string; sentBy: string | null }[];
  /** How many more wait beyond the ones listed (a press decides the listed ones only). */
  more: number;
};

/** What a press on "Approve all" or "Reject all" did, in numbers and in words for the person. */
export type HeldDecision = { decided: number; changed: number; refused: number; words: string };

/** The task ids a browser sent: whole positive numbers, no repeats, at most 100. Anything else is refused. */
export function cleanHeldIds(input: unknown): number[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MOST_HELD_TOGETHER) throw new Error("Choose from one to 100 values.");
  const ids = input.map((v) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : NaN));
  if (ids.some(Number.isNaN)) throw new Error("Choose from one to 100 values.");
  return [...new Set(ids)];
}

/** The words after a press. Plain, and honest about the values it left alone. */
export function heldDecisionWords(decision: "approve" | "reject", t: { decided: number; changed: number; refused: number }, reason: string | null): string {
  const n = (k: number) => `${k} value${k === 1 ? "" : "s"}`;
  const parts = [t.decided ? `${decision === "approve" ? "Approved" : "Rejected"} ${n(t.decided)}.` : `Nothing was ${decision === "approve" ? "approved" : "rejected"}.`];
  if (t.changed) parts.push(`${n(t.changed)} changed or ${t.changed === 1 ? "was" : "were"} already decided, so ${t.changed === 1 ? "it was" : "they were"} left for you to look at again.`);
  if (t.refused) parts.push(`${n(t.refused)} could not be ${decision === "approve" ? "approved" : "rejected"}${reason ? `: ${reason}` : ""}.`);
  return parts.join(" ");
}

/** The refusals of the core's own decision paths, which are written for people (range-hold.ts, workflow-engine.ts). */
const KNOWN_REASONS = [/^Nobody approves (their own|a value they entered)/, /^This approval is not yours, or it is done\.$/, /^This value is not waiting for this approval\.$/, /^The decision could not be saved\. Try again\.$/, /^Say what they should check\.$/];

/** The words of an error only when it is a known refusal; null for anything else, whose text must never reach a browser. */
function peopleReason(e: unknown): string | null {
  if (e instanceof Forbidden) return e.message === "Forbidden" ? "You may not do that here." : e.message;
  if (e instanceof Refused) return e.message;
  if (e instanceof Error && Object.getPrototypeOf(e) === Error.prototype && KNOWN_REASONS.some((r) => r.test(e.message))) return e.message;
  return null;
}

type Task = { id: number; metric_id: number; period_start: string };

/** The person's own open range tasks among `ids`. Chunked so a long list never makes a long address. */
async function ownRangeTasks(actor: Actor, ids: number[]): Promise<Task[]> {
  const out: Task[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db().from("actions").select("id, metric_id, period_start").eq("workspace_id", actor.workspaceId).eq("assignee_id", actor.personId).eq("purpose", "approval").eq("status", "open").not("held_recording_id", "is", null).in("id", ids.slice(i, i + 200));
    if (error) throw new Error("The values could not be read. Try again in a moment.");
    out.push(...((data ?? []) as Task[]).filter((t) => t.metric_id !== null));
  }
  return out;
}

/** Folds the Approval rows of two or more held values of one Metric into one row each. Rows that are not such Approvals, a
 * Metric the person does not see, and a Metric with one held value stay as they are. */
export async function groupHeldRows(actor: Actor, rows: WaitingRow[]): Promise<WaitingRow[]> {
  const idOf = (r: WaitingRow) => (r.kind === "approval" ? /^\/actions\/(\d{1,15})$/.exec(r.path)?.[1] : undefined);
  const ids = rows.map(idOf).filter((v): v is string => v !== undefined).map(Number);
  if (!ids.length) return rows;
  const byMetric = new Map<number, Task[]>();
  for (const t of await ownRangeTasks(actor, ids)) byMetric.set(t.metric_id, [...(byMetric.get(t.metric_id) ?? []), t]);
  const many = [...byMetric].filter(([, tasks]) => tasks.length >= 2);
  if (!many.length) return rows;
  const ws = actor.workspaceId;
  const { data } = await db().from("metrics").select("*").eq("workspace_id", ws).in("id", many.map(([id]) => id));
  const metrics = (await openRows("metrics", ws, (data ?? []) as Record<string, unknown>[])) as unknown as Metric[];
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const folded = new Map<number, WaitingRow>(); // first task id of a group -> its row
  const dropped = new Set<number>();
  for (const m of metrics.filter((x) => seen.has(x.id))) {
    const tasks = byMetric.get(m.id)!.sort((a, b) => a.period_start.localeCompare(b.period_start) || a.id - b.id);
    const shown = tasks.slice(0, MOST_HELD_TOGETHER);
    const [range, style, yearStart, states] = await Promise.all([
      rangeForWrite(ws, m.id), numberStyleOf(ws), yearStartFor(ws, m.period),
      db().from("period_states").select("period_start, approval_for").eq("metric_id", m.id).in("period_start", shown.map((t) => t.period_start)),
    ]);
    const { data: people } = await db().from("profiles").select("id, name").in("id", [...new Set((states.data ?? []).map((s) => s.approval_for as string | null).filter((p): p is string => Boolean(p)))]);
    const names = new Map((await openNames(ws, people ?? [])).map((p) => [p.id as string, String(p.name)]));
    const sender = new Map((states.data ?? []).map((s) => [s.period_start as string, s.approval_for ? names.get(s.approval_for as string) ?? null : null]));
    const values = await Promise.all(shown.map(async (t) => {
      const v = await currentValue(ws, m.id, t.period_start);
      return { actionId: t.id, period: periodLabel(t.period_start, m.period, yearStart), value: v === null ? "no number" : formatValue(m, v, style), sentBy: sender.get(t.period_start) ?? null };
    }));
    const members = rows.filter((r) => tasks.some((t) => idOf(r) === String(t.id)));
    const first = members[0];
    folded.set(Number(idOf(first)), {
      ...first, title: `${m.name}: ${tasks.length} values outside the allowed range`, items: tasks.length, button: "Review",
      date: members.map((r) => r.date).filter((d): d is string => d !== null).sort()[0] ?? null,
      overdue: members.some((r) => r.overdue), overdueWorkingDays: Math.max(...members.map((r) => r.overdueWorkingDays)),
      held: { reason: `outside the allowed range (${rangeWords(range)})`, values, more: tasks.length - shown.length },
    });
    for (const r of members.slice(1)) dropped.add(Number(idOf(r)));
  }
  return rows.flatMap((r) => { const id = Number(idOf(r)); return dropped.has(id) ? [] : [folded.get(id) ?? r]; });
}

/** Approves or rejects the held values the person was shown, each through the single-value core function (the value mark,
 * who may decide and the audit are checked per value). A value that changed, or was decided meanwhile, is skipped and counted;
 * nothing here approves a value the person did not see. Reject needs the note the single "send back" needs. */
export async function decideHeldValues(actor: Actor, actionIds: unknown, decision: "approve" | "reject", note = ""): Promise<HeldDecision> {
  const ids = cleanHeldIds(actionIds);
  if (decision === "reject" && !String(note ?? "").trim()) throw new Error("Say what they should check.");
  const tasks = await ownRangeTasks(actor, ids);
  if (new Set(tasks.map((t) => t.metric_id)).size > 1) throw new Error("Choose the values of one Metric.");
  const t = { decided: 0, changed: ids.length - tasks.length, refused: 0 };
  let reason: string | null = null;
  const batch: SentBackBatch = { metricName: "", bySender: new Map() };
  for (const task of tasks) {
    try {
      if (decision === "approve") await approveValue(actor, task.id); else await sendValueBack(actor, task.id, String(note), undefined, batch);
      t.decided++;
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      if (why === CHANGED) t.changed++;
      else {
        t.refused++;
        // Only reasons the single decision already shows people; anything else is logged here and never shown.
        const shown = peopleReason(e);
        // Name and message only: a database error's details or hint can carry row values (a held number).
        if (shown === null) console.error("A held value could not be decided:", e instanceof Error ? `${e.name}: ${e.message}` : "unknown");
        reason ??= shown ?? "Something went wrong";
      }
    }
  }
  if (decision === "reject" && batch.bySender.size) await noticeSentBack(actor.workspaceId, actor.personId, batch, String(note).trim().slice(0, 1000));
  return { ...t, words: heldDecisionWords(decision, t, reason) };
}
