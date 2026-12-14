// A value an Approver sent back is left out of every number, like one the allowed range rejected (GLOSSARY: Approval;
// spec 0107, issue #2699), until a new value arrives and is approved.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { share } from "./sharing";
import { decideCorrection, submitValue, type SubmissionEffects } from "./submissions";
import { postReply } from "./threads";
import { approve, onValue, sendBack } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations, getRecentObservations } from "./workspace-data";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("a value sent back by an Approver", () => {
  it("counts nowhere until it is replaced and approved; History keeps it", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ed = await w.person("member"); const ada = await w.person("member");
    const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
    await share(w.actor(sara), "metric", m.id, ed, "editor");
    await share(w.actor(sara), "metric", m.id, ada, "viewer");
    const wf = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wf);
    const code = await w.token(m.id, ed);
    const period = new Date().toISOString().slice(0, 7) + "-01";
    const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).maybeSingle()).data;
    const open = async () => (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
    const latest = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
    const recent = async () => (await getRecentObservations(w.id, 12, [m.id])).length;

    await submitValue({ source: "web_form", sender: code, text: "3" }, effects());
    await onValue(m.id, period, ed);
    const [t] = await open();
    // Waiting for approval: in no number.
    expect([await latest(), await recent()]).toEqual([0, 0]);
    await sendBack(w.id, t.id, ada, "a typo?");
    expect(await state()).toMatchObject({ state: "submitted", rejected: true });
    expect([await latest(), await recent()]).toEqual([0, 0]);
    // The record keeps it, and a caller that asks for held values sees it.
    expect((await getLatestObservations(w.id, { metricIds: [m.id], withHeld: true })).length).toBe(1);
    // A new value clears the mark; once approved it counts.
    await submitValue({ source: "web_form", sender: code, text: "4" }, effects());
    await onValue(m.id, period, ed);
    expect((await state())?.rejected).toBe(false);
    const [t2] = await open();
    await approve(w.id, t2.id, ada);
    expect([await latest(), await recent()]).toEqual([1, 1]);
  });
});

/** A Metric with an Approval, its value 7 sent back by the Approver. */
async function sentBack() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const ada = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  await share(w.actor(sara), "metric", m.id, ada, "viewer");
  const wf = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
  await setMetricWorkflow(w.actor(sara), m.id, wf);
  const code = await w.token(m.id, ed);
  const period = new Date().toISOString().slice(0, 7) + "-01";
  await submitValue({ source: "web_form", sender: code, text: "7" }, effects());
  await onValue(m.id, period, ed);
  const t = (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open").single()).data!;
  await sendBack(w.id, t.id, ada, "a typo?");
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).single()).data!;
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  return { w, sara, ed, m, code, period, actionId: t.id as number, state, counted };
}

describe("a sent-back value that is corrected", () => {
  it("counts only once the Workflow has passed it, also when its run does not happen", async () => {
    const s = await sentBack();
    await postReply(s.w.id, s.actionId, s.ed, "Correction: 4", 4);
    const msg = (await db().from("thread_messages").select("id").eq("action_id", s.actionId).eq("correction_status", "proposed").single()).data!;
    await decideCorrection(s.w.actor(s.sara), msg.id, true, { notifyDecision: async () => {}, afterValue: async () => [] });
    expect(await s.state()).toMatchObject({ state: "submitted", rejected: true });
    expect(await s.counted()).toBe(0);
    await onValue(s.m.id, s.period, s.ed);
    expect(await s.state()).toMatchObject({ state: "approval", rejected: false });
    expect(await s.counted()).toBe(0);
  });
});
