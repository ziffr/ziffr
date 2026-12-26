// What is missing in a period, and what a Snapshot was taken without (GLOSSARY: Closing Snapshot, Send Snapshot, Checklist
// Item, Question; spec 0139): values that are not in, Checklist Tasks not done and Questions still open. Two steps, kept
// apart on purpose. `gatherMissing` finds it without asking who will read it, and gives ids only; a Snapshot keeps that.
// `readMissing` turns ids into lines for ONE reader, by the rules of today: a value only of a Metric they see in the
// Snapshot, a Task or a Question only when they may read that Thread, a name only when they may see that person (a Guest
// sees only their own). Whatever is left out is left out silently: the reader is not told that there is more.
import { getGroups, peopleFor, threadReader } from "./access";
import type { Actor } from "./actor";
import { mayReadItem, tickItems } from "./checklist-rules";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { isComplete, MAX_MISSING, type KeptMissing, type KeptMissingTask, type KeptMissingValue, type MissingLine } from "./missing-rules";
import { daysBetween } from "./overdue-board-rules";
import { periodEnd } from "./periods";
import { askedOnMetrics } from "./schedule";
import { openRows } from "./sealed-columns";
import { isNotApplicable, isRating } from "./rating-reader";
import { metricPeriodsIn, type SnapshotPeriod } from "./snapshot-periods";
import { openWorkflowRows } from "./workflow-rows";
import { addWorkingDays } from "./workflow-rules";
import { allRows } from "./workspace-data";
import type { CanvasData, Metric, WorkflowConfig } from "./types";

/** How a value stands when missing ones are looked for: there, there but waiting for approval, or not there. */
export type ValueStands = "in" | "waits" | "out";

/** A Metric as missing values are looked for. */
type Asked = Pick<Metric, "id" | "period" | "kind" | "formula" | "archived_at" | "created_at"> & { workflow_id?: number | null };

/** What is missing for these Metrics in a period: ids only, for no reader yet. Calculated and archived Metrics ask for
 * nothing. A Metric someone is asked for (it has a Workflow) misses every period without a value; any other only when
 * the whole period has none, so a daily Metric filled from outside with a gap is no list of days. `flows` adds Workflows
 * whose Checklist counts though none of these Metrics is theirs. It checks no Actor: `readMissing` does. */
export async function gatherMissing(ws: string, what: { metrics: Metric[]; p: SnapshotPeriod; stands: (m: Metric, start: string) => ValueStands; today: string; flows?: number[]; questions?: boolean }): Promise<KeptMissing> {
  const { p, today } = what;
  const yearStart = await yearStartOf(ws);
  const metrics = what.metrics.filter((m) => !(m as Asked).formula && !(m as Asked).archived_at);
  const gaps = new Map<number, { out: string[]; waits: string[] }>();
  const answered = await notApplicable(ws, metrics.filter(isRating), p);
  for (const m of metrics) {
    const starts = metricPeriodsIn(m.period, p, yearStart).filter((s) => periodEnd(s, m.period) >= String((m as Asked).created_at ?? "").slice(0, 10));
    const by = { out: starts.filter((s) => what.stands(m, s) === "out" && !answered.has(`${m.id}:${s}`)), waits: starts.filter((s) => what.stands(m, s) === "waits") };
    if (!(m as Asked).workflow_id && by.out.length < starts.length) by.out = [];
    if (by.out.length || by.waits.length) gaps.set(m.id, by);
  }
  const flowIds = [...new Set([...metrics.flatMap((m) => ((m as Asked).workflow_id ? [Number((m as Asked).workflow_id)] : [])), ...(what.flows ?? [])])];
  const [owed, tasks, questions] = await Promise.all([
    owedOn(ws, metrics.filter((m) => gaps.get(m.id)?.out.length)),
    missingTasks(ws, flowIds, p, today),
    what.questions === false ? Promise.resolve([]) : openQuestions(ws, metrics.map((m) => m.id), p),
  ]);
  const values: KeptMissingValue[] = [...gaps].flatMap(([m, g]) => {
    const asked = owed.filter((o) => o.m === m && g.out.includes(o.start));
    const out: KeptMissingValue[] = g.out.length ? [{ m, starts: g.out, by: [...new Set(asked.map((o) => o.by))], late: Math.max(0, ...asked.map((o) => daysBetween(o.due, today))) }] : [];
    return g.waits.length ? [...out, { m, starts: g.waits, by: [], late: 0, waits: true as const }] : out;
  });
  return { at: today, values: values.slice(0, MAX_MISSING), tasks: tasks.slice(0, MAX_MISSING), questions: questions.slice(0, MAX_MISSING) };
}

