// Putting a Metric on a rhythm from the Schedule (GLOSSARY: Schedule, Workflow, Asking Schedule, Submitter). "Rhythm"
// is the plain on-screen word for when someone is asked: a Metric has one when it has a Workflow. Who may: the Metric's
// owner, who may also add to the Workspace (never a Guest, an Access Key or a demo visit), which is what
// `setMetricWorkflow` and `saveWorkflow` check again. The listing names only the actor's own Metrics and who submits
// them, which their owner already sees.
import { can, Forbidden, Refused, type Actor } from "./actor";
import { waysFor } from "./deliveries";
import { refuseInDemo } from "./demo";
import { inDemoVisit } from "./demo-visitor-words";
import { db } from "./db";
import { fillersIn } from "./feed-people";
import { yearStartFor } from "./fiscal-year";
import { lockedKitThings } from "./kit-lock";
import { addSubmitters, metricEffects } from "./metrics";
import { SOURCES } from "./metric-choices";
import { addDaysTo, askingHour, nextAskingDay, nextAskingRun } from "./asking-schedule";
import { mailRepliesReturn, reachOf, stoppedWays } from "./prompt-reach";
import { describeWithStops, routePrompts } from "./prompt-route";
import { peopleIn } from "./submissions";
import { offeredWays, teamsOffered } from "./teams-api";
import type { YearStart } from "./periods";
import type { AskingSchedule, Metric, Period, SourceId, WorkflowConfig } from "./types";
import { localTime, workspaceClock } from "./workspace-clock";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import { openWorkflowRows } from "./workflow-rows";
import { defaultDueWorkingDays, dueDate, workingPeriod } from "./workflow-rules";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

/** Where a fed Metric's values come from: such a Metric is never asked for, so it gets no button. `mine`: the actor is a
 * Submitter, so the next file is theirs to upload. */
export type FedBy = { kind: "spreadsheet"; mine: boolean; /** The actor's own spreadsheet fills it, so they can be reminded to upload it. */ own: boolean; /** The actor's Upload Reminder is on. */ reminds: boolean } | { kind: "system" } | { kind: "feed"; name: string };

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

const UNREAD = "Ziffr could not check how this Metric is set up. Try again in a moment.";

/** The actor's own open Workflows, oldest first, without those of a locked Starter Kit. Never another's: a Workflow's
 * owner may later add Approvers, who would then see the values of every Metric on it. A failed read throws. */
async function ownWorkflows(actor: Actor): Promise<{ id: number; config: WorkflowConfig }[]> {
  const ws = actor.workspaceId;
  const [data, locked] = await Promise.all([
    allRows((from, to) => mustRead(db().from("workflows").select("id, config").eq("workspace_id", ws).eq("owner_id", actor.personId).order("id").range(from, to), UNREAD)),
    lockedKitThings(ws),
  ]);
  const rows = (await openWorkflowRows(ws, data)) as unknown as { id: number; config: WorkflowConfig }[];
  return rows.filter((w) => !locked.workflow.has(w.id));
}

/** The one of them a Metric of this period would join. */
const fitting = (flows: { id: number; config: WorkflowConfig }[], period: Period) => flows.find((w) => fitsPlainAsk(w.config, period)) ?? null;

/** Ids per request, so a long list neither overruns the address nor the database's row limit. */
const CHUNK = 200;

/** Who submits these Metrics, which of those are Feeds, and whose own spreadsheet fills which (`connect_way` only says
 * what was chosen at creation, so a spreadsheet connected later is seen by its place). Every failed read throws: a fed
 * Metric must never pass for one to ask about. */
