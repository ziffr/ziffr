// The Workflow engine (GLOSSARY: Workflow, Due Date, Stand-in, Away, Escalation, Unusual Value, Approval, Self-check,
// Lock, Feed).
// Entry points that take an id from outside look it up in one Workspace only. Time-based steps run once a day by the
// clock (scheduled-runs.ts, spec 0005), or as of a pretended day in the demo.
import { runCallWebhooks } from "./call-webhook";
import { mailName } from "./mail-links";
import { assertKitOpen, lockedKitThings } from "./kit-lock";
import { rollUpAtLock } from "./raw-roll-up";
import { assertStepFor } from "./rating-values";
import { awayAmong } from "./away-counts";
import { notesAfterValue } from "./value-note-store";
import { openWorkflowRow, openWorkflowRows } from "./workflow-rows";
import { format } from "date-fns";
import { db } from "./db";
import { sheetFillers } from "./feed-people";
import { takerRefusal, type ApprovalRound } from "./approval-takers";
import { sentBackNote } from "./period-still-asked";
import { insertSealed, openNames, openOne, openRows, sealRow } from "./sealed-columns";
import { formatExact, formatValue } from "./format";
import { normalizeMetric } from "./metric-row";
import { deliver, deliverNotice, deliverPrompt } from "./deliveries";
import { approvalWay } from "./approval-way";
import { targetFor } from "./compare";
import { dueDate, unusualReasons, workingPeriod } from "./workflow-rules";
import { localTime } from "./workspace-clock";
import { visibleMetricIds, visibleMetricIdsStrict } from "./access";
import { cellValueHidden } from "./cell-sight";
import { combinesValues } from "./metric-choices";
import { cellsAmong } from "./hierarchy-access";
import { belowOfCell } from "./hierarchy-lead-hook";
import { addDaysTo, nextAskingDay } from "./asking-schedule";
import { getMetrics } from "./workspace-data";
import type { Metric, Period, PeriodState, Workflow, WorkflowStep } from "./types";
import { recordAudit } from "./audit-log";
import { type SentBackBatch, decideRangeTask, holdBeforeCorrection, holdRestoredIfOutside, judgeCorrected, releaseAfterRefusedCorrection, recheckWorkspaceHeld, restoreHold, rangeForWrite } from "./range-hold";
import { hasRange } from "./allowed-range";
import { decideForecastTask, forecastOfTask } from "./forecast-values";
import { changeActionState, closeActions } from "./action-state";
import { FROM_APP, queueWebhookEvent, queueWebhookEvents, type ChangeSource } from "./webhook-events";
import { announceJourney, announceMissing } from "./webhook-announce";
import { afterLock, runSendSnapshot } from "./send-snapshot";
import { isPeriodStart, periodEnd, periodLabel, shiftPeriod, type YearStart } from "./periods";
import { yearStartFor, yearStartOf } from "./fiscal-year";
import type { NumberStyle } from "./number-style";
import { numberStyleOf } from "./workspace-settings";
import { checkAlerts, checkMissingAlerts } from "./alert-firing";
import { refreshAlertSight } from "./alerts";
import { checkTells } from "./tell-firing";
import { runChecklistItems } from "./checklist";
import { askingKey, startAsking, stepOf, type AskingRun } from "./asking-run";
import { isPracticeWorkspace } from "./practice";
import { DEMO_WORKSPACE_ID } from "./team";
import { releaseRunningTotals, stopWaiting } from "./lock-wait";
import { sendApprovalDigests } from "./approval-digest";
import { readForReplacing, replaceValue } from "./replace-value";
import { periodsToJudgeAgain, undosOf } from "./undo-recheck";

/** A Metric with its Workflow and the period at hand. `asOf` is the day of the run at work (pretended in the demo);
 * without it, today in the Workspace's time zone counts. */
type Ctx = { m: Metric; wf: Workflow; period: string; yearStart: YearStart; numberStyle: NumberStyle; ws: string; asOf?: string; /** An Import: nothing of it is told to a Webhook. */ quiet?: boolean };

/** The Metric and its Workflow for a period, or null when it has none. */
async function metricCtx(metricId: number, period: string): Promise<Ctx | null> {
  // Read afresh every time, never kept for a batch: a Workflow attached meanwhile must still judge the value just written.
  const { data: sealedRow } = await db().from("metrics").select("*").eq("id", metricId).single();
  const row = await openOne("metrics", String(sealedRow?.workspace_id), sealedRow);
  if (!row?.workflow_id) return null;
  const wf = await openWorkflowRow(String(row.workspace_id), (await db().from("workflows").select("*").eq("id", row.workflow_id).single()).data);
  const m = normalizeMetric(row) as Metric;
  return wf ? { m, wf: wf as Workflow, period, ws: String(row.workspace_id), yearStart: await yearStartFor(String(row.workspace_id), m.period), numberStyle: await numberStyleOf(String(row.workspace_id)) } : null;
}

/** The Workflow state of one period of a Metric. */
export async function getState(metricId: number, period: string): Promise<PeriodState | null> {
  const { data } = await db().from("period_states").select("*").eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  if (!data) return null;
  // Its note (reasons, a send-back comment) is sealed with the Workspace Key (spec 0028); the key column that names its
  // row is no part of the state.
  const state = (await openRows("period_states", String(data.workspace_id), [data]))[0] as Record<string, unknown>;
  delete state.row_key;
  // Only a run reads whether a Lock waits (lockWhatWaited), and which total another is finishing (claimTotal).
  delete state.lock_waits;
  delete state.finishing_since;
  return state as unknown as PeriodState;
}

type StatePatch = Partial<PeriodState> & { lock_waits?: boolean };

/** The row one write of a period's Workflow state stores, its note sealed for its Workspace. Whatever is written ends a
 * Lock that waited for the period's end, unless the patch says it waits: an unlocked or reopened period is never locked
 * by a run. */
async function stateRow(metricId: number, period: string, patch: StatePatch): Promise<Record<string, unknown>> {
  // A running total stays one only while a write says so (so_far).
  let row: Record<string, unknown> = { metric_id: metricId, period_start: period, state: "asked", lock_waits: false, so_far: false, ...patch, updated_at: new Date().toISOString() };
  if (typeof patch.note === "string") {
    const { data: m } = await db().from("metrics").select("workspace_id").eq("id", metricId).single();
    if (!m) throw new Error("No such Metric.");
    row = await sealRow("period_states", String(m.workspace_id), row);
  }
  return row;
}

/** Writes the Workflow state of one period. */
export async function setState(metricId: number, period: string, patch: StatePatch) {
  const { error } = await db().from("period_states").upsert(await stateRow(metricId, period, patch), { onConflict: "metric_id,period_start", ignoreDuplicates: false });
  // The Lock rolls the period's Raw Records up (spec 0110, ticket 4); a roll-up that fails is caught up by the nightly job.
  if (patch.state === "locked") await rollUpAtLock(metricId, period);
  // Handed back for a caller to whom a state that was not saved matters.
  return { error };
}

/** Writes the state a judged value leads to, unless a value of the period was undone since `undos` was counted: the
 * check and the write are one database function, under the lock an Undo takes (GLOSSARY: Undo). False when an Undo came
 * first and nothing was written. */
async function setJudgedState(metricId: number, period: string, undos: number, patch: StatePatch): Promise<boolean> {
  const { data, error } = await db().rpc("set_period_state_unless_undone", { p_metric: metricId, p_period: period, p_undos: undos, p_state: await stateRow(metricId, period, patch) });
  if (error) throw new Error("The period's state could not be saved.", { cause: error });
  if (data === true && patch.state === "locked") await rollUpAtLock(metricId, period);
  return data === true;
}

/** Like setJudgedState, but the write also needs the range yes to still stand on the period's latest value: the database
 * compares `recording` with the latest non-undone recording and with the one the yes was given on (given by `by`) under the
 * period's lock (#2806). "undone": an Undo came first; "changed": a newer value or Correction came first. Nothing is written
 * in either case. */
async function setStateIfSameValue(metricId: number, period: string, undos: number, recording: number, by: string, patch: StatePatch): Promise<"written" | "undone" | "changed"> {
  const { data, error } = await db().rpc("set_period_state_if_recording", { p_metric: metricId, p_period: period, p_undos: undos, p_recording: recording, p_by: by, p_state: await stateRow(metricId, period, patch) });
  if (error || (data !== "written" && data !== "undone" && data !== "changed")) throw new Error("The period's state could not be saved.", { cause: error });
  return data;
}

/** The Feeds among some submitters (GLOSSARY: Feed): they are never asked, and their missing values go to the owner. */
async function feedsAmong(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await db().from("feeds").select("person_id, name").in("person_id", ids);
  return new Map((data ?? []).map((f) => [f.person_id as string, f.name as string]));
}

/** Markers among a period's done steps (which are step numbers from 0): the first ask did not reach everybody, and the
 * owner was told at step `i` while that step still has Stand-ins to ask. */
const ASK_UNFINISHED = -1;
const ownerTold = (i: number) => -(i + 2);
/** The first request went out for a period whose Due Date had already passed: its missing-value Alert does not fire. */
const ASKED_OVERDUE = -999;
/** Step `i` could not be sent for the submitter holding this Token: only they are tried again (under 100 steps). */
const sendFailed = (i: number, tokenId: number) => -(1000 + tokenId * 100 + i);
const isSendFailed = (marker: number, i: number) => marker <= -1000 && (-marker - 1000) % 100 === i;

/** A Remind or Stand-in step for everybody it is meant for, or, after a send that failed for some, for those alone, so
 * that nobody gets it twice. The step is done once no send failed with an error. */
/** Whether a marker in the done steps says something was done (a step, or the owner told), not that something is owed. */
const isDoneMarker = (m: number) => m !== ASK_UNFINISHED && m > -1000;

async function sendStep<P extends { token: number }>(people: P[], i: number, done: Set<number>, send: (p: P) => Promise<Sent>): Promise<{ reached: boolean; complete: boolean }> {
  const before = [...done].filter((m) => isSendFailed(m, i));
  const targets = before.length ? people.filter((p) => before.includes(sendFailed(i, p.token))) : people;
  for (const m of before) done.delete(m);
  let reached = false, complete = true;
  for (const p of targets) {
    const sent = await send(p);
    if (sent === "sent") reached = true;
    if (sent === "error") { complete = false; done.add(sendFailed(i, p.token)); }
  }
  return { reached, complete };
}

/** What became of one request: sent (or queued), not sent for want of a way, or failed with an error. */
type Sent = "sent" | "not" | "error";

/** Who was asked for a period already, as "asked person:for whom". */
async function askedAlready(metricId: number, period: string): Promise<Set<string>> {
  const { data, error } = await db().from("prompts").select("submitter_id, stands_in_for").eq("metric_id", metricId).eq("period_start", period).is("update_request_id", null);
  // Unreadable must not pass for "nobody", which would ask everyone a second time.
  if (error) throw new Error("The requests could not be read.", { cause: error });
  return new Set((data ?? []).map((p) => `${p.submitter_id}:${p.stands_in_for ?? ""}`));
}

/** Who is asked: the submitter, or their Stand-in while they are Away. A Feed is a program and is never asked. */
export async function whoToAsk(metricId: number, day: string) {
  const { data: all } = await db().from("tokens").select("id, submitter_id, stand_in_id").eq("metric_id", metricId).is("stands_in_for", null);
  const feeds = await feedsAmong((all ?? []).map((t) => t.submitter_id as string));
  const tokens = (all ?? []).filter((t) => !feeds.has(t.submitter_id));
  if (!tokens.length) return [];
  // Only the submitters' own Away entries, not everyone's.
  const { data: away } = await db().from("away").select("user_id").in("user_id", tokens.map((t) => t.submitter_id)).lte("starts", day).gte("ends", day);
  const out = new Set((away ?? []).map((a) => a.user_id));
  return (tokens ?? []).map((t) => ({ token: t.id as number, submitter: t.submitter_id as string, standIn: t.stand_in_id as string | null, ask: out.has(t.submitter_id) && t.stand_in_id ? t.stand_in_id : t.submitter_id, away: out.has(t.submitter_id) }));
}

/** The latest value of a period. */
async function latestValue(ws: string, metricId: number, period: string) {
  const { data } = await db().from("observations").select("id, value, value_sealed, submitter_id, entered_by").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).limit(1);
  // The value is sealed with the Workspace Key; one that does not open counts as no value, never as 0.
  const [row] = await openRows("observations", ws, (data ?? []) as Record<string, unknown>[], "display");
  return row && typeof row.value === "number" ? (row as { id: number; value: number; submitter_id: string | null; /** Who entered it, when it is a Filled-in Value (spec 0046). */ entered_by: string | null }) : null;
}

/** Whether a period with no state and no value was over before anyone could be asked for it: its Due Date is before the
 * day, in the Workspace's time zone, on which the Metric was made or last began following a Workflow. Such a period gets
 * nothing: no Prompt, reminder, Escalation or missing-value Alert. One somebody was asked for anyway ("ask now") is not. */
export async function dueBeforeFollowing(metric: { id: number; created_at: string }, period: string, due: string, timeZone: string): Promise<boolean> {
  const dayOf = (at: string) => localTime(new Date(at), timeZone).day;
  if (due >= dayOf(metric.created_at)) {
    // Made before the Due Date, so only a later start with the Workflow can count. The Audit Log keeps when that was
    // (nothing else does), for at least a year; with no event, the day the Metric was made stands.
    const { data } = await db().from("audit_events").select("at").eq("object_type", "metric").eq("object_id", String(metric.id)).eq("kind", "metric.workflow_set").order("at", { ascending: false }).limit(1);
    if (!data?.[0] || due >= dayOf(String(data[0].at))) return false;
  }
  const { data: asked } = await db().from("prompts").select("id").eq("metric_id", metric.id).eq("period_start", period).is("update_request_id", null).limit(1);
  return !asked?.length;
}

/** Which Workflows a run covers (GLOSSARY: Asking Schedule): all of them (the demo, which ignores schedules), only
 * those that run with the Workspace's daily run, or one Workflow that runs on its own days and hour. */
export type RunScope = "all" | "unscheduled" | { workflowId: number };

/** The first ask of a period: everybody not reached yet; returns who was reached now. */
async function askFirst<P extends { ask: string; submitter: string; away?: boolean }>(people: P[], reached: ReadonlySet<string>, ask: (p: P, standingInFor: string | undefined) => Promise<boolean>): Promise<string[]> {
  const asked: string[] = [];
  for (const p of people) {
    const standingInFor = p.ask !== p.submitter ? p.submitter : undefined;
    if (!reached.has(`${p.ask}:${standingInFor ?? ""}`) && await ask(p, standingInFor)) asked.push(p.ask);
  }
  return asked;
}

