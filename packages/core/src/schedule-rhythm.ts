// Putting a Metric on a rhythm from the Schedule (GLOSSARY: Schedule, Workflow, Asking Schedule, Submitter). "Rhythm"
// is the plain on-screen word for when someone is asked: a Metric has one when it has a Workflow. Who may: the Metric's
// owner, who may also add to the Workspace (never a Guest, an Access Key or a demo visit), which is what
// `setMetricWorkflow` and `saveWorkflow` check again. The listing names only the actor's own Metrics and who submits
// them, which their owner already sees.
import { can, Forbidden, Refused, type Actor } from "./actor";
import { waysFor } from "./deliveries";
import { inDemoVisit } from "./demo-visitor-words";
import { db } from "./db";
import { feedIdsAmong } from "./feed-people";
import { yearStartFor } from "./fiscal-year";
import { lockedKitThings } from "./kit-lock";
import { addSubmitters, metricEffects } from "./metrics";
import { addDaysTo, askingHour, nextAskingDay, nextAskingRun } from "./asking-schedule";
import { mailRepliesReturn, reachOf, stoppedWays } from "./prompt-reach";
import { describeWithStops, routePrompts } from "./prompt-route";
import { peopleIn } from "./submissions";
import { offeredWays, teamsOffered } from "./teams-api";
import type { AskingSchedule, Metric, Period, SourceId, WorkflowConfig } from "./types";
import { localTime, workspaceClock } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import { openWorkflowRows } from "./workflow-rows";
import { defaultDueWorkingDays, dueDate, workingPeriod } from "./workflow-rules";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

/** Where a fed Metric's values come from: such a Metric is never asked for, so it gets no button. */
export type FedBy = { kind: "spreadsheet" } | { kind: "system" } | { kind: "feed"; name: string };

/** One Metric without a Workflow. `sends` are the first names of who submits it, "you" for the actor. */
export type RhythmRow = { id: number; slug: string; name: string; period: Period; fed: FedBy | null; sends: string[] };

/** When a first request would go and how: `day` and `hour` in the Workspace's time zone. `way` is "by email" and the
 * like; `problem` says why nothing reaches the person. */
export type FirstRequest = { day: string | null; hour: number; way: string | null; problem: string | null };

/** What the Schedule offers when nothing is scheduled. */
export type RhythmChoices = {
  /** How many Metrics the actor may set up, with and without a Workflow. */
  total: number;
  rows: RhythmRow[];
  /** For the first row that can be asked for; null when none can. `workflowId`: the Workflow it would reuse. */
  next: (FirstRequest & { name: string; workflowId: number | null }) | null;
};

const mayAsk = (actor: Actor) => !actor.key && can(actor, "create") && !inDemoVisit(actor);

/** How a plain Workflow asks: each period once, on the first weekday after it ended. */
const plainAsking = (period: Period): AskingSchedule => ({ hour: null, days: { kind: period === "day" ? "every_day" : "weekdays" } });

const DAYS_THAT_FIT: Record<Period, readonly string[]> = {
  day: ["every_day", "weekdays"], week: ["weekdays", "chosen_weekdays"], month: ["weekdays", "month_day"], quarter: ["weekdays", "month_day"], year: ["weekdays", "month_day"],
};

/** Whether a Workflow only asks (no check, Approval, Lock or message to others) and asks about as often as the period. */
export function fitsPlainAsk(config: WorkflowConfig, period: Period): boolean {
  if (config.lockSummary || !config.steps.every((s) => s.type === "remind" || (s.type === "publish" && !s.lock))) return false;
  const days = config.asking?.days;
  if (!days) return true;
  if (days.kind === "chosen_weekdays" && days.days.length !== 1) return false;
  return DAYS_THAT_FIT[period].includes(days.kind);
}

/** The actor's own oldest Workflow a Metric of this period would join. Never another's: a Workflow's owner may later
 * add Approvers, who would then see the values of every Metric on it. */