async function comingIn(ws: string, ids: number[]) {
  const tokens: { metric_id: number; submitter_id: string }[] = [];
  const placed = new Map<number, Set<string>>();
  /** Who has their Upload Reminder on, as "person:metric". */
  const reminding = new Set<string>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const [t, p] = await Promise.all([
      allRows((from, to) => mustRead(db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", part).is("stands_in_for", null).order("id").range(from, to), UNREAD)),
      allRows((from, to) => mustRead(db().from("spreadsheet_places").select("metric_id, remind, spreadsheet_sources(person_id)").eq("workspace_id", ws).in("metric_id", part).order("id").range(from, to), UNREAD)),
    ]);
    tokens.push(...(t as { metric_id: number; submitter_id: string }[]));
    for (const row of p) {
      const id = Number((row as { metric_id: number }).metric_id);
      const fillers = fillersIn([row]);
      placed.set(id, new Set([...(placed.get(id) ?? []), ...fillers]));
      if ((row as { remind?: boolean }).remind) for (const person of fillers) reminding.add(`${person}:${id}`);
    }
  }
  const people = [...new Set(tokens.map((t) => t.submitter_id))];
  const feeds = new Set<string>();
  for (let i = 0; i < people.length; i += CHUNK) {
    const { data } = await mustRead(db().from("feeds").select("person_id").in("person_id", people.slice(i, i + CHUNK)), UNREAD);
    for (const f of data ?? []) feeds.add(f.person_id as string);
  }
  const of = (id: number) => [...new Set(tokens.filter((t) => t.metric_id === id).map((t) => t.submitter_id))];
  /** Its Submitters whose own spreadsheet does not fill it. */
  const toAsk = (id: number) => of(id).filter((p) => !placed.get(id)?.has(p));
  /** `actorId` stands in as Submitter where there is none yet, as putOnRhythm would make them one. */
  const fedBy = (m: { id: number; connect_way?: string | null }, actorId: string): { kind: FedBy["kind"]; feedId?: string } | null => {
    if (m.connect_way === "system") return { kind: "system" };
    const silent = of(m.id).length ? !toAsk(m.id).length : Boolean(placed.get(m.id)?.has(actorId));
    if (m.connect_way === "spreadsheet" || silent) return { kind: "spreadsheet" };
    const feedId = of(m.id).find((id) => feeds.has(id));
    return feedId ? { kind: "feed", feedId } : null;
  };
  return { of, toAsk, fedBy, reminding, placed };
}

const askingOf = (config: WorkflowConfig): AskingSchedule => config.asking ?? { hour: null, days: { kind: "every_day" } };

/** The first run day that asks for a period not `taken` whose Due Date has not passed. */
function runDay(config: WorkflowConfig, period: Period, yearStart: YearStart, clock: { runHour: number }, local: ReturnType<typeof localTime>, taken: ReadonlySet<string>) {
  const asking = askingOf(config);
  let day = nextAskingRun(asking, clock.runHour, local);
  for (let i = 0; day && i < 800; i++) {
    const working = workingPeriod(day, period, yearStart);
    if (!taken.has(working) && dueDate(working, period, config) >= local.day) break;
    day = nextAskingDay(asking.days, addDaysTo(day, 1));
  }
  return day;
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
  const asking = askingOf(config);
  const day = runDay(config, metric.period, yearStart, clock, localTime(now, clock.timeZone), taken);
  const input = { chosen, accepts: offeredWays(metric.sources as SourceId[], teams), mailReplies, reach };
  const route = describeWithStops(input, routePrompts(input), stops.get(personId) ?? new Set());
  return { day, hour: askingHour(asking, clock.runHour), way: route.ok ? `by ${route.text.replace(/^By /, "")}` : null, problem: route.ok ? null : route.text };
}

/** The config a plain ask-only Workflow is made with. */
const plainConfig = (period: Period): WorkflowConfig => {
  const asking = plainAsking(period);
  return { dueWorkingDays: defaultDueWorkingDays(asking, period), steps: [{ type: "publish", lock: false }], asking };
};

/** The actor's own Metrics that take values and have no Archive date, each with its Workflow. */
async function ownMetrics(actor: Actor) {
  const ws = actor.workspaceId;
  const [all, locked, flows] = await Promise.all([
    getMetrics(ws),
    lockedKitThings(ws),
    allRows((from, to) => mustRead(db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).eq("owner_id", actor.personId).order("id").range(from, to), UNREAD)),
  ]);
  const flowOf = new Map(flows.map((r) => [Number((r as { id: number }).id), (r as { workflow_id: number | null }).workflow_id]));
  return all
    .filter((m: Metric) => m.owner_id === actor.personId && !m.formula && !m.archived_at && !locked.metric.has(m.id))
    .map((m) => ({ ...m, workflow_id: flowOf.get(m.id) ?? null }));
}