/** Runs the Workflows of one workspace's Metrics as of a day: asks, reminds and escalates for missing values, and
 * checks values that came in. Returns what happened, in words. With `queue`, emails wait for the deliveries job.
 */
export async function runWorkflows(workspaceId: string, asOf: string, actorId: string, { queue = false, scope = "all", skip, asking }: { queue?: boolean; scope?: RunScope; /** Workflows left out of the run (the demo's showcase, which a visitor may not change). */ skip?: ReadonlySet<number>; /** The run this call is a part of, which the caller flushes (GLOSSARY: Combined Prompt); left out, the call is a run of its own. */ asking?: AskingRun | null } = {}) {
  const [{ data: sealedRows }, { data: sealedFlows }] = await Promise.all([
    db().from("metrics").select("*").eq("workspace_id", workspaceId).not("workflow_id", "is", null),
    // The workspace's Workflows once, not again for each Metric.
    db().from("workflows").select("*").eq("workspace_id", workspaceId),
  ]);
  // A locked Starter Kit's Metrics are not asked for or run (kit-lock.ts).
  const locked = (await lockedKitThings(workspaceId)).metric;
  const rows = (await openRows("metrics", workspaceId, sealedRows)).filter((r) => !locked.has(Number(r.id)));
  const flows = await openWorkflowRows(workspaceId, sealedFlows);
  const workflows = new Map((flows ?? []).map((w) => [w.id as number, w as Workflow]));
  const [yearStart, numberStyle, timeZone] = await Promise.all([yearStartOf(workspaceId), numberStyleOf(workspaceId), timeZoneOf(workspaceId)]);
  // The demo runs pretended days over seeded history, and a Practice Workspace leaves the last ended period empty so its
  // Workflow can be tried (spec 0063): both ask for it whenever they were made.
  const asksOverdue = workspaceId === DEMO_WORKSPACE_ID || (await isPracticeWorkspace(workspaceId));
  const log: string[] = [];
  // Alerts whose person lost or regained sight of their Metric, or whose Metric is archived: bookkeeping, no messages.
  if (typeof scope === "string") await refreshAlertSight(workspaceId).catch((e) => console.error("Alerts could not be refreshed:", e instanceof Error ? e.message : e));
  const mine = asking === undefined ? startAsking(workspaceId, asOf) : null;
  const run = asking ?? mine;
  // A Workflow with an Asking Schedule is run by its own run, not by the Workspace's.
  const covers = (workflowId: number) => !skip?.has(workflowId) && !(scope === "unscheduled" ? workflows.get(workflowId)?.config.asking : typeof scope === "object" && workflowId !== scope.workflowId);
  // A Workflow that no longer locks ends the wait of its Metrics' periods: locking again later does not reach back.
  const released = (rows ?? []).flatMap((row) => {
    const wf = workflows.get(row.workflow_id as number);
    return wf && !locks(wf) && covers(wf.id) ? [Number(row.id)] : [];
  });
  await stopWaiting(released).catch((e) => console.error("Waiting periods could not be released:", e));
  // First, the periods that were published before they had ended and may lock now. A failure never fails the Metrics'
  // run: they stay marked, and the next run locks them.
  const covered = (rows ?? []).flatMap((row) => {
    const wf = workflows.get(row.workflow_id as number);
    if (!wf || !covers(wf.id)) return [];
    const m = normalizeMetric(row) as Metric;
    return m.formula || m.archived_at ? [] : [{ m, workflowId: wf.id, lock: locks(wf) }];
  });
  const locking = covered.filter((x) => x.lock);
  try { log.push(...(await judgeAgain(workspaceId, covered.map((x) => x.m), actorId, yearStart))); } catch (e) { console.error("Periods held after an Undo could not be checked:", e); }
  try { log.push(...(await lockWhatWaited(workspaceId, asOf, locking, yearStart))); } catch (e) { console.error("Periods that waited could not be locked:", e); }
  // Then the running totals whose Due Date is over, of any period: the loop below looks at one period of each Metric.
  const running = (rows ?? []).flatMap((row) => {
    const wf = workflows.get(row.workflow_id as number);
    if (!wf || !covers(wf.id)) return [];
    const m = normalizeMetric(row) as Metric;
    return m.formula || m.archived_at ? [] : [{ m, wf }];
  });
  try { log.push(...(await finishTotals(workspaceId, asOf, running, actorId, yearStart))); } catch (e) { console.error("Running totals could not be finished:", e); }
  try { log.push(...(await judgeUnapproved(workspaceId, running.map((x) => x.m), actorId, asOf, yearStart))); } catch (e) { console.error("Held values could not be checked:", e); }
  try { for (const row of rows ?? []) {
    if (!covers(row.workflow_id as number)) continue;
    const m = normalizeMetric(row) as Metric;
    // An Archived Metric is skipped: no Prompt, reminder or Escalation goes out for it (GLOSSARY: Archived Metric).
    if (m.formula || m.archived_at) continue;
    const period = workingPeriod(asOf, m.period, yearStart);
    const wf = workflows.get(row.workflow_id as number);
    if (!wf) continue;
    const ctx: Ctx = { m, wf, period, yearStart, numberStyle, ws: workspaceId };
    const label = `${m.name}, ${periodLabel(period, m.period, yearStart)}`;
    const [state, value] = await Promise.all([getState(m.id, period), latestValue(workspaceId, m.id, period)]);
    if (value) {
      if (!state || state.state === "asked") log.push(...(await onValue(m.id, period, value.submitter_id ?? actorId, { asOf })).map((x) => `${label}: ${x}`));
      continue;
    }
    const due = dueDate(period, m.period, ctx.wf.config);
    if (!state && !asksOverdue && (await dueBeforeFollowing({ id: m.id, created_at: String(row.created_at) }, period, due, timeZone))) continue;
    // The day after the Due Date, with still no value: the Alerts that wait for that fire, once per period.
    if (!state?.done_steps.includes(ASKED_OVERDUE)) await checkMissingAlerts(workspaceId, m.id, period, due, asOf);
    if (asOf > due) await announceMissing(m.id, period);
    const done = new Set(state?.done_steps ?? []);
    // The lead of an upper Hierarchy item is asked when everything below is in, on the Due Date at the latest (spec 0131).
    // The question waits only if a later run still comes by then and still works on this period: with a sparse Asking
    // Schedule or a short period there is none, so it goes now and says how many are missing.
    if (!state) {
      const below = await belowOfCell({ workspaceId, metricId: m.id, period });
      if (below && !below.complete) {
        const next = wf.config.asking ? nextAskingDay(wf.config.asking.days, addDaysTo(asOf, 1)) : addDaysTo(asOf, 1);
        if (next && next <= due && workingPeriod(next, m.period, yearStart) === period) continue;
      }
      // Reminders that fell due while the question waited are not sent on top of it.
      if (below) for (const [i, s] of wf.config.steps.entries()) if (s.type === "remind" && asOf >= shiftPeriod(due, "day", -s.daysBefore)) done.add(i);
    }
    // Someone whose own spreadsheet fills the Metric is not asked, nor is anyone in their place (GLOSSARY: Feed).
    const [submitting, fillers] = await Promise.all([whoToAsk(m.id, asOf), sheetFillers(m.id)]);
    const people = submitting.filter((p) => !fillers.has(p.submitter));
    const { data: feedTokens } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id).is("stands_in_for", null);
    const feeds = [...(await feedsAmong((feedTokens ?? []).map((t) => t.submitter_id as string))).values()];
    // Fed (as isFedMetric says, from what is already read): Ziffr asks no person, so an escalation to a Stand-in reaches nobody.
    const fed = feeds.length > 0 || Boolean(m.connect_way) || (submitting.length > 0 && !people.length);
    // Where Prompts are combined, what was asked is only recorded, and the owner only told, once the messages exist.
    const step = stepOf(run);
    // What waits for a combined message: the figure, the step it is of (none for the first ask) and the marker that says
    // it is still owed. `reached`: someone was sent something at once.
    const waiting: { key: string; step?: number; marker: number }[] = [];
    let reached = false;
    const write = async (done_steps: number[]) => {
      // Written later than it was decided, it must not undo what has happened to the period since.
      const now = run ? await getState(m.id, period) : null;
      if (!now || now.state === "asked") await setState(m.id, period, { state: "asked", done_steps });
    };
    const record = (done_steps: number[]) => step.done(() => write(done_steps), async (lost) => {
      const missed = waiting.filter((w) => lost.has(w.key));
      const owed = new Set(done_steps);
      for (const x of missed) { if (x.step !== undefined) owed.delete(x.step); owed.add(x.marker); }
      // A period nobody was reached for, and with no step done, does not count as asked.
      if (!state && !reached && missed.length === waiting.length && ![...owed].some(isDoneMarker)) return;
      await write([...owed]);
    });
    // Only who was really asked is logged as asked: not someone nothing could be sent to (ticket #3652).
    // A send that fails with an error is said, holds up no other Metric, and is tried again on the next run.
    let broke = false;
    const send = async (input: Parameters<typeof deliverPrompt>[0], owes: { step?: number; marker: number }): Promise<Sent> => {
      let queued = false;
      const into: typeof step.into = step.into && ((a) => { queued = true; waiting.push({ key: askingKey(a.person.id, a.metric.id, a.period, a.standsInFor), ...owes }); step.into!(a); });
      try {
        const r = await deliverPrompt({ ...input, into });
        const sent = r !== false && r.state !== "failed" && !r.notSent;
        if (sent && !queued) reached = true;
        return sent ? "sent" : "not";
      } catch (e) {
        console.error(`${label}: a request could not be sent:`, e instanceof Error ? e.message : e);
        log.push(`${label}: could not ask ${input.submitterId}`);
        broke = true;
        return "error";
      }
    };
    // The first ask; again on a later run for those nothing could be sent to (ASK_UNFINISHED in the done steps).
    let unreached = false;
    if (!state || (state.state === "asked" && done.has(ASK_UNFINISHED))) {
      const before = state ? await askedAlready(m.id, period) : new Set<string>();
      broke = false;
      const asked = await askFirst(people, before, (p, standingInFor) => send({ metricId: m.id, submitterId: p.ask, senderId: ctx.wf.owner_id, period, queue, note: p.away ? "You stand in while your colleague is away." : undefined, standingInFor }, { marker: ASK_UNFINISHED }).then((sent) => sent === "sent"));
      if (broke) done.add(ASK_UNFINISHED); else done.delete(ASK_UNFINISHED);
      // Nobody reached because of an error: the period does not count as asked. The steps below still run.
      unreached = !state && broke && !asked.length;
      if (!unreached) await record([...done]);
      if (asked.length) log.push(`${label}: asked ${[...new Set(asked)].join(", ")}, due ${due}`);
      else if (!state && !broke) log.push(`${label}: nobody could be asked, due ${due}`);
    }
    for (const [i, s] of ctx.wf.config.steps.entries()) {
      if (done.has(i)) continue;
      if (s.type === "remind" && asOf >= shiftPeriod(due, "day", -s.daysBefore)) {
        const { reached: some, complete } = await sendStep(people, i, done, (p) => send({ metricId: m.id, submitterId: p.ask, senderId: ctx.wf.owner_id, period, queue, note: `Reminder, due ${due}.`, reminder: true, standingInFor: p.ask !== p.submitter ? p.submitter : undefined }, { step: i, marker: sendFailed(i, p.token) }));
        if (complete) done.add(i);
        if (some) log.push(`${label}: reminded`);
      }
      if (s.type === "escalate" && asOf > shiftPeriod(due, "day", s.daysAfter) ) {
        if (s.to === "stand-in") {
          const { reached: some, complete } = await sendStep(people.filter((p) => p.standIn && p.standIn !== p.ask), i, done, (p) => send({ metricId: m.id, submitterId: p.standIn!, senderId: ctx.wf.owner_id, period, queue, note: `The value was due ${due} and is still missing; you are the stand-in.`, standingInFor: p.submitter }, { step: i, marker: sendFailed(i, p.token) }));
          if (some) log.push(`${label}: asked the stand-in`);
          // A Feed has no Stand-in, and a fed Metric asks none: the owner hears of the missing value instead (spec 0012),
          // once, whatever became of the Stand-ins' messages.
          if (fed && !done.has(ownerTold(i))) {
            const tell = () => escalateToOwner(ctx, due, actorId, queue, feeds);
            // Recorded as told also where a message of this turn could not be made, so told then too.
            await step.done(tell, tell);
            log.push(`${label}: told the owner`);
            done.add(ownerTold(i));
          }
          // The Stand-ins are tried again on the next run.
          if (!complete) continue;
        } else {
          const tell = () => escalateToOwner(ctx, due, actorId, queue, feeds);
          await step.done(tell, tell);
          log.push(`${label}: told the owner`);
        }
        done.add(i);
      }
    }
    if (!unreached || reached || waiting.length || [...done].some(isDoneMarker)) await record([...done]);
  } } finally { await mine?.flush(); }
  // The second loop (spec 0045): what works once per Workflow and period, not per Metric. The same scope, so an Asking
  // Schedule decides when these steps run too; a step whose day the Workflow does not run on goes out on its next run day.
  const metrics = (rows ?? []).map((r) => normalizeMetric(r) as Metric);
  for (const wf of workflows.values()) {
    if (scope === "unscheduled" ? wf.config.asking : typeof scope === "object" && wf.id !== scope.workflowId) continue;
    if (!wf.config.steps.some((s) => s.type === "checklist" || s.type === "send_snapshot" || s.type === "call_webhook")) continue;
    try { log.push(...(await runCallWebhooks(workspaceId, wf, metrics, asOf, yearStart))); } catch (e) { console.error("Webhook steps could not be run:", e instanceof Error ? e.message : e); }
    // A failing item never fails the Metrics' run; its claim keeps it from going twice.
    try { log.push(...(await runChecklistItems(workspaceId, wf, metrics, asOf, yearStart))); } catch (e) { console.error("Checklist Items could not be run:", e instanceof Error ? e.message : e); }
    // Then the catch-up of the Send Snapshot step: a period may have finished while nothing changed (a Task closed by the owner, a step added).
    try { log.push(...(await runSendSnapshot(workspaceId, wf, metrics, asOf, yearStart))); } catch (e) { console.error("Send Snapshot could not be run:", e instanceof Error ? e.message : e); }
  }
  // Open Approvals whose Approver is now Away go on (spec 0094). The Workspace's daily run looks at those of every
  // Workflow, also one with an Asking Schedule of its own, whose next run may be weeks off. Before the digests below.
  const flowOf = new Map((rows ?? []).map((r) => [Number(r.id), r.workflow_id as number]));
  const moving = metrics.filter((m) => !m.formula && !m.archived_at && !skip?.has(flowOf.get(m.id)!) && (typeof scope === "string" || flowOf.get(m.id) === scope.workflowId));
  try { log.push(...(await moveAwayApprovals(workspaceId, asOf, moving, yearStart))); } catch (e) { console.error("Approvals of Away Approvers could not be moved:", e instanceof Error ? e.message : e); }
  // A whole run tells each Approver once what waits for them (spec 0080 ticket 16); a run of one Workflow or of what has no
  // schedule does not, and a failure never fails the run.
  if (scope === "all") {
    // Held values outside an Allowed range that nobody could be asked about get their task once someone qualifies (before the digests, so it is in them).
    await recheckWorkspaceHeld(workspaceId, asOf).catch((e) => console.error("Held values could not be asked again:", e instanceof Error ? e.message : e));
    try { log.push(...(await sendApprovalDigests(workspaceId, { queue }))); } catch (e) { console.error("Approvals messages could not be sent:", e instanceof Error ? e.message : e); }
  }
  return log;
}