/** The periods of these Ratings answered "Not applicable", as `metric:start`. A Snapshot's numbers leave such an answer
 * out (rating-reader.ts), yet the period is answered and its value is not missing (spec 0122). */
async function notApplicable(ws: string, ratings: Metric[], p: SnapshotPeriod): Promise<Set<string>> {
  if (!ratings.length) return new Set();
  const rows = await allRows<{ id: number; metric_id: number; period_start: string; value: number | null }>((from, to) => db().from("observations").select("id, metric_id, period_start, value, value_sealed").eq("workspace_id", ws).in("metric_id", ratings.map((m) => m.id)).gte("period_start", p.start).lte("period_start", p.end).order("id").range(from, to));
  const open = (await openRows("observations", ws, rows)) as unknown as typeof rows;
  return new Set(open.filter((r) => isNotApplicable(Number(r.value))).map((r) => `${r.metric_id}:${r.period_start}`));
}

/** Who still owes a value of these Metrics, by period. */
async function owedOn(ws: string, metrics: Metric[]): Promise<{ m: number; start: string; by: string; due: string }[]> {
  if (!metrics.length) return [];
  const { asked } = await askedOnMetrics(ws, new Map(metrics.map((m) => [m.id, m])), 1, new Date());
  return asked.map((a) => ({ m: a.m.id, start: a.start, by: a.t.submitter_id, due: a.due }));
}

/** The Checklist Tasks of some Workflows not done in a period, the ones not given out yet included: an item that was there
 * when its period ended and names someone still in the Workspace (the rule of the Finished Period, period-finished.ts). */
async function missingTasks(ws: string, flowIds: number[], p: SnapshotPeriod, today: string): Promise<KeptMissingTask[]> {
  if (!flowIds.length) return [];
  const [flows, rows, asked, members, yearStart] = await Promise.all([
    db().from("workflows").select("id, config, created_at").eq("workspace_id", ws).in("id", flowIds).then((r) => openWorkflowRows(ws, r.data)),
    allRows<{ workflow_id: number; checklist_item_id: string; period_start: string; status: string; assignee_id: string | null; due_date: string | null }>((from, to) => db().from("actions").select("workflow_id, checklist_item_id, period_start, status, assignee_id, due_date").eq("workspace_id", ws).eq("purpose", "checklist").in("workflow_id", flowIds).gte("period_start", p.start).lte("period_start", p.end).order("id").range(from, to)),
    allRows<{ workflow_id: number; period: Metric["period"] }>((from, to) => db().from("metrics").select("id, workflow_id, period").eq("workspace_id", ws).in("workflow_id", flowIds).is("formula", null).is("archived_at", null).order("id").range(from, to)),
    allRows<{ user_id: string }>((from, to) => db().from("memberships").select("user_id").eq("workspace_id", ws).order("user_id").range(from, to)),
    yearStartOf(ws),
  ]);
  const here = new Set(members.map((m) => m.user_id));
  const out: KeptMissingTask[] = rows.filter((t) => t.status !== "closed").map((t) => ({ w: t.workflow_id, item: t.checklist_item_id, p: t.period_start, by: t.assignee_id, late: t.due_date ? Math.max(0, daysBetween(t.due_date, today)) : 0 }));
  const given = new Set(rows.map((t) => `${t.workflow_id}:${t.checklist_item_id}:${t.period_start}`));
  for (const f of flows) {
    const spans = [...new Set(asked.filter((m) => m.workflow_id === f.id).map((m) => m.period))];
    // Metrics of more than one period give the Workflow none, and it gives out no Tasks.
    if (spans.length !== 1) continue;
    const items = tickItems((f.config as WorkflowConfig).steps ?? []).filter((i) => i.assignee && here.has(i.assignee));
    for (const start of metricPeriodsIn(spans[0], p, yearStart)) {
      const end = periodEnd(start, spans[0]);
      if (end < String(f.created_at ?? "").slice(0, 10)) continue;
      for (const i of items) if ((i.addedOn ?? "") <= end && !given.has(`${f.id}:${i.id}:${start}`)) out.push({ w: f.id as number, item: i.id, p: start, by: i.assignee as string, late: Math.max(0, daysBetween(addWorkingDays(end, i.dueWorkingDays), today)) });
    }
  }
  return out;
}