async function fittingWorkflow(actor: Actor, period: Period): Promise<{ id: number; config: WorkflowConfig } | null> {
  const ws = actor.workspaceId;
  const [{ data }, locked] = await Promise.all([
    db().from("workflows").select("id, config").eq("workspace_id", ws).eq("owner_id", actor.personId).order("id"),
    lockedKitThings(ws),
  ]);
  const rows = (await openWorkflowRows(ws, data)) as unknown as { id: number; config: WorkflowConfig }[];
  return rows.find((w) => !locked.workflow.has(w.id) && fitsPlainAsk(w.config, period)) ?? null;
}

/** The run day the first request goes on, as the run decides it (workflow-engine): a period that already has a value or
 * was asked is not asked again, and one whose Due Date passed before the Metric got its Workflow is skipped. */
async function firstRequest(actor: Actor, metric: Metric, config: WorkflowConfig, personId: string, now: Date): Promise<FirstRequest> {
  const ws = actor.workspaceId;
  const [clock, yearStart, values, states, chosen, mailReplies, reach, stops, teams] = await Promise.all([
    workspaceClock(actor),
    yearStartFor(ws, metric.period),
    db().from("observations").select("period_start").eq("workspace_id", ws).eq("metric_id", metric.id).order("period_start", { ascending: false }).limit(50),
    db().from("period_states").select("period_start").eq("workspace_id", ws).eq("metric_id", metric.id).order("period_start", { ascending: false }).limit(50),
    waysFor(ws, personId, "prompt"),
    mailRepliesReturn(ws),
    reachOf(ws, personId),
    stoppedWays(ws, [personId]),
    teamsOffered(ws),
  ]);
  const taken = new Set([...(values.data ?? []), ...(states.data ?? [])].map((r) => String(r.period_start)));
  const local = localTime(now, clock.timeZone);
  const asking = config.asking ?? { hour: null, days: { kind: "every_day" as const } };
  let day = nextAskingRun(asking, clock.runHour, local);
  for (let i = 0; day && i < 800; i++) {
    const period = workingPeriod(day, metric.period, yearStart);
    if (!taken.has(period) && dueDate(period, metric.period, config) >= local.day) break;
    day = nextAskingDay(asking.days, addDaysTo(day, 1));
  }
  const input = { chosen, accepts: offeredWays(metric.sources as SourceId[], teams), mailReplies, reach };
  const route = describeWithStops(input, routePrompts(input), stops.get(personId) ?? new Set());
  return { day, hour: askingHour(asking, clock.runHour), way: route.ok ? `by ${route.text.replace(/^By /, "")}` : null, problem: route.ok ? null : route.text };
}

/** The config a plain ask-only Workflow is made with. */
const plainConfig = (period: Period): WorkflowConfig => {
  const asking = plainAsking(period);
  return { dueWorkingDays: defaultDueWorkingDays(asking, period), steps: [{ type: "publish", lock: false }], asking };
};

/** The actor's own Metrics that take values and have no Archive date, and each one's Submitters. */
async function ownMetrics(actor: Actor) {
  const ws = actor.workspaceId;
  const [all, locked] = await Promise.all([getMetrics(ws), lockedKitThings(ws)]);
  const { data: flows } = await db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).eq("owner_id", actor.personId);
  const flowOf = new Map((flows ?? []).map((r) => [Number(r.id), r.workflow_id as number | null]));
  const own = all
    .filter((m) => m.owner_id === actor.personId && !m.formula && !m.archived_at && !locked.metric.has(m.id))
    .map((m) => ({ ...m, workflow_id: flowOf.get(m.id) ?? null }));
  const { data } = own.length
    ? await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", own.map((m) => m.id)).is("stands_in_for", null).order("id")
    : { data: [] };
  const submitters = (data ?? []) as { metric_id: number; submitter_id: string }[];
  const feeds = await feedIdsAmong(submitters.map((t) => t.submitter_id));
  const of = (id: number) => [...new Set(submitters.filter((t) => t.metric_id === id).map((t) => t.submitter_id))];
  const fedBy = (m: Metric): { kind: FedBy["kind"]; feedId?: string } | null => {
    if (m.connect_way === "spreadsheet" || m.connect_way === "system") return { kind: m.connect_way };
    const feedId = of(m.id).find((id) => feeds.has(id));
    return feedId ? { kind: "feed", feedId } : null;
  };
  return { own, of, fedBy };
}