/** Judges again the periods an Undo held as not approved and whose second look failed then (GLOSSARY: Undo). */
async function judgeAgain(ws: string, metrics: Metric[], actorId: string, yearStart: YearStart): Promise<string[]> {
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const log: string[] = [];
  for (const { metricId, period } of await periodsToJudgeAgain(ws, [...byId.keys()])) {
    const m = byId.get(metricId)!;
    try {
      const value = await latestValue(ws, metricId, period);
      if (!value) continue;
      // Under Add up the restored value is a total its sender may not be told (#1524).
      const done = await rejudgeRestored(metricId, period, value.submitter_id ?? actorId, { withheld: combinesValues(m) });
      log.push(...done.map((x) => `${m.name}, ${periodLabel(period, m.period, yearStart)}: ${x}`));
    } catch (e) {
      console.error("A period held after an Undo could not be checked:", e);
    }
  }
  return log;
}

/** Judges the values that wait for Approval with no one looking at them: held in the write that stored them (GLOSSARY:
 * Approval), but their Workflow run failed or never came. `minAgeMs` leaves a value alone whose own request may still be
 * running. A failure never stops the others: the next run tries again. */
export async function judgeUnapproved(ws: string, metrics: Pick<Metric, "id" | "name" | "period" | "submission_rule" | "in_period_aggregation">[], actorId: string, asOf: string | undefined, yearStart: YearStart, minAgeMs = 5 * 60_000): Promise<string[]> {
  if (!metrics.length) return [];
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const { data: waiting, error } = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", [...byId.keys()]).eq("unapproved", true).eq("state", "submitted").eq("so_far", false).lte("updated_at", new Date(Date.now() - minAgeMs).toISOString()).order("updated_at").limit(200);
  if (error) throw new Error("The held values could not be read.", { cause: error });
  const log: string[] = [];
  for (const r of waiting ?? []) {
    const m = byId.get(Number(r.metric_id))!;
    const period = String(r.period_start);
    try {
      const value = await latestValue(ws, m.id, period);
      if (!value) {
        // Nothing left to hold, and a row that never leaves would keep its place at the head of this list.
        await db().from("period_states").update({ unapproved: false }).eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).eq("state", "submitted");
        continue;
      }
      const { data: row } = await db().from("observations").select("imported").eq("workspace_id", ws).eq("id", value.id).maybeSingle();
      // Under Add up the value is a total its sender may not be told (#1524).
      const done = await onValue(m.id, period, value.submitter_id ?? actorId, { asOf, imported: !!row?.imported, withheld: combinesValues(m), retry: true });
      log.push(...done.map((x) => `${m.name}, ${periodLabel(period, m.period, yearStart)}: ${x}`));
    } catch (e) {
      console.error("A held value could not be checked:", e instanceof Error ? e.message : e);
    }
  }
  return log;
}

/** Locks the periods that a locking Publish step published before they had ended and that have ended by the run's day
 * (GLOSSARY: Lock; spec 0077), among the Metrics given: those the run covers whose Workflow still locks. Each locks in
 * one conditional update, so two runs at once never both follow it up; then what follows a Lock happens, once per
 * Workflow and period. A period unlocked, or waiting for Approval again, is no longer marked and is left alone. */
async function lockWhatWaited(ws: string, asOf: string, locking: { m: Metric; workflowId: number }[], yearStart: YearStart): Promise<string[]> {
  if (!locking.length) return [];
  const byId = new Map(locking.map((x) => [x.m.id, x]));
  const { data: waiting, error } = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", [...byId.keys()]).eq("lock_waits", true).eq("state", "published").lt("period_start", asOf).order("period_start");
  if (error) throw new Error("The waiting periods could not be read.", { cause: error });
  // By first day, oldest first. The same first day ends on different days for different spans.
  const ended = new Map<string, number[]>();
  for (const r of waiting ?? []) {
    const period = String(r.period_start);
    const { m } = byId.get(Number(r.metric_id))!;
    if (hasEnded(period, m.period, asOf)) ended.set(period, [...(ended.get(period) ?? []), m.id]);
  }
  const log: string[] = [];
  for (const [period, ids] of ended) {
    const { data: locked, error: failed } = await db().from("period_states").update({ state: "locked", lock_waits: false, updated_at: new Date().toISOString() }).eq("workspace_id", ws).eq("period_start", period).in("metric_id", ids).eq("lock_waits", true).eq("state", "published").select("metric_id");
    if (failed) throw new Error("The waiting periods could not be locked.", { cause: failed });
    const done = (locked ?? []).map((r) => byId.get(Number(r.metric_id))!);
    for (const { m } of done) log.push(`${m.name}, ${periodLabel(period, m.period, yearStart)}: locked, the period has ended`);
    await queueWebhookEvents(ws, "value.locked", { type: "workflow" }, done.map(({ m }) => ({ metricId: m.id, period })));
    for (const workflowId of new Set(done.map((x) => x.workflowId))) await afterLock(ws, workflowId, period);
  }
  return log;
}

/** Takes each running total onward whose Due Date is before the run's day (GLOSSARY: Due Date; spec 0077), oldest
 * period first, among the Metrics given: those the run covers. One whose Metric no longer adds up is a value like any
 * other and goes on at once. Each is claimed first, so two runs at once never both take it onward. A total that fails is
 * logged and stays so far, for the next run. */
async function finishTotals(ws: string, asOf: string, running: { m: Metric; wf: Workflow }[], actorId: string, yearStart: YearStart): Promise<string[]> {
  if (!running.length) return [];
  const byId = new Map(running.map((x) => [x.m.id, x]));
  const { data: waiting, error } = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", [...byId.keys()]).eq("so_far", true).eq("state", "submitted").order("period_start");
  if (error) throw new Error("The running totals could not be read.", { cause: error });
  const log: string[] = [];
  for (const r of waiting ?? []) {
    const period = String(r.period_start);
    const { m, wf } = byId.get(Number(r.metric_id))!;
    if (stillRunning(m, wf, period, asOf)) continue;
    const label = `${m.name}, ${periodLabel(period, m.period, yearStart)}`;
    let release: Release | null = null;
    try {
      release = await claimTotal(ws, m.id, period);
      // Another run has it, or it is no longer a running total.
      if (!release) continue;
      const value = await latestValue(ws, m.id, period);
      // Its values are gone: the period waits for one again. Only where it still holds the total, so that a period an
      // Undo has emptied meanwhile stays as the Undo left it, to be asked for.
      if (!value) {
        const { error: failed } = await db().from("period_states").update({ state: "asked", so_far: false, updated_at: new Date().toISOString() }).eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).eq("so_far", true).eq("state", "submitted");
        if (failed) throw failed;
      } else log.push(...(await onValue(m.id, period, value.submitter_id ?? actorId, { asOf })).map((x) => `${label}: ${x}`));
    } catch (e) {
      console.error(`The total of ${label} could not be finished:`, e instanceof Error ? e.message : e);
    } finally {
      await release?.();
    }
  }
  return log;
}

/** Gives back a claim on a running total. */
type Release = () => Promise<void>;

/** Longer than finishing one total takes: a claim this old was left by a run that stopped, and counts as free. */
const CLAIM_MS = 5 * 60_000;

/** Claims a running total for one caller to take onward (GLOSSARY: Due Date), in one conditional update: free, or else
 * held by a claim that is long over. Says how to give it back, which matters where the total stays running, or null when
 * somebody else holds it or the period is no running total any more. */
async function claimTotal(ws: string, metricId: number, period: string): Promise<Release | null> {
  const mine = new Date().toISOString();
  const take = () => db().from("period_states").update({ finishing_since: mine }).eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("so_far", true).eq("state", "submitted");
  let { data, error } = await take().is("finishing_since", null).select("metric_id");
  if (!error && !data?.length) ({ data, error } = await take().lt("finishing_since", new Date(Date.now() - CLAIM_MS).toISOString()).select("metric_id"));
  if (error) throw new Error("The running total could not be claimed.", { cause: error });
  if (!data?.length) return null;
  return async () => {
    const { error: kept } = await db().from("period_states").update({ finishing_since: null }).eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("finishing_since", mine);
    if (kept) console.error("A claim on a running total could not be given back:", kept);
  };
}

/** Whether a period's total is still running on a day (GLOSSARY: In-period Aggregation): the Metric adds up all values and
 * the period's Due Date is not over. A Due Date that is the period's last day (0 working days) still waits for its end. */
const stillRunning = (m: Metric, wf: Workflow, period: string, day: string) => m.submission_rule === "add" && day <= dueDate(period, m.period, wf.config);

/** Asks the Metric owner to follow up a missing value, naming the Feeds that should have sent it. */
async function escalateToOwner(ctx: Ctx, due: string, actorId: string, queue = false, feeds: string[] = []) {
  const from = feeds.length ? ` It should come from the Feed ${feeds.join(", ")}: check that it still runs.` : "";
  const [data] = await insertSealed("actions", ctx.ws, [{
    metric_id: ctx.m.id, period_start: ctx.period, asker_id: ctx.wf.owner_id === ctx.m.owner_id ? actorId : ctx.wf.owner_id, assignee_id: ctx.m.owner_id,
    question: `${ctx.m.name} for ${periodLabel(ctx.period, ctx.m.period, ctx.yearStart)} was due ${due} and is still missing.${from} Please follow up.`, kind: "question", purpose: "escalation",
  }], "id, asker_id") as { id: number; asker_id: string }[];
  if (data) await deliver({ kind: "question", actionId: data.id, senderId: data.asker_id, recipientId: ctx.m.owner_id, queue, source: { type: "workflow" } });
}

/** Whether a person of the Metric's workspace sees it now (Shares and Groups, as everywhere else). */
async function seesMetric(ctx: Ctx, person: string): Promise<boolean> {
  return (await visibleMetricIds(ctx.ws, person, await getMetrics(ctx.ws))).has(ctx.m.id);
}

/** Who approves a value, in order: the Approve step's Approvers but never the one the value is from, nor (for a Filled-in
 * Value, spec 0046) the one who entered it: nobody approves a value they entered or one entered for them. When that
 * leaves nobody (the submitter is the only Approver), the Metric's owner approves instead, else the Workflow's owner,
 * but only someone who sees the Metric: the Approval task shows its value, and neither of those two may be one of the
 * above. With nobody else at all, the step's choice decides (onValue): a Self-check by the submitter, or counting it
 * without Approval, never an Approval by the submitter nor by who entered it. A step that names nobody holds nothing back.
 * On a Hierarchy cell this is who is named, in place: who of them may be asked is `eligible`'s answer, so that a step
 * keeps its position when somebody loses sight mid-round (spec 0131). */
async function approversFor(ctx: Ctx, step: Extract<WorkflowStep, { type: "approve" }> | undefined, from: string, enteredBy: string | null = null): Promise<string[]> {
  if (!step?.approvers.length) return [];
  const left = (a: string | null | undefined) => Boolean(a) && a !== from && a !== enteredBy;
  // Named Approvers are chosen by the Workflow's owner for this purpose; only the fallback must already see the Metric.
  const named = step.approvers.filter(left);
  if (named.length) return named;
  for (const candidate of [ctx.m.owner_id, ctx.wf.owner_id]) {
    if (!left(candidate)) continue;
    // Only someone of this workspace who sees the Metric now (Shares and Groups as everywhere else).
    if (await seesMetric(ctx, candidate)) return [candidate];
  }
  return [];
}

/** Which of these may be asked now. On a Hierarchy cell only who sees it: the task shows its value, and only Item Access
 * gives that (naming someone on a Workflow does not). A failed read throws rather than pass anybody over. */
async function eligible(ctx: Ctx, people: string[]): Promise<string[]> {
  if (!people.length || !(await cellsAmong(ctx.ws, [ctx.m.id])).size) return people;
  const metrics = await getMetrics(ctx.ws);
  const sees = await Promise.all(people.map(async (p) => (await visibleMetricIdsStrict(ctx.ws, p, metrics)).has(ctx.m.id)));
  return people.filter((_, i) => sees[i]);
}

/** Who of these would be asked first: nobody while one of them does not see the cell, since the value is then held. */
async function firstAsked(ctx: Ctx, people: string[]): Promise<string | null> {
  return (await eligible(ctx, people)).length < people.length ? null : (people[0] ?? null);
}

/** Whose step of the round this task decides: a task that moved (Away, or handed on) still stands for who held it first. */
async function stepHolder(ws: string, task: { assignee_id: string; moved_from_action?: number | null }): Promise<string> {
  let at = task;
  for (let hops = 0; at.moved_from_action && hops < 50; hops++) {
    const { data } = await db().from("actions").select("assignee_id, moved_from_action").eq("workspace_id", ws).eq("id", at.moved_from_action).maybeSingle();
    if (!data) break;
    at = data as typeof task;
  }
  return at.assignee_id;
}

/** Someone who no longer sees a Hierarchy cell decides nothing about its value (spec 0131). */
async function assertStillSeesCell(ws: string, metricId: number, by: string): Promise<void> {
  // Every decision on a task passes here: a Locked Kit takes none, and says why.
  await assertKitOpen(ws, "metric", metricId);
  if (!(await cellsAmong(ws, [metricId])).size) return;
  if (!(await visibleMetricIdsStrict(ws, by, await getMetrics(ws))).has(metricId)) throw new Error("You do not see this number any more. Ask for access on its item of the Hierarchy.");
}

