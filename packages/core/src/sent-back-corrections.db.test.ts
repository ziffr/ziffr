// A sent-back value that is corrected or undone (GLOSSARY: Approval, Self-check, Correction, Undo; spec 0107, issues
// #2699 and #2785): while it waits again it is in no figure, and it counts only once approved. Follow-up tests to
// sent-back-counting.db.test.ts; no product code is changed here.
import { afterEach, describe, expect, it, vi } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { share } from "./sharing";
import { correctionEffects, decideCorrection, submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { undoValue } from "./undo-value";
import { approve, correctSelfCheck, getState, onValue, sendBack } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import type { WorkflowStep } from "./types";
import { getLatestObservations, getRecentObservations } from "./workspace-data";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

type Row = { period_start: string; value: number };
/** What every figure of the Metric shows for one period: the latest and the recent readers both. */
async function counted(ws: string, metricId: number, period: string) {
  const pick = (rows: unknown[]) => (rows as Row[]).filter((r) => r.period_start === period).map((r) => Number(r.value));
  return { latest: pick(await getLatestObservations(ws, { metricIds: [metricId] })), recent: pick(await getRecentObservations(ws, 12, [metricId])) };
}
const NOTHING = { latest: [], recent: [] };
const stateOf = async (metricId: number, period: string) => (await db().from("period_states").select("*").eq("metric_id", metricId).eq("period_start", period).maybeSingle()).data;
const openTasks = async (metricId: number, purpose: string) => (await db().from("actions").select("id").eq("metric_id", metricId).eq("purpose", purpose).eq("status", "open").order("id")).data ?? [];

describe("a sent-back 7 corrected to 4", () => {
  const thisMonth = () => periodStart(new Date(), "month", JANUARY);

  /** Sara owns the Metric and submits, Ada approves every value; Sara's 7 is sent back. */
  async function sentBack() {
    const w = await workspace(); cleanups.push(w.cleanup);
    // Sara owns the Metric and submits herself, so that nobody but Ada can approve; Ed stays out of the first test.
    const sara = await w.person("owner"); const ada = await w.person("member"); const ed = sara;
    const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
    await share(w.actor(sara), "metric", m.id, ada, "viewer");
    const wf = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wf);
    const code = await w.token(m.id, ed);
    const period = thisMonth();
    await submitValue({ source: "web_form", sender: code, text: "7" }, effects());
    await onValue(m.id, period, ed);
    await sendBack(w.id, (await openTasks(m.id, "approval"))[0].id as number, ada, "a typo?");
    expect(await stateOf(m.id, period)).toMatchObject({ state: "submitted", rejected: true });
    expect(await counted(w.id, m.id, period)).toEqual(NOTHING);
    return { w, sara, ed, ada, m, period, wf };
  }

  it("in a Self-check: waits in the check, counts nowhere meanwhile, then counts the 4", async () => {
    const { w, sara, ed, m, period } = await sentBack();
    // Ada can no longer approve: nobody but Sara could, so her period waits for her own check instead.
    await setMetricWorkflow(w.actor(sara), m.id, await saveWorkflow(w.actor(sara), null, "Alone", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [sara], values: "every" }, { type: "publish", lock: false }] }));
    await onValue(m.id, period, ed, { finish: true });
    const [check] = await openTasks(m.id, "self_check");
    expect(check).toBeDefined();
    expect(await stateOf(m.id, period)).toMatchObject({ state: "approval", approval_action_id: check.id });
    expect(await counted(w.id, m.id, period)).toEqual(NOTHING);
    await correctSelfCheck(w.id, check.id as number, ed, 4);
    // The correction clears the mark; the submitter's own correction counts as confirmed by them.
    expect((await stateOf(m.id, period))?.rejected).toBe(false);
    expect(await counted(w.id, m.id, period)).toEqual({ latest: [4], recent: [4] });
  });

  it("by an accepted Correction: back in Approval, counted nowhere, then published once approved", async () => {
    const { w, sara, ed, ada, m, period } = await sentBack();
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1).single();
    const actionId = await w.action({ metric_id: m.id, period_start: period, asker_id: sara, assignee_id: ed, observation_id: obs!.id });
    const { data: msg, error } = await db().from("thread_messages").insert({ workspace_id: w.id, action_id: actionId, author_id: ed, body: "It was 4.", correction_value: 4, correction_status: "proposed" }).select("id").single();
    expect(error).toBeNull();
    await decideCorrection(w.actor(sara), msg!.id as number, true, { ...correctionEffects, notifyDecision: vi.fn(async () => {}) });
    const state = await stateOf(m.id, period);
    expect(state).toMatchObject({ state: "approval", rejected: false });
    expect(await counted(w.id, m.id, period)).toEqual(NOTHING);
    const [task] = await openTasks(m.id, "approval");
    expect(state?.approval_action_id).toBe(task.id);
    await approve(w.id, task.id as number, ada);
    expect(await stateOf(m.id, period)).toMatchObject({ state: "published", rejected: false });
    expect(await counted(w.id, m.id, period)).toEqual({ latest: [4], recent: [4] });
  });
});