/** The Questions people asked about these Metrics' periods in a period that nobody has answered. */
async function openQuestions(ws: string, metricIds: number[], p: SnapshotPeriod): Promise<number[]> {
  if (!metricIds.length) return [];
  const rows = await allRows<{ id: number }>((from, to) => db().from("actions").select("id").eq("workspace_id", ws).eq("kind", "question").is("purpose", null).eq("status", "open").in("metric_id", metricIds).gte("period_start", p.start).lte("period_start", p.end).order("id").range(from, to));
  return rows.map((r) => r.id);
}

type Thread = { id: number; workspace_id: string; metric_id: number | null; period_start: string; workflow_id: number | null; checklist_item_id: string | null; question: string | null; asker_id: string | null; assignee_id: string | null; previous_assignee_id: string | null; read_group_id: number | null; status: string; updated_at: string };
const THREAD = "id, workspace_id, metric_id, period_start, workflow_id, checklist_item_id, question, asker_id, assignee_id, previous_assignee_id, read_group_id, status, updated_at";

/** What was missing as one reader may read it. `metrics` are the Metrics this reader sees (of a Snapshot: what `forReader`
 * gave them), `now` their view of the values recorded today, for what arrived since. With `valuesOnly` (an Access Key, a
 * program) Tasks and Questions stay out and nobody is named. */