/** The note of a period that waits because no named Approver of a cell sees it: never counted without one (spec 0131). */
const NO_SIGHT_NOTE = "Waits for Approval: an Approver cannot see this number. Give every Approver access on its item of the Hierarchy, then enter the value again.";
const heldForSight = (about: string): StatePatch => ({ state: "approval", approval_step: null, approval_action_id: null, approval_for: about, note: NO_SIGHT_NOTE });

/** Whether a period is history for a Workflow as of today: before the period it works on (the last one that ended),
 * in the workspace's own time zone. */
async function beforeWorkingPeriod(ctx: Ctx, period: string): Promise<boolean> {
  return period < workingPeriod(await todayIn(ctx.ws), ctx.m.period, ctx.yearStart);
}

/** The Workspace's own time zone. */
export async function timeZoneOf(ws: string): Promise<string> {
  const { data } = await db().from("workspaces").select("time_zone").eq("id", ws).maybeSingle();
  return String(data?.time_zone ?? "UTC");
}

/** Today in the Workspace's own time zone. */
async function todayIn(ws: string): Promise<string> {
  return localTime(new Date(), await timeZoneOf(ws)).day;
}

/** Counts a made-up value of a Practice Workspace as through its Metric's Workflow (spec 0063): published, and locked
 * where the Workflow locks and the period has ended, so no run takes it for a value that just came in and asks for its
 * Approval; a request to follow it up is done. Sends nothing, neither a lock summary nor a Snapshot. Nothing happens on a Metric without a
 * Workflow. Internal to the core: its caller has checked the Workspace and written the value. */
export async function settleMadeUpValue(metricId: number, period: string): Promise<void> {
  const ctx = await metricCtx(metricId, period);
  if (!ctx) return;
  await closeActions(ctx.ws, { metricId, period, kind: "question", purposes: ["escalation"] }, { type: "workflow" }, "done");
  await setState(metricId, period, { ...(await publication(ctx)), approval_step: null, approval_action_id: null, note: "Made-up number for a Metric nobody submits." });
}

/** What a bulk change passes on to the Prompt. */
type AskExtra = Pick<Parameters<typeof deliverPrompt>[0], "onlyCombined" | "tellNotSent">;

/** The first request for a new Metric's value (a Set up from a Pack): for the period that ended last, which is what a
 * Workflow's run asks for. On a Metric with a Workflow the period is marked asked, so the next run reminds and
 * escalates for it without asking a second time. Internal to the core: its caller has checked who may ask. */
export async function askForEndedPeriod(metricId: number, submitterId: string, by: string, run?: AskingRun | null, extra?: AskExtra): ReturnType<typeof deliverPrompt> {
  const { data: m } = await db().from("metrics").select("workspace_id, period, workflow_id").eq("id", metricId).maybeSingle();
  if (!m) return false;
  const ws = String(m.workspace_id);
  const period = workingPeriod(await todayIn(ws), m.period as Period, await yearStartFor(ws, m.period as Period));
  const step = stepOf(run);
  const sent = await deliverPrompt({ ...extra, into: step.into, metricId, submitterId, senderId: by, period });
  if (sent && sent.state !== "failed" && !sent.notSent && m.workflow_id) await step.done(async () => {
    if (!(await getState(metricId, period))) await setState(metricId, period, { state: "asked", done_steps: await firstAskSteps(metricId, period) });
  });
  return sent;
}

/** The done steps of a period that one person alone was asked for: the next run still asks the others. Past the Due Date
 * nothing reminds, escalates or alerts for a period that was only just asked. */
async function firstAskSteps(metricId: number, period: string): Promise<number[]> {
  const ctx = await metricCtx(metricId, period);
  if (!ctx || (await todayIn(ctx.ws)) <= dueDate(period, ctx.m.period, ctx.wf.config)) return [ASK_UNFINISHED];
  return [ASKED_OVERDUE, ...ctx.wf.config.steps.flatMap((s, i) => (s.type === "remind" || s.type === "escalate" ? [i] : []))];
}

/** The first request to a Submitter just added: where the Metric follows a Workflow and the period that ended last has
 * no value yet, for that period, as the Workflow asks; otherwise as any Prompt. Internal to the core. */
export async function askNewSubmitter(metricId: number, submitterId: string, by: string, run?: AskingRun | null, extra?: AskExtra): ReturnType<typeof deliverPrompt> {
  const { data: m } = await db().from("metrics").select("workspace_id, period, workflow_id").eq("id", metricId).maybeSingle();
  if (m?.workflow_id) {
    const ws = String(m.workspace_id);
    const period = workingPeriod(await todayIn(ws), m.period as Period, await yearStartFor(ws, m.period as Period));
    if (!(await latestValue(ws, metricId, period))) return askForEndedPeriod(metricId, submitterId, by, run, extra);
  }
  const step = stepOf(run);
  const sent = await deliverPrompt({ ...extra, into: step.into, metricId, submitterId, senderId: by });
  await step.done(async () => {});
  return sent;
}

/** What a Metric's Workflow would do with a new value from a submitter, for a preview that writes nothing (spec 0026):
 * its check step, whether it approves every value, whether it has Approvers at all, who would be asked first (null
 * when nobody but the submitter could approve, and the value would wait), and the period it works on, before which
 * an Import counts at once. Null when the Metric has no Workflow: its values are published as they come. */
export type ValueOutlook = {
  check: Extract<WorkflowStep, { type: "check" }> | null;
  every: boolean;
  approves: boolean;
  approver: string | null;
  working: string;
  yearStart: YearStart;
  /** For a Metric that adds up all values: whether a period's total is still running today, so a new value is not
   * checked or approved yet. Left out for every other Metric. */
  soFar?: (period: string) => boolean;
};

/** The ValueOutlook of a Metric for a submitter; mirrors onValue, so the preview and the recording agree. */
export async function valueOutlook(metricId: number, submitterId: string, enteredBy: string | null = null): Promise<ValueOutlook | null> {
  const ctx = await metricCtx(metricId, "");
  if (!ctx) return null;
  const steps = ctx.wf.config.steps;
  const check = steps.find((s): s is Extract<WorkflowStep, { type: "check" }> => s.type === "check") ?? null;
  const approve = steps.find((s): s is Extract<WorkflowStep, { type: "approve" }> => s.type === "approve");
  const today = await todayIn(ctx.ws);
  const approves = Boolean(approve?.approvers.length);
  return {
    check,
    every: approve?.values === "every",
    approves,
    approver: approves ? await firstAsked(ctx, await approversFor(ctx, approve, submitterId, enteredBy)) : null,
    working: workingPeriod(today, ctx.m.period, ctx.yearStart),
    yearStart: ctx.yearStart,
    ...(ctx.m.submission_rule === "add" ? { soFar: (period: string) => stillRunning(ctx.m, ctx.wf, period, today) } : {}),
  };
}

/** How a new value goes through its Metric's Workflow (onValue). */
type ValueOpts = { imported?: boolean; selfChecked?: number; withoutDetails?: boolean; /** The value is a total its submitter must not be told (a late addition, #1524). */ withheld?: boolean; asOf?: string; /** Do not wait for the Due Date of a running total. */ finish?: boolean; /** The person who just approved the value outside the Allowed range: their yes counts for the first Approval step too, if they may decide it (#2618, one decision). */ rangeApprovedBy?: string; /** A run is trying a held value again: nothing is told while it stays where it was. */ retry?: boolean };

/** A value came in (or was corrected): check it, then ask for Approval or publish. Returns what happened, in words.
 * An Unusual Value waits for the Approvers; with an Approve step for every value, every value does. An Import
 * (GLOSSARY: Import) is not checked: a Feed's history should not raise an Approval per period, and its values are
 * marked as imported instead. Under Every value an Import counts at once only for history, a period before the one
 * the Workflow works on; one for that period or later waits like any value, so a Feed closing the month is approved.
 * When nobody but the submitter could approve it, the submitter checks it (GLOSSARY: Self-check) or it counts at
 * once, as the Approve step says. `selfChecked` is set only by correctSelfCheck, the id of the value the submitter
 * just typed while checking: if it is still the latest, it counts as confirmed instead of asking them again.
 * `withoutDetails` gives the short words a form link's reply shows: no reason and no Approver. `asOf` is a run's day,
 * by which a locking Publish step judges whether the period has ended.
 * A Metric that adds up all values keeps a running total until the period's Due Date is over: nothing is checked, asked,
 * published or locked before (spec 0077). It goes on at once with `finish` (Close the period, a Self-check round), and
 * where the period was sent back or a Correction of a final total was just accepted. */
export async function onValue(metricId: number, period: string, submitterId: string, opts: ValueOpts = {}): Promise<string[]> {
  // A value may be the one that opens a trial: whoever waits for it is invited now (GLOSSARY: Waiting Submitter).
  if (!opts.imported && !opts.retry) await releaseForMetric(metricId);
  const done = await workflowStep(metricId, period, submitterId, opts);
  // A retry that moved nothing (no Approver, an Undo underway) would otherwise tell the same thing on every run.
  if (opts.retry && (await getState(metricId, period))?.state === "submitted") return done;
  // An Import is silent, as for Alerts; a value waiting for Approval is announced when it is approved (publishDecided).
  if (!opts.imported) {
    await announceJourney("value.submitted", metricId, period, { by: "latest", once: "recording" });
    await announceRecorded(metricId, period);
  }
  // The one place a value that counts reaches the Alerts, whatever Source it came from and whether or not the Metric has
  // a Workflow (spec 0032): a value waiting for Approval is looked at only by Alerts that include those; an Import is silent.
  await checkAlerts(metricId, { imported: opts.imported, period });
  // The Workflow's own Tell steps look at the same value, for the people the Workflow's owner chose.
  await checkTells(metricId, { imported: opts.imported, period });
  return done;
}

/** Releases who waits in a Metric's Workspace. Never throws. */
async function releaseForMetric(metricId: number): Promise<void> {
  const { data } = await db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle();
  if (data) await (await import("./waiting-submitters")).releaseWaiting(data.workspace_id as string);
}

/** Tells the Personal Webhooks that picked this Metric (spec 0037) that a value counts: not while it waits for Approval or
 * is sent back. Only ids are written; the number is read when it is sent. Never throws. */
async function announceRecorded(metricId: number, period: string): Promise<void> {
  try {
    const [{ data: state }, { data: metric }, { data: latest }] = await Promise.all([
      db().from("period_states").select("state").eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
      db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle(),
      db().from("observations").select("source").eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).limit(1),
    ]);
    if (!metric || state?.state === "approval" || state?.state === "submitted") return;
    const stored = String(latest?.[0]?.source ?? "");
    // A webhook knows no file: it is typed, as by the web form.
    const from = stored === "mail" ? "email" : stored === "spreadsheet" ? "web_form" : stored;
    const type = (["web_form", "slack", "teams", "telegram", "email", "api", "mcp"] as const).find((t) => t === from) ?? "system";
    await queueWebhookEvent(String(metric.workspace_id), "value.recorded", { type }, { metricId, period });
  } catch (e) {
    console.error("Webhooks: could not announce a value:", (e as Error).message);
  }
}

/** After an Undo (GLOSSARY: Undo), the Workflow looks again at a restored value that had not been settled. It is not a
 * new value, so no "value recorded" Webhook and no Alert follows. A running total is left as it is, also once its Due
 * Date is over: only a run after that day, or Close the period, takes it onward, with what follows a final value. */
export async function rejudgeRestored(metricId: number, period: string, submitterId: string, opts: { withheld?: boolean } = {}): Promise<string[]> {
  // A restored value outside the Allowed range waits for that Approval again; the Workflow does not release it.
  const { data: wsRow } = await db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle();
  if (wsRow && (await holdRestoredIfOutside(String(wsRow.workspace_id), metricId, period, submitterId))) return [];
  // With a range and no Workflow, a restored value that fits is published (the Undo left the period "submitted", which nothing
  // else would move on). Never a rejected period, a running total or one the Workflow looks at.
  if (wsRow && !(await metricCtx(metricId, period)) && hasRange(await rangeForWrite(String(wsRow.workspace_id), metricId))) {
    await db().from("period_states").update({ state: "published", updated_at: new Date().toISOString() }).eq("metric_id", metricId).eq("period_start", period).eq("state", "submitted").eq("so_far", false).eq("rejected", false);
  }
  const state = await getState(metricId, period);
  // Without a Workflow nothing will take it onward, so the step below releases it.
  if (state?.state === "submitted" && state.so_far && (await metricCtx(metricId, period))) return [];
  return workflowStep(metricId, period, submitterId, opts);
}

/** The Workflow's own part of a new value: check, Approval or publish. An Undo while it works ends it: what it decided
 * is written only if no value of the period was undone since it began, and the Undo then says what the period is and has
 * a restored value judged where that is needed (GLOSSARY: Undo). */
async function workflowStep(metricId: number, period: string, submitterId: string, opts: ValueOpts): Promise<string[]> {
  // Counted before the value is read.
  return (await judgeValue(metricId, period, submitterId, opts, await undosOf(metricId, period))) ?? [];
}

/** Judges the latest value of a period and writes what follows; null when a value of it was undone since `undos` was
 * counted, in which case no state is written and no task of this round stays open. */
