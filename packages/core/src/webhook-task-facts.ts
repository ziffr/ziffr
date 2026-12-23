// What a full Task message says beyond its title (GLOSSARY: Webhook, Personal Webhook, Task, Thread; specs 0034 and 0037): the
// value and target of the Task's period, the periods before it, the latest Thread comment and the Workspace's name, loaded at
// the moment of sending. SECURITY (AGENTS.md rule 3): call it only for a message the receiver hears in full (the caller judged
// sight with webhookMayHear or personalWebhookMayHear). A number goes out only where it is final: never one that waits for
// Approval or a Self-check, is flagged, was rejected or is still a running total. A Personal Webhook's sums are worked out from
// the parts its person sees; the comment is people's words, never a proposed Correction, and none for an Approval or Self-check.
import { writePeriod } from "@ziffr/figures";
import { visibleToPrograms } from "./access";
import { alertContext } from "./alert-firing";
import { targetFor } from "./compare";
import { db } from "./db";
import { hiddenFromOutsiders } from "./derived-offered";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { owningStart, periodEnd, shiftPeriod, type YearStart } from "./periods";
import { openNames, openRows } from "./sealed-columns";
import { restsOnTotal } from "./totals";
import type { Period, Point } from "./types";
import { metricSeenByEveryone } from "./visibility";
import { isFinalState } from "./value-state";
import { getSeriesOf, getSeriesValues, withInputs } from "./workspace-data";

/** How many earlier periods a Task message names. */
export const HISTORY_PERIODS = 3;

const PERIOD_ORDER: readonly Period[] = ["day", "week", "month", "quarter", "year"];

/** What a full Task message adds, everything already written as text. */
export type TaskFacts = {
  periodLabel: string; dueLabel: string | null; workspaceName: string;
  value: string | null; target: string | null; figures: string | null;
  /** The day the value was last recorded; only beside a value. */
  valueUpdated: { date: string; label: string } | null;
  history: { period: string; label: string; value: string; target: string | null }[];
  comment: { author: string; text: string } | null;
};

/** Whether the Metric is shared with the Everyone Group now: the Groups and the Metric's Shares, as stored. */
export async function seenByEveryone(ws: string, metricId: number): Promise<boolean> {
  const [{ data: groups }, { data: shares }] = await Promise.all([
    db().from("groups").select("id, name, everyone").eq("workspace_id", ws).eq("everyone", true),
    db().from("shares").select("id, object_type, object_id, user_id, role, group_id").eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", metricId).not("group_id", "is", null),
  ]);
  const inWs = <T extends object>(rows: T[] | null) => (rows ?? []).map((r) => ({ ...r, workspace_id: ws }));
  return metricSeenByEveryone(ws, metricId, inWs(groups as never[]).map((g) => ({ ...(g as object), members: [] })) as never, inWs(shares as never[]) as never);
}