/** What the Schedule offers when nothing is scheduled: the actor's Metrics without a Workflow. Null for someone who may
 * not set any up. */
export async function rhythmChoices(actor: Actor, now: Date = new Date()): Promise<RhythmChoices | null> {
  if (!mayAsk(actor)) return null;
  const { own, of, fedBy } = await ownMetrics(actor);
  const without = own.filter((m) => !m.workflow_id);
  if (!without.length) return { total: own.length, rows: [], next: null };
  const people = new Map((await peopleIn(actor.workspaceId)).map((p) => [p.id, p.name]));
  const rows: RhythmRow[] = without.map((m) => {
    const fed = fedBy(m);
    return {
      id: m.id, slug: m.slug, name: m.name, period: m.period,
      fed: !fed ? null : fed.kind === "feed" ? { kind: "feed", name: people.get(fed.feedId!) ?? "a Feed" } : { kind: fed.kind },
      sends: fed ? [] : of(m.id).map((id) => (id === actor.personId ? "you" : (people.get(id) ?? "someone").split(" ")[0])),
    };
  });
  const first = without.find((m) => !fedBy(m));
  if (!first) return { total: own.length, rows, next: null };
  const flow = await fittingWorkflow(actor, first.period);
  const when = await firstRequest(actor, first, flow?.config ?? plainConfig(first.period), of(first.id)[0] ?? actor.personId, now);
  return { total: own.length, rows, next: { ...when, name: first.name, workflowId: flow?.id ?? null } };
}

const EVERY: Record<Period, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" };

/** Puts one of the actor's Metrics on a rhythm: it joins a fitting ask-only Workflow the actor owns, or a new one
 * of theirs with no Approval. A Metric nobody submits yet gets the actor as Submitter. Nothing is sent now: the Workflow's run
 * asks. `metricId` comes from a browser. */
export async function putOnRhythm(actor: Actor, metricId: unknown, now: Date = new Date()): Promise<FirstRequest & { workflowId: number }> {
  if (!mayAsk(actor) || typeof metricId !== "number" || !Number.isInteger(metricId)) throw new Forbidden();
  const { own, of, fedBy } = await ownMetrics(actor);
  const metric = own.find((m) => m.id === metricId);
  if (!metric) throw new Forbidden();
  if (fedBy(metric)) throw new Refused("This Metric's values come in on their own, so nobody is asked for them.");
  if (metric.workflow_id) throw new Refused("This Metric is on a rhythm already. Reload the page.");
  // Every check on the Metric first, so that a refusal leaves no new Workflow behind.
  await setMetricWorkflow(actor, metric.id, null, { dryRun: true });
  let flow = await fittingWorkflow(actor, metric.period);
  if (!flow) {
    const config = plainConfig(metric.period);
    flow = { id: await saveWorkflow(actor, null, `Just ask, ${EVERY[metric.period]}`, config), config };
  }
  await setMetricWorkflow(actor, metric.id, flow.id, { from: null });
  const submitters = of(metric.id);
  // No first Prompt from here: the person is told when the first request goes, and it goes then.
  if (!submitters.length) await addSubmitters(actor, metric.id, [actor.personId], { ...metricEffects, promptSubmitter: async () => false });
  return { ...(await firstRequest(actor, metric, flow.config, submitters[0] ?? actor.personId, now)), workflowId: flow.id };
}