/** What the Schedule offers when nothing is scheduled: the actor's Metrics without a Workflow. Null for someone who may
 * not set any up. */
export async function rhythmChoices(actor: Actor, now: Date = new Date()): Promise<RhythmChoices | null> {
  if (!mayAsk(actor)) return null;
  const own = await ownMetrics(actor);
  const { of, toAsk, fedBy, reminding, placed } = await comingIn(actor.workspaceId, own.map((m) => m.id));
  const without = own.filter((m) => !m.workflow_id);
  if (!without.length) return { total: own.length, rows: [], next: null };
  const people = new Map((await peopleIn(actor.workspaceId)).map((p) => [p.id, p.name]));
  const rows: RhythmRow[] = without.map((m) => {
    const fed = fedBy(m, actor.personId);
    return {
      id: m.id, slug: m.slug, name: m.name, period: m.period,
      fed: !fed ? null : fed.kind === "feed" ? { kind: "feed", name: people.get(fed.feedId!) ?? "a Feed" } : fed.kind === "spreadsheet" ? { kind: fed.kind, mine: of(m.id).includes(actor.personId), own: Boolean(placed.get(m.id)?.has(actor.personId)), reminds: reminding.has(`${actor.personId}:${m.id}`) } : { kind: fed.kind },
      sends: fed ? [] : toAsk(m.id).map((id) => (id === actor.personId ? "you" : (people.get(id) ?? "someone").split(" ")[0])),
    };
  });
  const first = without.find((m) => !fedBy(m, actor.personId));
  if (!first) return { total: own.length, rows, next: null };
  const flow = fitting(await ownWorkflows(actor), first.period);
  const when = await firstRequest(actor, first, flow?.config ?? plainConfig(first.period), toAsk(first.id)[0] ?? actor.personId, now);
  return { total: own.length, rows, next: { ...when, name: first.name, workflowId: flow?.id ?? null } };
}

const EVERY: Record<Period, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" };

/** Puts the Metric on the actor's fitting ask-only Workflow, or a new one of theirs with no Approval. Every check on
 * the Metric comes first, so that a refusal leaves no new Workflow behind. */
async function joinFitting(actor: Actor, metricId: number, period: Period): Promise<{ id: number; config: WorkflowConfig }> {
  await setMetricWorkflow(actor, metricId, null, { dryRun: true });
  let flow = fitting(await ownWorkflows(actor), period);
  if (!flow) {
    const config = plainConfig(period);
    flow = { id: await saveWorkflow(actor, null, `Just ask, ${EVERY[period]}`, config), config };
  }
  await setMetricWorkflow(actor, metricId, flow.id, { from: null });
  return flow;
}

/** "Ask me every month" at creation: puts the Metric just made on the actor's own Workflow. Refused for a Metric that
 * is not theirs (handed over while it was made), is fed, or when they may not ask. */
