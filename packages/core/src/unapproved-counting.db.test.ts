// A value that needs Approval never counts until approved (GLOSSARY: Approval, #3043): held in the write that stores it,
// also when the Workflow run fails or never comes, and never held for good.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { share } from "./sharing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { readForReplacing, replaceValue } from "./replace-value";
import { approve, judgeUnapproved, onValue, sendBack } from "./workflow-engine";
import { deleteWorkflow, saveWorkflow, setMetricWorkflow } from "./workflows";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

/** A submission whose Workflow run never happens. */
const noRun = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function held() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const ada = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  await share(w.actor(sara), "metric", m.id, ada, "viewer");
  const approval = { type: "approve" as const, approvers: [ada], values: "every" as const };
  const wf = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [approval, { type: "publish", lock: false }] });
  await setMetricWorkflow(w.actor(sara), m.id, wf);
  const code = await w.token(m.id, ed);
  const period = new Date().toISOString().slice(0, 7) + "-01";
  const send = (text: string) => submitValue({ source: "web_form", sender: code, text }, noRun());
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).eq("period_start", period).single()).data!;
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  const open = async () => (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
  const retry = () => judgeUnapproved(w.id, [{ ...m, name: "Satisfaction", period: "month", submission_rule: "overwrite" }], sara, undefined, 1, 0);
  return { w, sara, ed, ada, m, wf, period, send, state, counted, open, retry };
}

describe("a value on a Metric whose Workflow has an Approval", () => {
  it("is held by the write itself, asked about by a later run, and counts once approved", async () => {
    const s = await held();
    await s.send("7");
    expect(await s.state()).toMatchObject({ state: "submitted", rejected: true, unapproved: true });
    expect(await s.counted()).toBe(0);
    // A request that may still be running is left alone.
    await judgeUnapproved(s.w.id, [{ ...s.m, name: "Satisfaction", period: "month", submission_rule: "overwrite" }], s.sara, undefined, 1);
    expect(await s.open()).toHaveLength(0);
    await s.retry();
    expect(await s.state()).toMatchObject({ state: "approval" });
    const [t] = await s.open();
    await approve(s.w.id, t.id, s.ada);
    expect(await s.state()).toMatchObject({ state: "published", rejected: false, unapproved: false });
    expect(await s.counted()).toBe(1);
    // A new value for the published period is held again.
    await s.send("8");
    expect(await s.state()).toMatchObject({ state: "submitted", rejected: true, unapproved: true });
    expect(await s.counted()).toBe(0);
  });

  it("is held again by a Correction", async () => {
    const s = await held();
    await s.send("7");
    await onValue(s.m.id, s.period, s.ed);
    const [t] = await s.open();
    await approve(s.w.id, t.id, s.ada);
    const { data } = await db().from("observations").select("id").eq("metric_id", s.m.id).eq("period_start", s.period).single();
    const place = { workspaceId: s.w.id, metricId: s.m.id, period: s.period };
    await replaceValue(place, (await readForReplacing(place, Number(data!.id)))!, 9, false);
    expect(await s.state()).toMatchObject({ state: "submitted", rejected: true, unapproved: true });
    expect(await s.counted()).toBe(0);
  });

  it("stays left out once sent back, and no run asks again", async () => {
    const s = await held();
    await s.send("7");
    await onValue(s.m.id, s.period, s.ed);
    const [t] = await s.open();
    await sendBack(s.w.id, t.id, s.ada, "a typo?");
    expect(await s.state()).toMatchObject({ state: "submitted", rejected: true, unapproved: false });
    await s.retry();
    expect(await s.open()).toHaveLength(0);
    expect(await s.counted()).toBe(0);
  });

  it.each(["taken off", "deleted", "edited without the step"])("counts when the Workflow is %s", async (how) => {
    const s = await held();
    await s.send("7");
    if (how === "taken off") await setMetricWorkflow(s.w.actor(s.sara), s.m.id, null);
    else if (how === "deleted") await deleteWorkflow(s.w.actor(s.sara), s.wf);
    else await saveWorkflow(s.w.actor(s.sara), s.wf, "Close", { dueWorkingDays: 2, steps: [{ type: "publish", lock: false }] });
    expect(await s.state()).toMatchObject({ rejected: false, unapproved: false });
    expect(await s.counted()).toBe(1);
  });
});
