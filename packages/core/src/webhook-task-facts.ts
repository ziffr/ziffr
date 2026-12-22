// What a full Task message says beyond its title (GLOSSARY: Webhook, Personal Webhook, Task, Thread; specs 0034 and 0037): the
// value and target of the Task's period, the periods before it, the latest Thread comment and the Workspace's name, loaded at
// the moment of sending. SECURITY (AGENTS.md rule 3): call it only for a message the receiver hears in full (the caller judged
// sight with webhookMayHear or personalWebhookMayHear). A number goes out only where it is final: never one that waits for
// Approval or a Self-check, is flagged, was rejected or is still a running total. A Personal Webhook's sums are worked out from
// the parts its person sees; the comment is people's words, never a proposed Correction, and none for an Approval or Self-check.
import { writePeriod } from "@ziffr/figures";
import { visibleMetricIds } from "./access";
import { alertContext } from "./alert-firing";
import { targetFor } from "./compare";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { openNames, openRows } from "./sealed-columns";
import { restsOnTotal } from "./totals";
import type { Point } from "./types";
import { isFinalState } from "./value-state";
import { getSeriesOf, getSeriesValues, withInputs } from "./workspace-data";

/** How many earlier periods a Task message names. */
export const HISTORY_PERIODS = 3;

/** What a full Task message adds, everything already written as text. */
export type TaskFacts = {
  periodLabel: string; dueLabel: string | null; workspaceName: string;
  value: string | null; target: string | null; figures: string | null;
  history: { period: string; label: string; value: string; target: string | null }[];
  comment: { author: string; text: string } | null;
};

/** The facts of one Task for a receiver who hears it in full; `personId` is a Personal Webhook's person, none for a Workspace Webhook. */
export async function taskFacts(ws: string, task: { actionId: number; metricId: number; period: string; due: string | null; purpose: unknown }, personId?: string): Promise<TaskFacts> {
  const [ctx, yearStart, { data: workspace }] = await Promise.all([alertContext(ws), yearStartOf(ws), db().from("workspaces").select("name").eq("id", ws).maybeSingle()]);
  const m = ctx.metrics.find((x) => x.id === task.metricId);
  const out: TaskFacts = {
    periodLabel: m && task.period ? writePeriod(task.period, m.period, yearStart) : "",
    dueLabel: task.due ? writePeriod(task.due, "day", yearStart, true) : null,
    workspaceName: String(workspace?.name ?? ""), value: null, target: null, figures: null, history: [], comment: null,
  };
  if (!m) return out;
  const vouching = task.purpose === "approval" || task.purpose === "self_check";
  if (!vouching) out.comment = await latestComment(ws, task.actionId);
  // No numbers for an archived Metric, or a Derived one whose inputs are withheld.
  if (m.archived_at || (m as { inputs_withheld?: boolean }).inputs_withheld || !task.period) return out;

  const sight = personId !== undefined && restsOnTotal(m) ? await visibleMetricIds(ws, personId, ctx.metrics) : null;
  const aims: Record<number, Point[]> = {};
  const series = (await getSeriesOf(ws, ctx.metrics, [m.id], {}, sight ? { sees: (id) => sight.has(id), aims } : undefined))[m.slug] ?? [];
  // Read after the values, so a value that arrived in between is judged by the state it came with. Fail closed.
  const { data: states, error } = await db().from("period_states").select("period_start, state, rejected").eq("workspace_id", ws).in("metric_id", withInputs(ctx.metrics, [m.id]));
  if (error) throw new Error("The period states could not be read.", { cause: error });
  const open = new Set((states ?? []).filter((s) => !isFinalState(s.state) || s.state === "asked" || s.rejected === true).map((s) => String(s.period_start)));
  const { targets } = await getSeriesValues(ws, [m.id]);
  const own = m.total?.targets === "parts" ? aims[m.id] ?? [] : targets[m.id];
  const at = (n: number) => formatValue(m, n, ctx.style);
  const aim = (period: string) => {
    const t = targetFor(m, period, own);
    const [value, min, max] = [t.value, t.min, t.max].map((x) => (x === null ? null : Number(x)));
    return { value, text: value !== null ? at(value) : min !== null && max !== null ? `${at(min)} to ${at(max)}` : min !== null ? `at least ${at(min)}` : max !== null ? `at most ${at(max)}` : null };
  };
  const final = series.flatMap((p) => (p.value === null || open.has(p.period) ? [] : [{ period: p.period, value: Number(p.value) }]));
  const now = final.find((p) => p.period === task.period);
  const target = aim(task.period);
  out.target = target.text;
  if (now) {
    out.value = at(now.value);
    const share = target.value !== null && target.value > 0 ? `${Math.round((now.value / target.value) * 100)} %` : null;
    out.figures = target.value !== null ? `${out.value} of ${target.text} target${share ? ` (${share})` : ""}` : target.text ? `${out.value} (target ${target.text})` : out.value;
  }
  out.history = final.filter((p) => p.period < task.period).sort((a, b) => b.period.localeCompare(a.period)).slice(0, HISTORY_PERIODS).map((p) => {
    const short = writePeriod(p.period, m.period, yearStart, true);
    // Within the Task's own year a month is named alone.
    const label = m.period === "month" && p.period.slice(0, 4) === task.period.slice(0, 4) ? short.split(" ")[0] : short;
    return { period: p.period, label, value: at(p.value), target: aim(p.period).text };
  });
  return out;
}

// The newest words of the Task's Thread and who wrote them, by name only. A proposed Correction names a value nobody has
// accepted, so such a message is passed over.
async function latestComment(ws: string, actionId: number): Promise<TaskFacts["comment"]> {
  const { data } = await db().from("thread_messages").select("id, author_id, body").eq("action_id", actionId).is("correction_status", null).order("id", { ascending: false }).limit(1);
  if (!data?.length) return null;
  const [message] = await openRows("thread_messages", ws, data as Record<string, unknown>[]);
  if (typeof message?.body !== "string" || !message.body.trim()) return null;
  const [author] = await openNames(ws, (await db().from("profiles").select("id, name").eq("id", String(message.author_id))).data ?? []);
  return { author: String(author?.name ?? ""), text: message.body };
}