async function judgeValue(metricId: number, period: string, submitterId: string, opts: ValueOpts, undos: number): Promise<string[] | null> {
  // A period held because its value lies outside the Allowed range waits for that Approval (range-hold.ts); a Workflow's
  // check does not release it. A fitting value has already released it in the same transaction as the write.
  const held = await getState(metricId, period);
  if (held?.state === "approval" && (held as { held_for_range?: boolean }).held_for_range) return [];
  const found = await metricCtx(metricId, period);
  if (!found) {
    // With no Workflow nothing has checked this value: the period waits neither for a Lock nor for a Due Date.
    await stopWaiting([metricId], period).catch((e) => console.error("A waiting period could not be released:", e));
    await releaseRunningTotals([metricId], period).catch((e) => console.error("A running total could not be released:", e));
    return [];
  }
  const ctx: Ctx = { ...found, asOf: opts.asOf, quiet: opts.imported };
  const value = await latestValue(ctx.ws, metricId, period);
  if (!value) return [];
  const undone = async () => (await undosOf(metricId, period)) !== undos;
  const write = (patch: StatePatch) => setJudgedState(metricId, period, undos, patch);
  // An Undo came between the task and the state: the task just asked can decide nothing.
  const withdraw = async (actionId: number | null) => {
    if (actionId !== null) await closeActions(ctx.ws, { ids: [actionId] }, { type: "workflow" }, "closed");
    return null;
  };
  // The value is no longer missing, so the owner's request to follow it up is done, however the value is judged next.
  await closeActions(ctx.ws, { metricId, period, kind: "question", purposes: ["escalation"] }, { type: "workflow" }, "done");
  // A period that was sent back, or whose Correction was just accepted, is past running: it goes on at once.
  const was = opts.finish ? null : await getState(metricId, period);
  const decided = was?.state === "submitted" && !was.so_far;
  if (!opts.finish && !decided && stillRunning(ctx.m, ctx.wf, period, ctx.asOf ?? (await todayIn(ctx.ws)))) {
    // Read before the look for an Undo, so that a task its second look asks for is not among them.
    const earlier = await roundTasks(ctx);
    // Nothing is closed for a value that was undone meanwhile.
    if (await undone()) return null;
    // A task from an earlier round can decide nothing about a total that is still growing.
    await closeActions(ctx.ws, { ids: earlier }, { type: "workflow" }, "closed");
    if (!(await write({ state: "submitted", so_far: true, approval_step: null, approval_action_id: null, approval_for: null, note: null }))) return null;
    return [`added to the total so far; it becomes final after ${dueDate(period, ctx.m.period, ctx.wf.config)}`];
  }
  const steps = ctx.wf.config.steps;
  const check = steps.find((s): s is Extract<WorkflowStep, { type: "check" }> => s.type === "check");
  const approve = steps.find((s): s is Extract<WorkflowStep, { type: "approve" }> => s.type === "approve");
  let reasons: string[] = [];
  if (check && !opts.imported) {
    const before = shiftPeriod(period, ctx.m.period, -1);
    const prev = await latestValue(ctx.ws, metricId, before);
    const { data: targetRows } = await db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ctx.ws).eq("metric_id", metricId).eq("kind", "target");
    const targets = (await openRows("series_values", ctx.ws, targetRows, "display")) as { period_start: string; value: number | null }[];
    const t = targetFor(ctx.m, period, targets.filter((x) => typeof x.value === "number").map((x) => ({ period: x.period_start, value: x.value as number })));
    reasons = unusualReasons(ctx.m, Number(value.value), prev ? Number(prev.value) : undefined, before, check, ctx.yearStart, ctx.numberStyle, t);
  }
  // A sender of a Hierarchy cell is told no number they may not see: no Self-check over a total others are in, and
  // no reasons (they name an earlier value or a Target).
  if (ctx.m.hierarchy_item_id) {
    const blind = !(await eligible(ctx, [submitterId])).length;
    const withheld = opts.withheld || (blind && reasons.length > 0) || (await cellValueHidden(ctx.ws, ctx.m, submitterId));
    opts = { ...opts, withheld, withoutDetails: opts.withoutDetails || blind };
  }
  // A step stored without the choice holds back Unusual Values only, as before the choice existed.
  const every = approve?.values === "every" && (!opts.imported || !(await beforeWorkingPeriod(ctx, period)));
  // Asked only when a value needs Approval: who sees the Metric is not cheap to work out.
  const named = reasons.length || every ? await approversFor(ctx, approve, submitterId, value.entered_by) : [];
  const approvers = await eligible(ctx, named);
  // Read before the look for an Undo, so that a task its second look asks for is not among them.
  const earlier = await roundTasks(ctx);
  // Looked at again right before the tasks: none is closed or asked for a value that was undone meanwhile. The state is
  // written only if none was undone by then either (setJudgedState).
  if (await undone()) return null;
  // A new value restarts approval: approval and Self-check tasks from an earlier round can no longer decide anything.
  await closeActions(ctx.ws, { ids: earlier }, { type: "workflow" }, "closed");
  // Never with an Approval fewer than named: one Approver who does not see the cell holds the value (spec 0131).
  if (approvers.length < named.length) {
    if (!(await write(heldForSight(submitterId)))) return null;
    return ["waits for approval: an Approver cannot see this number"];
  }
  // Approval is needed, but the submitter is the only person who could give it. Never an Approval by them: the step
  // says whether they check it themselves (a Self-check, the default) or it counts without Approval, said in a note.
  if ((reasons.length || every) && approve?.approvers.length && !approvers.length) {
    // A Feed is a program: it cannot check anything, and nobody stands behind its value, so it waits under either
    // choice, as before the choice existed.
    if ((await feedsAmong([submitterId])).size) {
      if (!(await write({ state: "approval", approval_step: null, approval_action_id: null, approval_for: submitterId, note: "Waits for Approval: nobody but the Feed that sent it can approve it. Add an Approver to the Workflow." }))) return null;
      return ["waits for approval: nobody but the Feed that sent it can approve it"];
    }
    // Never for a Filled-in Value: someone else typed it, so it is not counted unchecked; its submitter checks it (spec 0046).
    if (approve.nobodyElse === "count" && !value.entered_by) {
      const counted = await publish(ctx, undos, COUNTED_NOTE);
      if (!counted) return null;
      await recordAudit(ctx.ws, null, { kind: "approval.skipped", object: { type: "metric", id: metricId, name: ctx.m.name }, details: { period, submitter: submitterId, workflow: ctx.wf.id } });
      return [`counted without approval: nobody else could approve it; ${counted}`];
    }
    if (opts.selfChecked !== undefined && opts.selfChecked === value.id) {
      const confirmed = await publish(ctx, undos, CONFIRMED_NOTE);
      return confirmed ? [`corrected and confirmed by the submitter; ${confirmed}`] : null;
    }
    // A Self-check shows the value to its submitter, so a total they must not be told waits for another Approver.
    if (opts.withheld) {
      if (!(await write({ state: "approval", approval_step: null, approval_action_id: null, approval_for: submitterId, note: "Waits for Approval: nobody can check it who may be shown it. Add an Approver to the Workflow." }))) return null;
      return ["waits for approval: add an Approver to the Workflow"];
    }
    const actionId = await requestSelfCheck(ctx, submitterId, reasons, Number(value.value), value.id as number);
    if (!(await write({ state: "approval", approval_step: null, approval_action_id: actionId, approval_for: submitterId, note: `Waits for its submitter to check it: nobody else can approve it.${reasons.length ? ` ${reasons.join("; ")}` : ""}` }))) return withdraw(actionId);
    await announceWaiting(ctx);
    // Queued after the state is set, so a send can never see the value as published.
    if (reasons.length) await queueWebhookEvent(ctx.ws, "value.unusual", { type: "workflow" }, { metricId, period });
    return ["nobody else can approve it: its submitter checks it"];
  }
  // The range yes is bound to the VALUE it was given for: counted only while the latest recording of the period is the one
  // that approval was recorded on (outside_approved_recording_id); a newer value, Correction or Undo asks the Approvers as usual.
  // Returns the recording the yes was given on when it is still the latest one, else null. Only a first look: the write below
  // compares it again under the period's lock (setStateIfSameValue), so a value landing in between is never published on this yes.
  const sameValue = async (): Promise<number | null> => {
    const { data: st, error } = await db().from("period_states").select("outside_approved_recording_id, outside_approved_by").eq("metric_id", metricId).eq("period_start", period).maybeSingle();
    const { data: rec, error: e2 } = await db().from("value_recordings").select("id").eq("metric_id", metricId).eq("period_start", period).is("undone_at", null).order("id", { ascending: false }).limit(1);
    if (error || e2 || !st?.outside_approved_recording_id || !rec?.[0]) return null;
    return Number(rec[0].id) === Number(st.outside_approved_recording_id) && st.outside_approved_by === opts.rangeApprovedBy ? Number(rec[0].id) : null;
  };
  // Only when the Workflow approves EVERY value and holds none for Unusual-Value reasons: the range task names the range alone, so a
  // yes on it never covers reasons its approver was not shown (spec 0107); with reasons the Approvers are asked as usual.
  const approvedRecording = every && !reasons.length && approvers.length && opts.rangeApprovedBy && approvers[0] === opts.rangeApprovedBy ? await sameValue() : null;
  if (approvedRecording !== null) {
    // ONE decision (#2618): the person who approved the value outside the range is the first Approver this Workflow would ask
    // (approversFor already leaves out the submitter and whoever entered it, and takes only named Approvers or the Owners who see
    // the Metric), so their yes counts for that step and they are not asked twice. Never anyone else: a range approver who may not
    // decide the Workflow step is not in `approvers`, and the Workflow asks as it would for any value.
    const by = opts.rangeApprovedBy as string;
    const audit = () => recordAudit(ctx.ws, by, { kind: "approval.given", object: { type: "metric", id: metricId, name: ctx.m.name }, details: { period, step: 1, entered_by: value.entered_by ?? null, with_range: true } });
    const later = named.slice(named.indexOf(by) + 1);
    if (!later.length) {
      // The publish itself checks, under the lock, that the yes still stands on the latest value (#2806); if a newer value came
      // in, nothing is written and this run ends: the newer value's own run judges it, from its own reasons. The audit follows the write.
      const next = await publication(ctx);
      const done = await setStateIfSameValue(metricId, period, undos, approvedRecording, by, { ...next, approval_step: null, approval_action_id: null });
      if (done !== "written") return null;
      if (next.state === "locked") await afterLock(ctx.ws, ctx.wf.id, period);
      await audit();
      await announcePublished(ctx, next.state);
      return [`approved once for the range and the Workflow; ${publishedLabel(next.state)}`];
    } else {
      // The step-1 state is written under the same lock and comparison (#2806): a newer value in between leaves nothing
      // written, the task just asked is closed and this run ends: the newer value's own run asks, from its own reasons.
      const next = await askApproval(ctx, approvers[1],
        (round) => requestApproval(ctx, approvers[1], submitterId, reasons, Number(value.value), opts.withheld, { ...round, row: { earlier_approvers: [by] } }),
        async (actionId) => {
          return (await setStateIfSameValue(metricId, period, undos, approvedRecording, by, { state: "approval", approval_step: named.indexOf(approvers[1]), approval_action_id: actionId, approval_for: submitterId, note: reasons.join("; ") })) === "written";
        });
      if (!next.holder) return withdraw(next.actionId);
      await announceWaiting(ctx);
      await audit();
      return [`approved once for the range and the Workflow, approval asked from ${next.holder}`];
    }
  }
  if ((reasons.length || every) && approvers.length) {
    // An Unusual Value waits for Approval: the Webhooks that chose it hear of the Metric and period, never of the value.
    const asked = await askApproval(ctx, approvers[0],
      (round) => requestApproval(ctx, approvers[0], submitterId, reasons, Number(value.value), opts.withheld, round),
      async (actionId) => Boolean(await write({ state: "approval", approval_step: named.indexOf(approvers[0]), approval_action_id: actionId, approval_for: submitterId, note: reasons.join("; ") })));
    if (!asked.holder) return withdraw(asked.actionId);
    await announceWaiting(ctx);
    // Queued after the state is set, so a send can never see the value as published.
    if (reasons.length) await queueWebhookEvent(ctx.ws, "value.unusual", { type: "workflow" }, { metricId, period });
    const why = !reasons.length ? "every value is approved" : opts.withoutDetails ? "unusual" : `unusual (${reasons.join("; ")})`;
    return [`${why}, approval asked${opts.withoutDetails ? "" : ` from ${asked.holder}`}`];
  }
  const published = await publish(ctx, undos);
  return published ? [published] : null;
}

/** The Approval and Self-check tasks of the period that are open. */
async function roundTasks(ctx: Ctx): Promise<number[]> {
  const { data, error } = await db().from("actions").select("id").eq("workspace_id", ctx.ws).eq("metric_id", ctx.m.id).eq("period_start", ctx.period)
    .eq("kind", "task").in("purpose", ["approval", "self_check"]).eq("status", "open");
  if (error) throw new Error("The earlier tasks could not be read.", { cause: error });
  return (data ?? []).map((a) => Number(a.id));
}

/** Asks the next approver for Approval, as a task. */
async function requestApproval(ctx: Ctx, approver: string, submitterId: string, reasons: string[], value: number, withheld = false, round: TaskRound = {}) {
  // A task's asker reads its Thread, which holds the value: a submitter who must not be told it never asks. The Metric
  // Owner does, or, where they are the approver, the Workflow's owner if they see the Metric.
  const instead = async () => (approver === ctx.m.owner_id && ctx.wf.owner_id !== submitterId && (await seesMetric(ctx, ctx.wf.owner_id)) ? ctx.wf.owner_id : ctx.m.owner_id);
  const asker = withheld ? await instead() : submitterId === approver ? ctx.wf.owner_id : submitterId;
  const [data] = await insertSealed("actions", ctx.ws, [{
    metric_id: ctx.m.id, period_start: ctx.period, asker_id: asker, assignee_id: approver,
    // Without reasons the value waits because every value is approved here, not because it is unusual.
    question: `Approve ${ctx.m.name} for ${periodLabel(ctx.period, ctx.m.period, ctx.yearStart)}: ${formatExact(ctx.m, value, ctx.numberStyle)}${reasons.length ? `, ${reasons.join(", ")}` : ""}. Reply “approve”, or “send back:” with what to check.`,
    kind: "task", purpose: "approval", ...round.row,
  }], "id, asker_id") as { id: number; asker_id: string }[];
  const send = async () => { if (data) await deliver({ kind: "task", actionId: data.id, senderId: data.asker_id, recipientId: approver, via: approvalWay(), source: { type: "workflow" } }); };
  if (round.sendLater) round.sendLater(send); else await send();
  return (data?.id as number | undefined) ?? null;
}

/** What a task keeps about its round (spec 0094), and, for a moved one, a way to send it once the move holds. */
type TaskRound = { row?: { earlier_approvers?: string[]; moved_from?: string; moved_by?: string | null; moved_from_action?: number }; sendLater?: (send: () => Promise<void>) => void };

/** Asks the submitter to check their own value, as a task (GLOSSARY: Self-check): only when nobody else could
 * approve it. Its purpose is not "approval", so approve() never takes it and the four-eyes rule there stays whole.
 * Asked by the submitter too: the Workflow's owner may not see the Metric, and a task's asker reads its Thread. */
async function requestSelfCheck(ctx: Ctx, submitterId: string, reasons: string[], value: number, observationId: number) {
  // The question is sealed with the Workspace Key (sealed-columns.ts), as every task's is.
  const [data] = await insertSealed("actions", ctx.ws, [{
    metric_id: ctx.m.id, period_start: ctx.period, observation_id: observationId, asker_id: submitterId, assignee_id: submitterId,
    question: `Check your value: ${formatExact(ctx.m, value, ctx.numberStyle)} for ${periodLabel(ctx.period, ctx.m.period, ctx.yearStart)}${reasons.length ? `, ${reasons.join(", ")}` : ""}. Is that right? Nobody else can approve it. Reply “confirm”, or “Correction: <value>”.`,
    kind: "task", purpose: "self_check",
  }], "id, asker_id") as { id: number; asker_id: string }[];
  if (data) await deliver({ kind: "task", actionId: data.id, senderId: data.asker_id, recipientId: submitterId, source: { type: "workflow" } });
  return (data?.id as number | undefined) ?? null;
}