export async function readMissing(actor: Actor, kept: KeptMissing | null, what: { metrics: Metric[]; now: Pick<CanvasData, "series" | "pending" | "metrics"> | null; valuesOnly?: boolean }): Promise<MissingLine[]> {
  if (isComplete(kept) || !kept) return [];
  // A Guest gets the missing values only, as a program does: not who was asked, no Questions and no Tasks of the team.
  const valuesOnly = what.valuesOnly || actor.role === "guest";
  const ws = actor.workspaceId;
  const seen = new Map(what.metrics.map((m) => [m.id, m]));
  const live = new Map((what.now?.metrics ?? []).map((m) => [m.id, m]));
  const values = kept.values.filter((v) => seen.has(v.m));
  const people = valuesOnly ? [] : await peopleFor(actor);
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;
  // What came since: only what this reader sees recorded now, and never a value that still waits for approval.
  const arrivedOf = (v: KeptMissingValue) => {
    const m = live.get(v.m);
    if (!m) return [];
    const waiting = new Set(what.now?.pending?.[v.m] ?? []);
    return (what.now?.series[m.slug] ?? []).filter((x) => v.starts.includes(x.period) && !waiting.has(x.period));
  };
  const arrived = new Map(values.map((v) => [v, arrivedOf(v)]));
  const came = values.filter((v) => arrived.get(v)!.length);
  const days = new Map<string, string>();
  if (came.length) {
    const rows = await allRows<{ metric_id: number; period_start: string; created_at: string }>((from, to) => db().from("observations").select("metric_id, period_start, created_at").eq("workspace_id", ws).in("metric_id", [...new Set(came.map((v) => v.m))]).in("period_start", [...new Set(came.flatMap((v) => arrived.get(v)!.map((x) => x.period)))]).order("created_at").order("id").range(from, to));
    // The first value after the Snapshot was taken is the one that arrived; a later correction is told as a correction.
    for (const r of rows) if (r.created_at.slice(0, 10) >= kept.at && !days.has(`${r.metric_id}:${r.period_start}`)) days.set(`${r.metric_id}:${r.period_start}`, r.created_at.slice(0, 10));
  }
  const lines: MissingLine[] = values.map((v) => ({
    kind: "value", metricId: v.m, name: seen.get(v.m)!.name, periods: v.starts, people: v.by.flatMap((id) => nameOf(id) ?? []), waits: Boolean(v.waits), late: v.late,
    since: arrived.get(v)!.map((x) => ({ start: x.period, on: days.get(`${v.m}:${x.period}`) ?? null, value: x.value })),
  }));
  if (valuesOnly || (!kept.tasks.length && !kept.questions.length)) return lines;

  const flowIds = [...new Set(kept.tasks.map((t) => t.w))];
  const [groups, asked, given, flows, owners] = await Promise.all([
    getGroups(ws),
    kept.questions.length ? db().from("actions").select(THREAD).eq("workspace_id", ws).in("id", kept.questions) : { data: [] },
    flowIds.length ? db().from("actions").select(THREAD).eq("workspace_id", ws).eq("purpose", "checklist").in("workflow_id", flowIds).in("period_start", [...new Set(kept.tasks.map((t) => t.p))]) : { data: [] },
    flowIds.length ? db().from("workflows").select("id, owner_id, config").eq("workspace_id", ws).in("id", flowIds).then((r) => openWorkflowRows(ws, r.data)) : [],
    db().from("metrics").select("id, owner_id").eq("workspace_id", ws).in("id", [...seen.keys()]),
  ]);
  const ownerOf = new Map((owners.data ?? []).map((m) => [m.id as number, m.owner_id as string]));
  // Whether a Metric's Threads may be read is asked of what they see today, not of what the Snapshot kept.
  const can = threadReader(actor.personId, groups, (id) => ownerOf.get(id), ws, new Set(what.now ? live.keys() : seen.keys()), actor.role);
  const threads = (await openRows("actions", ws, [...(asked.data ?? []), ...(given.data ?? [])].filter((a) => can(a as never)))) as unknown as Thread[];
  const me = { id: actor.personId, role: actor.role, groupIds: groups.filter((g) => g.members.includes(actor.personId)).map((g) => g.id) };
  const day = (a: Thread) => String(a.updated_at).slice(0, 10);
  const known = new Set((given.data ?? []).map((a) => `${a.workflow_id}:${a.checklist_item_id}:${a.period_start}`));
  for (const t of kept.tasks) {
    const key = `${t.w}:${t.item}:${t.p}`;
    const a = threads.find((x) => x.workflow_id !== null && `${x.workflow_id}:${x.checklist_item_id}:${x.period_start}` === key);
    if (a) lines.push({ kind: "task", text: String(a.question ?? ""), person: nameOf(t.by), late: t.late, since: a.status === "closed" ? { on: day(a) } : null });
    else if (!known.has(key)) {
      // Not given out yet: the item's own words, for who may read the item (checklist-rules.ts).
      const flow = flows.find((f) => f.id === t.w);
      const item = flow && tickItems((flow.config as WorkflowConfig).steps ?? []).find((i) => i.id === t.item);
      if (flow && item && mayReadItem(item, me, String(flow.owner_id))) lines.push({ kind: "task", text: item.text, person: nameOf(t.by), late: t.late, since: null });
    }
  }
  for (const id of kept.questions) {
    const a = threads.find((x) => x.id === id && x.workflow_id === null) ?? threads.find((x) => x.id === id);
    if (a) lines.push({ kind: "question", id, text: String(a.question ?? ""), from: nameOf(a.asker_id), to: nameOf(a.assignee_id), since: a.status === "open" ? null : { on: day(a) } });
  }
  return lines;
}