describe("Undo of a sent-back value, then the Workflow looks again (rejudgeRestored)", () => {
  const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);

  /** Ann sends `first` for last month, an Approver sends it back, Ann replaces it by `second`, which is then undone. The
   * Workflow checks changes of more than 50 % against the month before (100) and approves only what is unusual. */
  async function undone(first: number, second: number) {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const ann = await w.person("member"); const ada = await w.person("admin");
    const m = await w.metric(owner, { submission_rule: "overwrite" });
    await w.token(m.id, ann); await w.share(m.id, ann);
    await w.value(m.id, shiftPeriod(period, "month", -1), 100, ann);
    const steps = (values: "every" | "unusual"): WorkflowStep[] => [{ type: "check", changePct: 50, outsideTarget: false }, { type: "approve", approvers: [ada], values }, { type: "publish", lock: false }];
    // First round: every value is approved, so the first value waits and is sent back.
    await setMetricWorkflow(w.actor(owner), m.id, await saveWorkflow(w.actor(owner), null, "Close", { dueWorkingDays: 2, steps: steps("every") }));
    const actor = w.actor(ann, "member");
    // The real afterValue, so that the Workflow runs on each value.
    const live: SubmissionEffects = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };
    const send = async (value: number) => expect(await submitObservation(actor, m.slug, { value, period }, live)).toMatchObject({ ok: true });
    await send(first);
    await sendBack(w.id, (await openTasks(m.id, "approval"))[0].id as number, ada, "a typo?");
    expect(await stateOf(m.id, period)).toMatchObject({ state: "submitted", rejected: true });
    return { w, owner, ann, m, send, actor, steps, undo: () => undoValue(actor, { metric: m.slug, period }) };
  }

  it("a restored value that is still unusual stays out of every figure", async () => {
    const t = await undone(7, 90);
    // Only unusual values are approved now; 90 is not unusual and is published, which clears the mark.
    await setMetricWorkflow(t.w.actor(t.owner), t.m.id, await saveWorkflow(t.w.actor(t.owner), null, "Unusual", { dueWorkingDays: 2, steps: t.steps("unusual") }));
    await t.send(90);
    expect(await stateOf(t.m.id, period)).toMatchObject({ state: "published", rejected: false });
    await t.undo();
    // 7 is back, and it is unusual: it waits for Approval again, in no figure.
    const state = await stateOf(t.m.id, period);
    expect(state?.state).not.toBe("published");
    expect(await counted(t.w.id, t.m.id, period)).toEqual(NOTHING);
  });

  it("a restored value that is not unusual stays out too: the Workflow does not move a sent-back period on", async () => {
    const t = await undone(90, 95);
    await setMetricWorkflow(t.w.actor(t.owner), t.m.id, await saveWorkflow(t.w.actor(t.owner), null, "Unusual", { dueWorkingDays: 2, steps: t.steps("unusual") }));
    await t.send(95);
    await t.undo();
    // The review of #2783 feared that rejudgeRestored would publish it (the Workflow approves only unusual values and 90
    // is not): it does not, the period keeps the sent-back mark until a new value arrives.
    expect(await stateOf(t.m.id, period)).toMatchObject({ state: "submitted", rejected: true });
    expect(await counted(t.w.id, t.m.id, period)).toEqual(NOTHING);
  });

  it("a restored value stays out while every value is approved", async () => {
    const t = await undone(90, 95);
    await t.send(95);
    // 95 waits for Approval under "every"; undoing it restores the sent-back 90.
    await t.undo();
    expect(await counted(t.w.id, t.m.id, period)).toEqual(NOTHING);
    expect(await stateOf(t.m.id, period)).not.toMatchObject({ state: "published" });
  });
});