/** The period note of a value its submitter confirmed in a Self-check: never called an Approval. */
const CONFIRMED_NOTE = "Confirmed by the submitter: nobody else could approve it.";
/** The period note of a value counted at once because nobody but its submitter could approve it. */
const COUNTED_NOTE = "Counted without approval: nobody else could approve it.";

/** Publishes a judged period, locking it if the Workflow says so and it has ended, with a note when given (why it
 * counts). Null when an Undo came since `undos` was counted: nothing is written then. */
async function publish(ctx: Ctx, undos: number, note?: string): Promise<string | null> {
  const next = await publication(ctx);
  if (!(await setJudgedState(ctx.m.id, ctx.period, undos, { ...next, approval_step: null, approval_action_id: null, ...(note ? { note } : {}) }))) return null;
  await announcePublished(ctx, next.state);
  if (next.state === "locked") await afterLock(ctx.ws, ctx.wf.id, ctx.period);
  return publishedLabel(next.state);
}

/** `value.published`, or `value.locked` where the Publish step locked at once: once per recorded value. */
async function announcePublished(ctx: Ctx, state: string): Promise<void> {
  const { m: { id: metricId }, period } = ctx;
  if (ctx.quiet) return;
  await announceJourney(state === "locked" ? "value.locked" : "value.published", metricId, period, { source: { type: "workflow" }, once: "recording" });
}

/** `value.approval_requested`, queued after the state is set so a send never sees the value as published. */
async function announceWaiting(ctx: Ctx): Promise<void> {
  const { m: { id: metricId }, period } = ctx;
  if (ctx.quiet) return;
  await announceJourney("value.approval_requested", metricId, period, { source: { type: "workflow" }, by: "latest" });
}

/** Whether a Workflow's Publish step locks. */
const locks = (wf: Workflow) => wf.config.steps.some((s) => s.type === "publish" && s.lock);

/** Whether a period is over on a day: that day comes after its last one. */
const hasEnded = (period: string, span: Period, day: string) => periodEnd(period, span) < day;

/** What publishing a period gives (GLOSSARY: Lock): no period locks before it has ended (spec 0077). One that a locking
 * Publish step publishes earlier is marked to wait, and the first run after its end locks it (lockWhatWaited). */
async function publication(ctx: Ctx): Promise<{ state: "locked" | "published"; lock_waits: boolean }> {
  if (!locks(ctx.wf)) return { state: "published", lock_waits: false };
  return hasEnded(ctx.period, ctx.m.period, ctx.asOf ?? (await todayIn(ctx.ws))) ? { state: "locked", lock_waits: false } : { state: "published", lock_waits: true };
}

const publishedLabel = (state: "locked" | "published") => (state === "locked" ? "published and locked" : "published");

/** Publishes a period only while it still waits on this task, in one statement: a value that came in after the task
 * was decided started a round of its own, which this decision must not overwrite. Says what it became, or null when
 * such a value did come in. */
async function publishDecided(ctx: Ctx, actionId: number, note?: string): Promise<string | null> {
  // The note is sealed for its row, like every period's note (spec 0028).
  const sealedNote = note ? (await sealRow("period_states", ctx.ws, { metric_id: ctx.m.id, period_start: ctx.period, note })).note : null;
  const next = await publication(ctx);
  const { data } = await db().from("period_states")
    .update({ ...next, approval_step: null, approval_action_id: null, ...(note ? { note: sealedNote } : {}), updated_at: new Date().toISOString() })
    .eq("metric_id", ctx.m.id).eq("period_start", ctx.period).eq("state", "approval").eq("approval_action_id", actionId).select("metric_id");
  if (data?.length) await announcePublished(ctx, next.state);
  if (data?.length && next.state === "locked") await afterLock(ctx.ws, ctx.wf.id, ctx.period);
  if (data?.length) await announceRecorded(ctx.m.id, ctx.period);
  return data?.length ? publishedLabel(next.state) : null;
}

/** An open Self-check task of the workspace that is the person's own and that the period still waits on, with the
 * Metric's context; refused otherwise. Only the value's own submitter holds one, and only for their value. */
async function openSelfCheck(ws: string, actionId: number, by: string) {
  const { data: a } = await db().from("actions").select("*").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a || a.purpose !== "self_check" || a.assignee_id !== by || a.status !== "open") throw new Error("This check is not yours, or it is done.");
  await assertStillSeesCell(ws, a.metric_id, by);
  const state = await getState(a.metric_id, a.period_start);
  const ctx = await metricCtx(a.metric_id, a.period_start);
  if (!ctx || state?.state !== "approval" || state.approval_action_id !== actionId || state.approval_for !== by) throw new Error("This value is not waiting for this check.");
  return { a, ctx };
}

// Closed only while still open and still the submitter's own, in one statement: two presses at once decide once, the second is refused.
/** Closes an Approval or Self-check that is still open and still `by`'s, once (exported for its test); throws when it is
 * not. With `whileHeld` the task stays closed only if that work succeeds. */
export async function claimTask(ws: string, actionId: number, by: string, source: ChangeSource, whileHeld?: () => Promise<void>): Promise<void> {
  const { changed } = await changeActionState(ws, actionId, { to: "closed", from: ["open"], reason: "done", guard: { purpose: "approval_or_self_check", assigneeId: by }, whileHeld }, source);
  if (!changed) throw new Error("This check is not yours, or it is done.");
}

/** The submitter confirms their own value in a Self-check: it counts, recorded as confirmed by the submitter in the
 * Thread, the period's note and the Audit Log, never as an Approval. If someone else could approve it by now (an
 * Approver was added), the four-eyes rule applies again: they are asked instead and nothing is published. */
export async function confirmSelfCheck(ws: string, actionId: number, by: string, source: ChangeSource = FROM_APP): Promise<string> {
  const { a, ctx } = await openSelfCheck(ws, actionId, by);
  const step = ctx.wf.config.steps.find((s): s is Extract<WorkflowStep, { type: "approve" }> => s.type === "approve");
  const latest = await latestValue(ws, a.metric_id, a.period_start);
  if ((await approversFor(ctx, step, by, latest?.entered_by ?? null)).length) {
    // onValue closes this task and asks the Approver: the value is checked as a new round.
    const log = await onValue(a.metric_id, a.period_start, by, { finish: true });
    return `Someone else can approve it now: ${log.join("; ")}.`;
  }
  await claimTask(ws, actionId, by, source);
  const published = await publishDecided(ctx, actionId, CONFIRMED_NOTE);
  if (!published) throw new Error("A newer value came in: it is checked instead.");
  await insertSealed("thread_messages", ws, [{ action_id: actionId, author_id: by, body: "Confirmed by the submitter." }]);
  await recordAudit(ws, by, { kind: "self_check.confirmed", object: { type: "metric", id: a.metric_id, name: ctx.m.name }, details: { period: a.period_start, entered_by: latest?.entered_by ?? null } });
  await announceJourney("value.approved", a.metric_id, a.period_start, { source, personId: by });
  // The value counts from now on, as after an Approval: Alerts and the Workflow's Tell steps look at it here.
  await checkAlerts(a.metric_id, { period: a.period_start });
  await checkTells(a.metric_id, { period: a.period_start });
  return `Confirmed by you; ${published}.`;
}

/** Whether a corrected value must stay out of every number until the Workflow passes it: the value there now is left out
 * (waiting for Approval, or sent back) and its Metric has a Workflow. A value that needs Approval never counts until
 * approved (GLOSSARY: Approval). Read it before the Correction is written, which clears the mark. */
export async function waitsForWorkflow(metricId: number, period: string): Promise<boolean> {
  const { data: state } = await db().from("period_states").select("state, rejected").eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  if (!state?.rejected && state?.state !== "approval") return false;
  const { data: m } = await db().from("metrics").select("workflow_id").eq("id", metricId).maybeSingle();
  return !!m?.workflow_id;
}

/** After a Correction is written and before the Workflow looks at it: leaves the period out, or lets it count. Only a
 * "submitted" period: one held by the Allowed range or published by the Workflow says so by its state. */
export async function markLeftOut(metricId: number, period: string, leftOut: boolean): Promise<void> {
  await db().from("period_states").update({ rejected: leftOut }).eq("metric_id", metricId).eq("period_start", period).eq("state", "submitted");
}

/** The submitter corrects their own value in a Self-check, as a Correction: the new value replaces it (the first is
 * kept as the original) and goes through the Workflow again. Since they just typed it while checking, it then counts
 * as confirmed by them if still nobody else could approve it; otherwise the Approvers decide as for any value. */
export async function correctSelfCheck(ws: string, actionId: number, by: string, value: number, source: ChangeSource = FROM_APP): Promise<string> {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) >= 1e15) throw new Error("Give the corrected value as a number.");
  const { a } = await openSelfCheck(ws, actionId, by);
  // A Rating's Self-check is corrected to a Step only (spec 0122): asked after the check is opened for this person (it writes nothing) and before the task is claimed.
  await assertStepFor(ws, a.metric_id as number, value);
  // Only the value this check is about, of this Metric in this workspace.
  const place = { workspaceId: ws, metricId: a.metric_id as number, period: a.period_start as string };
  const was = a.observation_id ? await readForReplacing(place, a.observation_id) : null;
  if (!was) throw new Error("This value is not waiting for this check.");
  // The task is claimed first, so that a confirmation at the same moment cannot decide too; it stays open when the value
  // is not written. The number is the submitter's own now, typed by them: a value someone else had entered for them is
  // theirs (spec 0046).
  // With a range the period is held before the number is written (and the Correction refused if it cannot be), judged after.
  let heldFirst: unknown = null;
  const leftOut = await waitsForWorkflow(place.metricId, place.period);
  await claimTask(ws, actionId, by, source, async () => {
    heldFirst = await holdBeforeCorrection(ws, place.metricId, place.period, by);
    try { await replaceValue(place, was, value, true); } catch (e) { await releaseAfterRefusedCorrection(ws, place.metricId, place.period, by, heldFirst); throw e; }
  });
  // The notes of the value it replaced become history (spec 0064).
  await notesAfterValue(ws, { metricId: place.metricId, period: place.period, observationId: was.id, before: was.value, after: value, replaces: true });
  await insertSealed("thread_messages", ws, [{ action_id: actionId, author_id: by, body: "Corrected by the submitter.", correction_value: value, correction_status: "accepted" }]);
  const m = await openOne("metrics", ws, (await db().from("metrics").select("id, name").eq("id", a.metric_id).eq("workspace_id", ws).maybeSingle()).data);
  await recordAudit(ws, by, { kind: "self_check.corrected", object: { type: "metric", id: a.metric_id, name: m?.name ?? null }, details: { period: a.period_start, action_id: actionId } });
  // The corrected value meets the Allowed range like a new one: outside it, the period waits for that Approval, not the Self-check.
  if (heldFirst) await judgeCorrected(ws, a.metric_id, a.period_start, by, heldFirst);
  else await setState(a.metric_id, a.period_start, { state: "submitted", approval_step: null, approval_action_id: null, note: null, rejected: leftOut });
  await markLeftOut(a.metric_id, a.period_start, leftOut);
  await announceJourney("value.corrected", a.metric_id, a.period_start, { source, personId: by });
  return (await onValue(a.metric_id, a.period_start, by, { selfChecked: was.id, finish: true })).join("; ");
}

const approveStep = (wf: Workflow) => wf.config.steps.find((s): s is Extract<WorkflowStep, { type: "approve" }> => s.type === "approve");

/** What a waiting Approval's round is, for the rules of who may take it (approval-takers.ts). */
async function roundOf(ctx: Ctx, state: PeriodState, task: { asker_id: string; earlier_approvers?: string[] | null }): Promise<{ round: ApprovalRound; about: string; value: number }> {
  const latest = await latestValue(ctx.ws, ctx.m.id, ctx.period);
  const about: string = state.approval_for ?? latest?.submitter_id ?? task.asker_id;
  const step = approveStep(ctx.wf);
  const enteredBy: string | null = latest?.entered_by ?? null;
  return {
    about, value: Number(latest?.value),
    round: {
      ws: ctx.ws, metricId: ctx.m.id, metrics: await getMetrics(ctx.ws), step, named: await approversFor(ctx, step, about, enteredBy), index: state.approval_step ?? 0,
      from: [about, latest?.submitter_id].filter((p): p is string => Boolean(p)), enteredBy, earlier: task.earlier_approvers ?? [],
    },
  };
}

/** The rules of who may take an Approval, asked again of whoever decides it (spec 0094). A task that was moved meets all
 * of them; any task refuses a person who already approved this value at an earlier step. */
async function mayStillDecide(ctx: Ctx, state: PeriodState, task: { asker_id: string; earlier_approvers?: string[] | null; moved_from?: string | null }, by: string): Promise<void> {
  const refusal = task.moved_from ? await takerRefusal((await roundOf(ctx, state, task)).round, by)
    : (task.earlier_approvers ?? []).includes(by) ? "You already approved it at an earlier step, and each step is a different person." : null;
  // Begins with "This approval": a sign-in-free link that meets it is given back (action-links.ts).
  if (refusal) throw new Error(`This approval cannot be decided by you. ${refusal}`);
}

/** The task, state and Metric of an Approval that waits right now, or null. */
async function waitingApproval(ws: string, actionId: number) {
  const { data: a } = await db().from("actions").select("*").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a || a.purpose !== "approval" || a.kind !== "task" || a.status !== "open" || a.metric_id === null) return null;
  const state = await getState(a.metric_id, a.period_start);
  const ctx = await metricCtx(a.metric_id, a.period_start);
  if (!ctx || ctx.ws !== ws || state?.state !== "approval" || state.approval_action_id !== actionId || state.approval_step === null) return null;
  // A task of the Allowed range is decided by range-hold.ts only: it is never moved or handed on as a Workflow's own Approval.
  if (a.held_recording_id != null || (state as { held_for_range?: boolean }).held_for_range) return null;
  return { a, state, ctx };
}

/** A Locked Kit's Approval waits where it is: nobody may be offered it or take it until the kit is unlocked. */
const kitHolds = async (ws: string, metricId: number, lockedMetrics?: ReadonlySet<number>) => (lockedMetrics ?? (await lockedKitThings(ws)).metric).has(metricId);