export async function joinOwnWorkflow(actor: Actor, metricId: number, period: Period): Promise<void> {
  if (!mayAsk(actor)) throw new Forbidden();
  const { data } = await mustRead(db().from("metrics").select("owner_id, connect_way").eq("workspace_id", actor.workspaceId).eq("id", metricId), UNREAD);
  const metric = data?.[0] as { owner_id: string; connect_way: string | null } | undefined;
  if (metric?.owner_id !== actor.personId) throw new Forbidden();
  const { fedBy } = await comingIn(actor.workspaceId, [metricId]);
  if (fedBy({ id: metricId, connect_way: metric.connect_way }, actor.personId)) throw new Refused("This Metric's values come in on their own, so nobody is asked for them.");
  await joinFitting(actor, metricId, period);
}

/** What saving a new Metric with "Ask me every …" ticked does after the first request: the next run that asks for a
 * later period, and how it reaches the actor. */
export type RhythmPreview = Record<Period, FirstRequest & { workflowId: number | null }>;

/** The preview for each period New metric offers; null for someone who gets no such choice. */
export async function rhythmPreview(actor: Actor, now: Date = new Date()): Promise<RhythmPreview | null> {
  if (!mayAsk(actor)) return null;
  const ws = actor.workspaceId;
  const me = actor.personId;
  const [flows, clock, chosen, mailReplies, reach, stops, teams] = await Promise.all([
    ownWorkflows(actor), workspaceClock(actor), waysFor(ws, me, "prompt"), mailRepliesReturn(ws), reachOf(ws, me), stoppedWays(ws, [me]), teamsOffered(ws),
  ]);
  const input = { chosen, accepts: offeredWays(SOURCES as SourceId[], teams), mailReplies, reach };
  const route = describeWithStops(input, routePrompts(input), stops.get(me) ?? new Set());
  const local = localTime(now, clock.timeZone);
  const of = async (period: Period) => {
    const yearStart = await yearStartFor(ws, period);
    const flow = fitting(flows, period);
    const config = flow?.config ?? plainConfig(period);
    // The first request goes with the save, for the period of today, so the run asks for a later one.
    const day = runDay(config, period, yearStart, clock, local, new Set([workingPeriod(local.day, period, yearStart)]));
    return { day, hour: askingHour(askingOf(config), clock.runHour), way: route.ok ? `by ${route.text.replace(/^By /, "")}` : null, problem: route.ok ? null : route.text, workflowId: flow?.id ?? null };
  };
  const periods = ["day", "week", "month", "quarter", "year"] as const;
  const all = await Promise.all(periods.map(of));
  return Object.fromEntries(periods.map((p, i) => [p, all[i]])) as RhythmPreview;
}

/** Puts one of the actor's Metrics on a rhythm: it joins a fitting ask-only Workflow the actor owns, or a new one
 * of theirs with no Approval. A Metric nobody submits yet gets the actor as Submitter. Nothing is sent now: the Workflow's run
 * asks. `metricId` comes from a browser. */
export async function putOnRhythm(actor: Actor, metricId: unknown, now: Date = new Date()): Promise<FirstRequest & { workflowId: number }> {
  refuseInDemo(actor);
  if (!mayAsk(actor) || typeof metricId !== "number" || !Number.isInteger(metricId)) throw new Forbidden();
  const metric = (await ownMetrics(actor)).find((m) => m.id === metricId);
  if (!metric) throw new Forbidden();
  const { of, toAsk, fedBy } = await comingIn(actor.workspaceId, [metric.id]);
  if (fedBy(metric, actor.personId)) throw new Refused("This Metric's values come in on their own, so nobody is asked for them.");
  if (metric.workflow_id) throw new Refused("This Metric is on a rhythm already. Reload the page.");
  const flow = await joinFitting(actor, metric.id, metric.period);
  const submitters = of(metric.id);
  // No first Prompt from here: the person is told when the first request goes, and it goes then.
  if (!submitters.length) await addSubmitters(actor, metric.id, [actor.personId], { ...metricEffects, promptSubmitter: async () => false });
  return { ...(await firstRequest(actor, metric, flow.config, toAsk(metric.id)[0] ?? actor.personId, now)), workflowId: flow.id };
}