/** The facts of one Task for a receiver who hears it in full; `personId` is a Personal Webhook's person, none for a Workspace Webhook. */
export async function taskFacts(ws: string, task: { actionId: number; metricId: number; period: string; due: string | null; purpose: unknown }, personId?: string): Promise<TaskFacts> {
  const [ctx, yearStart, { data: workspace }] = await Promise.all([alertContext(ws), yearStartOf(ws), db().from("workspaces").select("name").eq("id", ws).maybeSingle()]);
  const m = ctx.metrics.find((x) => x.id === task.metricId);
  const out: TaskFacts = {
    periodLabel: m && task.period ? writePeriod(task.period, m.period, yearStart) : "",
    dueLabel: task.due ? writePeriod(task.due, "day", yearStart, true) : null,
    workspaceName: String(workspace?.name ?? ""), value: null, target: null, figures: null, valueUpdated: null, history: [], comment: null,
  };
  if (!m) return out;
  const vouching = task.purpose === "approval" || task.purpose === "self_check";
  if (!vouching) out.comment = await latestComment(ws, task.actionId);
  // No numbers for an archived Metric, or a Derived one whose inputs are withheld.
  if (m.archived_at || (m as { inputs_withheld?: boolean }).inputs_withheld || !task.period) return out;
  // Hearing the Task is not seeing the Metric: a Personal Webhook's person gets numbers only for a Metric they see (the
  // people on a Thread read it without that). And numbers calculated over offered ones that may not leave the members
  // leave by no Webhook (spec 0104).
  const sight = personId === undefined ? null : await visibleToPrograms(ws, personId, ctx.metrics);
  if (sight ? !sight.has(m.id) : (await hiddenFromOutsiders(ws, ctx.metrics)).has(m.id)) return out;
  // A Workspace Webhook gives no reader, so a Total, and a formula over one, has no series at all: it may carry only what
  // every Member sees, and no sum of parts is judged for them. Only a Personal Webhook's person has sums worked out.
  const aims: Record<number, Point[]> = {};
  const series = (await getSeriesOf(ws, ctx.metrics, [m.id], {}, sight && restsOnTotal(m) ? { sees: (id) => sight.has(id), aims } : undefined))[m.slug] ?? [];
  // Read after the values, so a value that arrived in between is judged by the state it came with. Fail closed.
  const { data: states, error } = await db().from("period_states").select("metric_id, period_start, state, rejected").eq("workspace_id", ws).in("metric_id", withInputs(ctx.metrics, [m.id]));
  if (error) throw new Error("The period states could not be read.", { cause: error });
  // An input's period that is not final holds back the Metric's own period it counts in (a month its quarter).
  const open = new Set<string>();
  for (const s of states ?? []) {
    if (isFinalState(s.state) && s.state !== "asked" && s.rejected !== true) continue;
    const own = ctx.metrics.find((x) => x.id === s.metric_id)?.period;
    // An input with longer periods than the Metric cannot be placed in one of them: no numbers then.
    if (!own || PERIOD_ORDER.indexOf(own) > PERIOD_ORDER.indexOf(m.period)) return out;
    open.add(own === m.period ? String(s.period_start) : owningStart(String(s.period_start), own, m.period, yearStart));
  }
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
    // SECURITY: the day says when a value arrived. A Personal Webhook's person learns it only of Metrics they see; a
    // Workspace Webhook only when every Metric the number rests on is Everyone's (the caller checked the Metric itself).
    const read = withInputs(ctx.metrics, [m.id]);
    if (restsOnTotal(m)) {
      const { data } = await db().from("total_parts").select("part_id").eq("workspace_id", ws).in("total_id", read);
      read.push(...(data ?? []).map((p) => Number(p.part_id)));
    }
    const inputs = sight ? [] : await Promise.all(read.filter((id) => id !== m.id).map((id) => seenByEveryone(ws, id)));
    const day = inputs.every(Boolean) ? await lastRecorded(ws, ctx.metrics, read.filter((id) => !sight || sight.has(id)), task.period, m.period, yearStart) : null;
    if (day) out.valueUpdated = { date: day, label: writePeriod(day, "day", yearStart, true) };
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

// The day (UTC) of the newest value recorded in one period of these Metrics, their shorter periods included.
async function lastRecorded(ws: string, metrics: readonly { id: number; period: Period }[], ids: number[], period: string, span: Period, yearStart: YearStart): Promise<string | null> {
  // A week counted in this period may start before it.
  const { data } = await db().from("observations").select("metric_id, period_start, created_at").eq("workspace_id", ws).in("metric_id", ids)
    .gte("period_start", shiftPeriod(period, "day", -6)).lte("period_start", periodEnd(period, span)).order("created_at", { ascending: false }).limit(500);
  const newest = (data ?? []).find((o) => {
    const own = metrics.find((x) => x.id === o.metric_id)?.period;
    return !!own && (own === span ? String(o.period_start) === period : owningStart(String(o.period_start), own, span, yearStart) === period);
  });
  return newest ? new Date(String(newest.created_at)).toISOString().slice(0, 10) : null;
}

// The newest words of the Task's Thread and who wrote them, by name only. A proposed Correction names a value nobody has
// accepted, so such a message is passed over.
async function latestComment(ws: string, actionId: number): Promise<TaskFacts["comment"]> {
  const { data } = await db().from("thread_messages").select("id, author_id, body").eq("action_id", actionId).is("correction_status", null).eq("status_line", false).order("id", { ascending: false }).limit(1);
  if (!data?.length) return null;
  const [message] = await openRows("thread_messages", ws, data as Record<string, unknown>[]);
  if (typeof message?.body !== "string" || !message.body.trim()) return null;
  const [author] = await openNames(ws, (await db().from("profiles").select("id, name").eq("id", String(message.author_id))).data ?? []);
  return { author: String(author?.name ?? ""), text: message.body };
}