/** Who a waiting Approval is with and who owns its Workflow, or null. For callers that then check the acting person.
 * `holdersOwn` is false for someone it was moved to who is not the step's own Approver: they decide it, and cannot hand
 * it on (spec 0094). */
export async function approvalHolder(ws: string, actionId: number): Promise<{ approverId: string; workflowOwnerId: string; holdersOwn: boolean } | null> {
  const w = await waitingApproval(ws, actionId);
  if (!w || await kitHolds(ws, w.ctx.m.id)) return null;
  const approverId = w.a.assignee_id as string;
  let holdersOwn = !w.a.moved_from;
  if (!holdersOwn) {
    const { round } = await roundOf(w.ctx, w.state, w.a);
    holdersOwn = round.named[round.index] === approverId;
  }
  return { approverId, workflowOwnerId: w.ctx.wf.owner_id, holdersOwn };
}

/** Which of these people may take a waiting Approval (spec 0094), in the order given. */
export async function approvalTakersAmong(ws: string, actionId: number, personIds: string[], lockedMetrics?: ReadonlySet<number>): Promise<string[]> {
  const w = await waitingApproval(ws, actionId);
  if (!w || await kitHolds(ws, w.ctx.m.id, lockedMetrics)) return [];
  const { round } = await roundOf(w.ctx, w.state, w.a);
  const may: string[] = [];
  for (const p of personIds) if (p !== w.a.assignee_id && !(await takerRefusal(round, p))) may.push(p);
  return may;
}

/** For a waiting Approval whose Approver is Away on `day` (spec 0094): who takes it, the first of their Stand-in, the
 * Metric's owner and the Workflow's owner who may and is not Away, or nobody. Null when no Approval waits there or its
 * Approver is not Away. Stand-ins never chain: only a task that is the holder's own has one, never a task Ziffr moved. */
export async function awayApproval(ws: string, actionId: number, day: string, lockedMetrics?: ReadonlySet<number>): Promise<{ approverId: string; to: string | null } | null> {
  const w = await waitingApproval(ws, actionId);
  if (!w) return null;
  const approverId = w.a.assignee_id as string;
  if (!(await awayAmong(ws, [approverId], day)).size) return null;
  const { round } = await roundOf(w.ctx, w.state, w.a);
  // Stricter than `approvalHolder`, which asks only whether the holder may hand it on: here a task Ziffr moved (no
  // `moved_by`) gets no Stand-in even when it reached the step's own Approver, or one move would lead to the next.
  const own = !w.a.moved_from || (Boolean(w.a.moved_by) && round.named[round.index] === approverId);
  const order = [own ? round.step?.standIns?.[approverId] : undefined, w.ctx.m.owner_id, w.ctx.wf.owner_id].filter((p): p is string => Boolean(p));
  const may = await approvalTakersAmong(ws, actionId, [...new Set(order)], lockedMetrics);
  const away = may.length ? await awayAmong(ws, may, day) : new Map<string, string>();
  return { approverId, to: may.find((p) => !away.has(p)) ?? null };
}

/** Moves a waiting Approval on from an Away Approver, if somebody may take it. Returns who has it then, else null. It never
 * fails its caller: what did not move stays with the Approver, and the next run tries again. */
