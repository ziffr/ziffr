// Check-in status, the read for a person (GLOSSARY: Check-in status, Check-in, Rating, Prompt, Due Date, Submitter; spec 0124 section 6). It reads the schedule that
// already exists and invents no second one: a Goal's schedule is its Workflow (the period it asks for is the last one that ended, workingPeriod; the Due Date is
// dueDate), the people expected are the Submitters of the Metric (a Feed is no person), and "checked in" means a value exists for that period.
// Visibility: it starts from the Ratings the actor may see (seenRatings, the same filter as the Goals overview), so a Rating they may not see is in no row and no
// count. A person is named only if peopleFor lists them for this actor (a Guest sees only themselves); a Stand-in is never named. Only the facts the widget
// draws go back: words and counts. This widget names people, so a View Link leaves it out and a Snapshot keeps counts only (check-in-words.ts).
import { Forbidden, type Actor } from "./actor";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { seenRatings } from "./goals-overview";
import { checkInWords, type CheckInFacts, type CheckInRow, type CheckInState } from "./check-in-words";
import type { WidgetSettings, WorkflowConfig } from "./types";

const NAMES_SHOWN = 3;
/** The most Ratings whose status is worked out (so "late" can come first among them); the list then shows MANY_RATINGS_MAX of them. Bounds every read. */
const READ_MAX = 500;

/** The Check-in status for this actor: `ratingSource: "all"` reads every Rating they may see now; otherwise `metricIds` are chosen and any the actor may not see is dropped as if it did not exist. Ids come from a browser: whole numbers, at most MANY_RATINGS_MAX. `now` is for tests. */
export async function checkInStatus(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }, now: Date = new Date()): Promise<CheckInFacts> {
  // A Guest cannot see the people who own or answer a Rating, and the widget shows only to someone who sees both: it has nothing to say to them (spec 0124).
  if (actor.role === "guest") return { done: 0, total: 0, rows: [], more: 0 };
  const all = pick.ratingSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > MANY_RATINGS_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${MANY_RATINGS_MAX} Ratings by id.`);
  // Lazy imports keep this file light for a browser that imports only the words.
  const [{ getMetrics, getRecentObservations, allRows }, { visibleMetricIds, peopleFor }, { db }, { yearStartOf }, { openWorkflowRows }, { feedIdsAmong }, { localTime }, { workingPeriod, dueDate }, { workingDaysBetween }] = await Promise.all([
    import("./workspace-data"), import("./access"), import("./db"), import("./fiscal-year"), import("./workflow-rows"), import("./feed-people"), import("./workspace-clock"), import("./workflow-rules"), import("./schedule"),
  ]);
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const seen = seenRatings(metrics, visible, all ? null : new Set<number>(chosen));
  // At most READ_MAX seen Ratings (by name) are read, so no read grows with the Workspace; hidden ones are never among them. Their status is
  // worked out first and the late ones lead the list, so a late Rating is not lost behind the cut (done/total count all that were read).
  const listed = seen.slice(0, READ_MAX);
  const ids = listed.map((m) => m.id);
  if (!ids.length) return { done: 0, total: 0, rows: [], more: 0 };
  const [{ data: wsRow }, yearStart, { data: flows }, tokens, latest, people] = await Promise.all([
    db().from("workspaces").select("time_zone").eq("id", ws).single(),
    yearStartOf(ws),
    db().from("workflows").select("id, config").eq("workspace_id", ws),
    allRows<{ metric_id: number; submitter_id: string }>((from, to) => db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", ids).is("stands_in_for", null).order("id").range(from, to)),
    getRecentObservations(ws, 1, ids),
    peopleFor(actor),
  ]);
  const timeZone = String(wsRow?.time_zone ?? "UTC");
  const today = localTime(now, timeZone).day;
  const workflows = new Map((await openWorkflowRows(ws, flows)).map((w) => [w.id as number, w.config as WorkflowConfig]));
  const feeds = await feedIdsAmong([...new Set(tokens.map((t) => t.submitter_id as string))]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const expected = new Map<number, string[]>();
  for (const t of tokens) {
    const who = t.submitter_id as string;
    if (feeds.has(who)) continue;
    expected.set(t.metric_id as number, [...(expected.get(t.metric_id as number) ?? []), who]);
  }
  const answered = new Map(latest.map((o) => [o.metric_id, o]));
  let done = 0; let total = 0;
  const rows = listed.map((m): CheckInRow => {
    const flowId = (m as typeof m & { workflow_id?: number | null }).workflow_id; // the Metric row carries it, the type does not (as in schedule.ts)
    const cfg = flowId ? workflows.get(flowId) : undefined;
    const askedIds = expected.get(m.id) ?? [];
    const base = { id: m.id, slug: m.slug, name: m.name };
    // A Goal with no Workflow, or nobody to ask, has no schedule: nothing is invented for it.
    if (!cfg || !askedIds.length) return { ...base, state: "none", words: checkInWords({ state: "none", today }), who: [], whoMore: 0 };
    const period = workingPeriod(today, m.period, yearStart);
    const due = dueDate(period, m.period, cfg);
    const last = answered.get(m.id);
    const isDone = !!last && last.period_start >= period;
    const state: CheckInState = isDone ? "done" : today > due ? "late" : "due";
    total++;
    if (isDone) done++;
    const names = askedIds.flatMap((id) => (name.has(id) ? [name.get(id)!] : [])).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    const doneDay = isDone && last ? localTime(new Date(last.created_at), timeZone).day : null;
    return { ...base, state, words: checkInWords({ state, today, due, doneDay, lateDays: state === "late" ? workingDaysBetween(due, today) : 0 }), who: names.slice(0, NAMES_SHOWN), whoMore: Math.max(0, names.length - NAMES_SHOWN) };
  });
  // Late first, then due, then done, then without a schedule: what needs a person comes first.
  const order: Record<CheckInState, number> = { late: 0, due: 1, done: 2, none: 3 };
  rows.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const shown = rows.slice(0, MANY_RATINGS_MAX);
  return { done, total, rows: shown, more: Math.max(0, seen.length - shown.length) };
}