async function moveIfAway(ws: string, actionId: number, day: string, lockedMetrics?: ReadonlySet<number>): Promise<string | null> {
  try {
    const found = await awayApproval(ws, actionId, day, lockedMetrics);
    if (!found?.to) return null;
    await moveApproval(ws, actionId, found.to, { kind: "away" });
    return found.to;
  } catch (e) {
    console.error("An Approval of an Away Approver could not be moved:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Asks for a new Approval and has `record` write it on the period. One due to an Away Approver goes at once to who takes
 * it, without a request to them; with nobody to take it they are asked as ever. `holder` is who has it, null when
 * `record` refused. */
async function askApproval(ctx: Ctx, approver: string, ask: (round: TaskRound) => Promise<number | null>, record: (actionId: number | null) => Promise<boolean>): Promise<{ actionId: number | null; holder: string | null }> {
  const day = ctx.asOf ?? (await todayIn(ctx.ws));
  let send = null as (() => Promise<void>) | null;
  const actionId = await ask((await awayAmong(ctx.ws, [approver], day)).size ? { sendLater: (s) => { send = s; } } : {});
  if (!(await record(actionId))) return { actionId, holder: null };
  if (!send || actionId === null) return { actionId, holder: approver };
  const to = await moveIfAway(ctx.ws, actionId, day);
  if (to) return { actionId, holder: to };
  if (await waitingApproval(ctx.ws, actionId)) await send();
  return { actionId, holder: approver };
}

/** The open Approvals of these Metrics whose Approver became Away go on (spec 0094). Running it again moves nothing: a move
 * only goes to someone who is not Away, and one nobody may take stays as it is, without a word to anyone. */
async function moveAwayApprovals(ws: string, day: string, metrics: Metric[], yearStart: YearStart): Promise<string[]> {
  if (!metrics.length) return [];
  const { data: states, error } = await db().from("period_states").select("metric_id, period_start, approval_action_id").eq("workspace_id", ws)
    .in("metric_id", metrics.map((m) => m.id)).eq("state", "approval").not("approval_step", "is", null).not("approval_action_id", "is", null);
  if (error) throw new Error("The waiting Approvals could not be read.", { cause: error });
  if (!states?.length) return [];
  const { data: tasks, error: unread } = await db().from("actions").select("id, assignee_id").eq("workspace_id", ws).eq("status", "open").in("id", states.map((s) => s.approval_action_id as number));
  if (unread) throw new Error("The waiting Approvals could not be read.", { cause: unread });
  const away = await awayAmong(ws, [...new Set((tasks ?? []).map((t) => t.assignee_id as string))], day);
  const log: string[] = [];
  const locked = (await lockedKitThings(ws)).metric;
  for (const task of tasks ?? []) {
    if (!away.has(task.assignee_id as string) || !(await moveIfAway(ws, task.id as number, day, locked))) continue;
    const state = states.find((s) => s.approval_action_id === task.id)!;
    const m = metrics.find((x) => x.id === state.metric_id)!;
    log.push(`${m.name}, ${periodLabel(state.period_start as string, m.period, yearStart)}: approval moved, its Approver is Away`);
  }
  return log;
}

/** Why an Approval moves: its Approver is Away (a Workflow run), or a person handed it over. `holder` is the Approver
 * that person was checked against. */
export type ApprovalMove = { kind: "away" } | { kind: "handed_over"; by: string; holder: string };

const NOT_WAITING = "This approval is not waiting any more.";
const NOT_MOVED = "The approval could not be moved. Try again.";

/** Moves a waiting Approval to another person (spec 0094): the old task closes and can decide nothing, the new Approver
 * gets an ordinary Approval task, the previous one is told, and the Audit Log keeps from whom, to whom and why. It
 * decides nothing about the value and puts it in no record or notice. Who may ask for a move is the caller's check
 * (approval-hand-over.ts); who may take it is checked here. Returns the new task's id. */
export async function moveApproval(ws: string, actionId: number, to: string, why: ApprovalMove, source: ChangeSource = why.kind === "away" ? { type: "workflow" } : FROM_APP): Promise<number> {
  const w = await waitingApproval(ws, actionId);
  if (!w) throw new Error(NOT_WAITING);
  const { a, state, ctx } = w;
  await assertKitOpen(ws, "metric", ctx.m.id);
  const previous = a.assignee_id as string;
  const by = why.kind === "handed_over" ? why.by : null;
  if (why.kind === "handed_over" && why.holder !== previous) throw new Error(NOT_WAITING);
  if (to === by) throw new Error("Nobody hands an Approval to themselves.");
  if (to === previous) throw new Error("This approval is theirs already.");
  const { round, about, value } = await roundOf(ctx, state, a);
  const refusal = await takerRefusal(round, to);
  if (refusal) throw new Error(refusal);
  let made = null as number | null;
  let send: () => Promise<void> = async () => {};
  // The race with a decision: both close the task in one conditional update, so only one of them happens. The new task
  // and the state follow while it is held; if they fail, the old task is open again.
  const { changed } = await changeActionState(ws, actionId, {
    to: "closed", from: ["open"], reason: "closed", guard: { purpose: "approval", assigneeId: previous }, line: by ? { by } : undefined,
    whileHeld: async () => {
      const next = await requestApproval(ctx, to, about, (state.note ?? "").split("; ").filter(Boolean), value, a.asker_id !== about, {
        row: { earlier_approvers: round.earlier, moved_from: previous, moved_by: by, moved_from_action: actionId },
        sendLater: (s) => { send = s; },
      });
      if (next === null) throw new Error(NOT_MOVED);
      // Only while the value still waits at the old task: a newer value or an Undo has its own round.
      const { data, error } = await db().from("period_states").update({ approval_action_id: next, updated_at: new Date().toISOString() })
        .eq("metric_id", ctx.m.id).eq("period_start", ctx.period).eq("state", "approval").eq("approval_action_id", actionId).select("metric_id");
      if (error || !data?.length) await closeActions(ws, { ids: [next] }, { type: "workflow" }, "closed");
      else made = next;
      if (error) throw new Error(NOT_MOVED);
    },
  }, source);
  if (!changed || made === null) throw new Error(NOT_WAITING);
  const names = await namesOf(ws, [previous, to, ...(by ? [by] : [])]);
  await recordAudit(ws, by, { kind: "approval.moved", object: { type: "metric", id: ctx.m.id, name: ctx.m.name }, details: { period: ctx.period, step: round.index + 1, from_id: previous, from_name: names.get(previous) ?? null, to_id: to, to_name: names.get(to) ?? null, reason: why.kind } });
  await send();
  await tellPreviousApprover(ctx, actionId, previous, to, by, names);
  return made;
}

async function namesOf(ws: string, ids: string[]): Promise<Map<string, string>> {
  const { data } = await db().from("profiles").select("id, name").in("id", ids);
  return new Map((await openNames(ws, data)).map((p) => [p.id as string, String(p.name)]));
}

/** Nobody is passed over in secret: the previous Approver learns who has it now and who moved it, never the value. A
 * failure here leaves the move as it is; the record has it. */
async function tellPreviousApprover(ctx: Ctx, oldActionId: number, previous: string, to: string, by: string | null, names: Map<string, string>): Promise<void> {
  try {
    const { data: member } = await db().from("memberships").select("role").eq("workspace_id", ctx.ws).eq("user_id", previous).maybeSingle();
    if (!member) return;
    // A Guest sees nobody else of the Workspace, also not in what is sent to them.
    const name = (id: string) => (member.role === "guest" || !names.has(id) ? null : mailName(names.get(id)!));
    const what = `your approval of ${ctx.m.name} for ${periodLabel(ctx.period, ctx.m.period, ctx.yearStart)}`;
    const now = name(to) ?? "someone else";
    const text = by === null ? `You are Away, so Ziffr gave ${what} to ${now}.` : `${name(by) ?? "Someone"} handed ${what} to ${now}.`;
    await deliverNotice(ctx.ws, { recipientId: previous, senderId: by, subject: `Your approval of ${ctx.m.name} moved`, text: `${text} There is nothing for you to do.`, link: `/actions/${oldActionId}`, quiet: true });
  } catch (e) {
    console.error("The previous Approver could not be told of a moved approval:", e instanceof Error ? e.message : e);
  }
}

/** Approves or rejects a task of the Allowed range: the people it must not be (sender, whoever entered it) come from the period. */
async function decideByRange(ws: string, a: { id: number; metric_id: number; period_start: string; asker_id: string }, by: string, decision: "approve" | "reject", comment: string, source: ChangeSource, batch?: SentBackBatch): Promise<string> {
  // comment: the reason given with the decision (optional on an approval, required on a send-back); kept in the Thread only.
  const [state, value] = await Promise.all([getState(a.metric_id, a.period_start), latestValue(ws, a.metric_id, a.period_start)]);
  const sender = state?.approval_for ?? value?.submitter_id ?? null;
  // With a Workflow behind the Metric, the range approval alone never publishes: the value goes on to the Workflow's own check and Approvers.
  const ctx = decision === "approve" ? await metricCtx(a.metric_id, a.period_start) : null;
  const handBack = Boolean(ctx);
  const words = await decideRangeTask(ws, a, by, decision, comment, { sender, enteredBy: value?.entered_by ?? null }, source, handBack, batch);
  if (ctx) {
    // The Workflow could not take the value on (an error, or it wrote nothing): the range hold and its task come back, so the
    // period never waits with nobody asked.
    let failed: unknown = null;
    try { await workflowStep(a.metric_id, a.period_start, sender ?? by, { rangeApprovedBy: by, withheld: combinesValues(ctx.m) }); } catch (e) { failed = e; }
    if (value) await restoreHold(ws, a.metric_id, a.period_start, sender, value.entered_by, Number(value.value)).catch((e) => console.error("The range hold could not be restored:", e instanceof Error ? e.message : e));
    if (failed) throw new Error("The approval was given, but the value could not be passed on to the Workflow. It waits for approval again.", { cause: failed });
  }
  // A Workflow may have asked its own Approvers next: then it is not approved yet.
  if (decision === "reject") await announceJourney("value.sent_back", a.metric_id, a.period_start, { source, personId: by });
  else if ((await getState(a.metric_id, a.period_start))?.state !== "approval") await announceJourney("value.approved", a.metric_id, a.period_start, { source, personId: by });
  // Approved: a value that waited is now one Alerts may look at, checked as if it had just arrived.
  if (decision === "approve") { await checkAlerts(a.metric_id, { period: a.period_start }); await checkTells(a.metric_id, { period: a.period_start }); }
  return words;
}

/** The approver of an approval task approves; the next approver is asked, or the value is published. */
export async function approve(ws: string, actionId: number, by: string, source: ChangeSource = FROM_APP, reason = "") {
  const { data: a } = await db().from("actions").select("*").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a || a.purpose !== "approval" || a.assignee_id !== by || a.status !== "open") throw new Error("This approval is not yours, or it is done.");
  await assertStillSeesCell(ws, a.metric_id, by);
  // A task of the Allowed range (no Workflow behind it) is decided by range-hold.ts, in one step under the period's lock.
  if (a.held_recording_id != null) return decideByRange(ws, a, by, "approve", String(reason ?? ""), source);
  // A task of a forecast outside the Allowed range is decided by forecast-values.ts: there is no period state behind it.
  const ahead = await forecastOfTask(ws, actionId);
  if (ahead) {
    const said = await decideForecastTask(ws, a, ahead, by, "approve", String(reason ?? ""), source);
    await announceJourney("value.approved", a.metric_id, a.period_start, { source, personId: by });
    return said;
  }
  const state = await getState(a.metric_id, a.period_start);
  const ctx = await metricCtx(a.metric_id, a.period_start);
  if (!ctx || state?.state !== "approval" || state.approval_action_id !== actionId) throw new Error("This value is not waiting for this approval.");
  // Whoever holds the task now (a successor's tasks are handed over when someone leaves) must not be the one the
  // value is from.
  const value = await latestValue(ws, a.metric_id, a.period_start);
  const from = state.approval_for ?? value?.submitter_id ?? a.asker_id;
  if (by === from) throw new Error("Nobody approves their own value. Ask someone else to approve it.");
  // Nor a value one entered for someone else (spec 0046, GLOSSARY: Filled-in Value).
  if (value?.entered_by && by === value.entered_by) throw new Error("Nobody approves a value they entered. Ask someone else to approve it.");
  await mayStillDecide(ctx, state, a, by);
  // The same people, in the same order, as when the round started: skipping the one the round is about (also when
  // it began with an accepted Correction), not whoever submitted the latest value. Read before anything is written.
  const named = await approversFor(ctx, approveStep(ctx.wf), from, value?.entered_by ?? null);
  // Complete only when every named Approver is done, whatever order the list has now: it may have changed mid-round. Whose
  // step a moved task decided is done too, and kept with the round, unless a named Approver decides it: their yes is one
  // Approval, never also that of the one whose task they took.
  const done = [...new Set([...(a.earlier_approvers ?? []), by, ...(named.includes(by) ? [] : [await stepHolder(ws, a)])])];
  const later = named.filter((p) => !done.includes(p));
  const approver = await firstAsked(ctx, later);
  // An Approval by somebody else ends the sender's Undo (GLOSSARY: Undo). Marked first: an Undo that comes before this
  // closes the task, so the claim below fails; one that comes after finds the mark.
  const { error: unmarked } = await db().from("value_recordings").update({ approved_at: new Date().toISOString() })
    .eq("workspace_id", ws).eq("metric_id", a.metric_id).eq("period_start", a.period_start).is("undone_at", null).neq("sender_id", by);
  if (unmarked) {
    console.error("The approval could not be marked on the value:", unmarked);
    throw new Error("The approval could not be saved. Try again.");
  }
  // Closed only while still open, in one statement: two presses at once (a double tap on a button, a reply and a
  // press) approve once, and the second is refused like an approval that is done.
  if (!(await changeActionState(ws, actionId, { to: "closed", from: ["open"], reason: "done", guard: { purpose: "approval", assigneeId: by } }, source)).changed) throw new Error("This approval is not yours, or it is done.");
  await insertSealed("thread_messages", ws, [{ action_id: actionId, author_id: by, body: "Approved." }]);
  // Here, not in the Actor's wrapper: approvals also arrive as replies through a Connector (threads.ts).
  await recordAudit(ws, by, { kind: "approval.given", object: { type: "metric", id: a.metric_id, name: ctx.m.name }, details: { period: a.period_start, step: (state.approval_step ?? 0) + 1, entered_by: value?.entered_by ?? null } });
  if (approver) {
    // A round whose task was not asked by the one it is about withholds the value from them to the end.
    const asked = await askApproval(ctx, approver,
      (round) => requestApproval(ctx, approver, from, (state.note ?? "").split("; ").filter(Boolean), Number(value?.value), a.asker_id !== from, { ...round, row: { earlier_approvers: done } }),
      async (nextAction) => { await setState(a.metric_id, a.period_start, { state: "approval", approval_step: named.indexOf(approver), approval_action_id: nextAction, approval_for: from, note: state.note }); return true; });
    return `Approved; ${asked.holder} approves next.`;
  }
  // Approvers are left and one of them does not see the cell: it waits, rather than counting with fewer Approvals.
  if (later.length) {
    await setState(a.metric_id, a.period_start, heldForSight(from));
    return "Approved; it still waits, because another Approver cannot see this number.";
  }
  const published = await publishDecided(ctx, actionId);
  if (!published) return "Approved; a newer value came in, and it is checked instead.";
  await announceJourney("value.approved", a.metric_id, a.period_start, { source, personId: by });
  // Approved: a value that waited is now one Alerts may look at, checked as if it had just arrived.
  await checkAlerts(a.metric_id, { period: a.period_start });
  await checkTells(a.metric_id, { period: a.period_start });
  return `Approved; ${published}.`;
}

/** Sends the value back to the submitter with what to check; the value stays, marked as not approved and, like one the allowed
 * range rejected, left out of every number (period_states.rejected, set in the same write as the state) until a new value comes. */
export async function sendBack(ws: string, actionId: number, by: string, comment: string, source: ChangeSource = FROM_APP, batch?: SentBackBatch): Promise<string> {
  // The one rule for every route (screen, API, MCP, Thread reply from Slack or email): a note is required, at most 1000 characters.
  comment = String(comment ?? "").trim().slice(0, 1000);
  if (!comment) throw new Error("Say what they should check.");
  const { data: a } = await db().from("actions").select("*").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a || a.purpose !== "approval" || a.assignee_id !== by || a.status !== "open") throw new Error("This approval is not yours, or it is done.");
  await assertStillSeesCell(ws, a.metric_id, by);
  if (a.held_recording_id != null) return decideByRange(ws, a, by, "reject", comment, source, batch);
  const ahead = await forecastOfTask(ws, actionId);
  if (ahead) {
    const said = await decideForecastTask(ws, a, ahead, by, "reject", comment, source, batch);
    await announceJourney("value.sent_back", a.metric_id, a.period_start, { source, personId: by });
    return said;
  }
  const current = await getState(a.metric_id, a.period_start);
  if (current?.state !== "approval" || current.approval_action_id !== actionId) throw new Error("This value is not waiting for this approval.");
  const ctx = await metricCtx(a.metric_id, a.period_start);
  if (ctx) await mayStillDecide(ctx, current, a, by);
  // Decided first, in one conditional update, so two presses at once send it back once.
  if (!(await changeActionState(ws, actionId, { to: "answered", from: ["open"], reason: "done", guard: { purpose: "approval", assigneeId: by } }, source)).changed) throw new Error("This approval is not yours, or it is done.");
  await insertSealed("thread_messages", ws, [{ action_id: actionId, author_id: by, body: `Sent back: ${comment}` }]);
  await setState(a.metric_id, a.period_start, { state: "submitted", approval_step: null, approval_action_id: null, note: sentBackNote(by, comment), rejected: true });
  // The period only: the comment is a message and stays in the Thread.
  const m = await openOne("metrics", ws, (await db().from("metrics").select("id, name").eq("id", a.metric_id).eq("workspace_id", ws).maybeSingle()).data);
  await recordAudit(ws, by, { kind: "approval.sent_back", object: { type: "metric", id: a.metric_id, name: m?.name ?? null }, details: { period: a.period_start } });
  await announceJourney("value.sent_back", a.metric_id, a.period_start, { source, personId: by });
  await deliver({ kind: "reply", actionId, senderId: by, recipientId: a.asker_id, text: `Sent back: ${comment}. Reply with “Correction: <value>” if it needs changing.` });
  return "Sent back.";
}

/** The metric owner locks or unlocks one period by hand; unlocking needs a reason. Only a period of the Metric that has
 * ended in the Workspace's time zone is locked: the day as sent is checked here, whatever a screen offers. */
export async function setLock(ws: string, metricId: number, period: string, lock: boolean, by: string, reason?: string) {
  const { data: m } = await db().from("metrics").select("owner_id, period").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  if (!m || m.owner_id !== by) throw new Error("Only the metric owner locks or unlocks a period.");
  if (!lock && !reason?.trim()) throw new Error("Say why it is unlocked.");
  const span = m.period as Period;
  if (lock && !isPeriodStart(period, span, await yearStartFor(ws, span))) throw new Error("Pick the first day of one of this Metric's periods.");
  // A Lock never stands in for an Approval: a value waiting for one, or sent back, is neither locked nor, by unlocking,
  // published.
  const current = await getState(metricId, period);
  if (lock && current?.state === "submitted" && current.so_far) throw new Error("This total is not final yet: it can be locked after its Due Date, or use Close the period.");
  if (lock && (current?.state === "approval" || current?.state === "submitted")) throw new Error("This value waits for Approval, or was sent back: it can be locked once it is approved.");
  if (!lock && current?.state !== "locked") throw new Error("Only a locked period can be unlocked.");
  if (lock && !hasEnded(period, span, await todayIn(ws))) throw new Error("A period can be locked once it has ended.");
  await setState(metricId, period, { state: lock ? "locked" : "published", note: lock ? null : `Unlocked by ${by} on ${format(new Date(), "d MMM yyyy")}: ${reason}` });
  const { data: flow } = lock ? await db().from("metrics").select("workflow_id").eq("id", metricId).eq("workspace_id", ws).maybeSingle() : { data: null };
  await announceJourney(lock ? "value.locked" : "value.unlocked", metricId, period, { source: FROM_APP, personId: by });
  if (flow?.workflow_id) await afterLock(ws, flow.workflow_id as number, period);
}

/** Closes a period for every metric of a workflow that has a value: they lock, except values still waiting for
 * Approval or sent back. A running total of a period that has ended is finished first, before its Due Date too: it is
 * checked like any value, and one that is unusual or needs Approval waits and is not locked (GLOSSARY: Due Date).
 * Returns how many locked. */
export async function closePeriod(ws: string, workflowId: number, asOf: string, by: string) {
  const { data: wf } = await db().from("workflows").select("owner_id").eq("id", workflowId).eq("workspace_id", ws).maybeSingle();
  if (!wf || wf.owner_id !== by) throw new Error("Only the workflow's owner closes a period.");
  const [{ data: sealedRows }, yearStart] = await Promise.all([db().from("metrics").select("*").eq("workflow_id", workflowId).eq("workspace_id", ws), yearStartOf(ws)]);
  const rows = await openRows("metrics", ws, sealedRows);
  let n = 0;
  const closed = new Set<string>();
  const locked: { metricId: number; period: string }[] = [];
  for (const row of rows ?? []) {
    const m = normalizeMetric(row) as Metric;
    const period = workingPeriod(asOf, m.period as Period, yearStart);
    const value = await latestValue(ws, m.id, period);
    if (!value) continue;
    let st = await getState(m.id, period);
    // A total still running, or one no run has looked at yet, has been checked by nothing.
    const total = st?.state === "submitted" && Boolean(st.so_far);
    if (total || (m.submission_rule === "add" && (!st || st.state === "asked"))) {
      // Only a period that has ended: a running one is never frozen early.
      if (!hasEnded(period, m.period as Period, asOf)) continue;
      // A run may be taking the total onward right now: it is left to that run.
      const release = total ? await claimTotal(ws, m.id, period) : null;
      if (total && !release) continue;
      try {
        await onValue(m.id, period, value.submitter_id ?? by, { asOf, finish: true });
      } finally {
        await release?.();
      }
      st = await getState(m.id, period);
      // A locking Publish step has locked it and followed that up; one that waits for Approval stays open.
      if (st?.state === "locked") n++;
      if (st?.state !== "published") continue;
    }
    // A value still waiting for Approval, or sent back, stays open: closing the period approves nothing.
    if (st?.state === "approval" || st?.state === "submitted") continue;
    await setState(m.id, period, { state: "locked", approval_step: null, note: `Closed with the period by ${by}` });
    n++;
    closed.add(period);
    locked.push({ metricId: m.id, period });
  }
  // One batched call, so a large Workflow closes no slower for its Webhooks.
  await queueWebhookEvents(ws, "value.locked", { type: "app" }, locked);
  for (const p of closed) await afterLock(ws, workflowId, p);
  return n;
}

/** What a program's key that may read is told after a value (GLOSSARY: Unusual Value): why it looks unusual and what was
 * expected, in words. Only a warning the person can overrule (the value is recorded, or waits for Approval, as the
 * Workflow says). It uses the Workflow's check step, or a change of more than 100 % on the period before for a Metric
 * without one; it reads only this Metric's own earlier value, which the key already sees. Null when nothing is unusual. `of` judges a number that is
 * not in, such as a proposed Correction, in the place of the period's value. */
export async function unusualWarning(metricId: number, period: string, of?: number): Promise<{ reasons: string[]; expected: string } | null> {
  const { data: sealedRow } = await db().from("metrics").select("*").eq("id", metricId).single();
  const row = await openOne("metrics", String(sealedRow?.workspace_id), sealedRow);
  if (!row) return null;
  // The Unusual Value check compares figures with their history: a Rating's Steps are never "unusual" (spec 0122).
  if (row.kind === "rating") return null;
  const ws = String(row.workspace_id);
  const m = normalizeMetric(row) as Metric;
  const wf = row.workflow_id ? await openWorkflowRow(ws, (await db().from("workflows").select("*").eq("id", row.workflow_id).single()).data) : null;
  const check = (wf as Workflow | null)?.config.steps.find((s): s is Extract<WorkflowStep, { type: "check" }> => s.type === "check") ?? { type: "check" as const, changePct: 100, outsideTarget: false };
  const value = of === undefined ? await latestValue(ws, metricId, period) : { value: of };
  if (!value) return null;
  const before = shiftPeriod(period, m.period, -1);
  const prev = await latestValue(ws, metricId, before);
  const { data: targetRows } = await db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ws).eq("metric_id", metricId).eq("kind", "target");
  const targets = (await openRows("series_values", ws, targetRows, "display")) as { period_start: string; value: number | null }[];
  const t = targetFor(m, period, targets.filter((x) => typeof x.value === "number").map((x) => ({ period: x.period_start, value: x.value as number })));
  const style = await numberStyleOf(ws);
  const yearStart = await yearStartFor(ws, m.period);
  const reasons = unusualReasons(m, value.value, prev?.value, before, check, yearStart, style, t);
  if (!reasons.length) return null;
  const parts: string[] = [];
  if (prev) parts.push(`${formatValue(m, prev.value, style)} in ${periodLabel(before, m.period, yearStart)}`);
  if (t && t.min !== null && t.max !== null) parts.push(`a target of ${formatValue(m, t.min, style)} to ${formatValue(m, t.max, style)}`);
  else if (t && t.max !== null) parts.push(`a target of at most ${formatValue(m, t.max, style)}`);
  else if (t && t.min !== null) parts.push(`a target of at least ${formatValue(m, t.min, style)}`);
  return { reasons, expected: parts.join(", ") || "no earlier value to compare with" };
}
