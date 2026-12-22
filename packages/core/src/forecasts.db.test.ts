// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): a Metric takes a value for a period not yet
// begun only where it is set to, up to 8 periods ahead; the value is marked and is no actual.
import { afterEach, describe, expect, it, vi } from "vitest";
import { forecastsFor } from "./access";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
import { exportMetricValues } from "./metric-values-export";
import { previewValues } from "./paste-values";
import { assertPeriodTaken } from "./period-taken";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import { addCorrectedValue } from "./replace-value";
import { decideCorrection, type SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { approve, judgeUnapproved, onValue, runWorkflows } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { getLatestObservations } from "./workspace-data";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const after = vi.fn(async () => null);
const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: after as never });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const ahead = (n: number) => shiftPeriod(thisMonth(), "month", n);

async function setUp() {
  const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member"); const bo = await w.person("member");
  const m = await w.metric(sara, { name: "Pipeline" }); await w.token(m.id, ann); await w.share(m.id, ann);
  const record = (value: string, n: number) => recordOwnValue(w.actor(ann, "member"), m.id, { value, period: ahead(n) }, effects());
  return { w, sara, ann, bo, m, record };
}

describe("forecasts", () => {
  it("are refused while the Metric does not accept future periods", async () => {
    const { m, record } = await setUp();
    await record("5", 1).then((r) => expect(r).toMatchObject({ ok: false }), () => {});
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("are taken up to 8 periods ahead, can be replaced, and are no actual", async () => {
    const { w, sara, ann, bo, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    after.mockClear();
    await record("5", 1);
    await record("7", 1);
    await record("9", 8);
    await record("11", 9).then((r) => expect(r).toMatchObject({ ok: false }), () => {});
    expect(await valuesOf(m.id)).toHaveLength(2);
    // No Workflow, check or Alert runs for a forecast.
    expect(after).not.toHaveBeenCalled();
    expect(await getLatestObservations(w.id, { metricIds: [m.id] })).toEqual([]);
    const given = await getLatestObservations(w.id, { metricIds: [m.id], withForecasts: true });
    expect(given.map((o) => o.forecast)).toEqual([true, true]);
    const points = await forecastsFor(w.actor(ann, "member"), m.slug);
    expect(points.map((p) => [p.period, p.value, p.forecast])).toEqual([[ahead(1), 7, true], [ahead(8), 9, true]]);
    expect(await forecastsFor(w.actor(bo, "member"), m.slug)).toEqual([]);
  });

  it.each(["reject", "add", "keep_both", "overwrite"] as const)("replaces a forecast under the Submission Rule %s, and then by the actual", async (rule) => {
    const { w, sara, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    await db().from("metrics").update({ submission_rule: rule }).eq("id", m.id).throwOnError();
    after.mockResolvedValue([] as never);
    await record("5", 1);
    expect(await record("7", 1)).toMatchObject({ ok: true });
    expect((await valuesOf(m.id)).map((o) => Number(o.value))).toEqual([7]);
    // Its period has begun since: the figure given ahead makes way for what really happened.
    await db().from("observations").update({ period_start: thisMonth() }).eq("metric_id", m.id).throwOnError();
    expect(await record("9", 0)).toMatchObject({ ok: true });
    expect((await valuesOf(m.id)).map((o) => Number(o.value))).toEqual([9]);
  });

  it.each(["corrected", "approved"] as const)("holds a %s figure to the rule only if it is an actual, once its period runs", async (how) => {
    const { w, sara, ann, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    await db().from("metrics").update({ submission_rule: "reject" }).eq("id", m.id).throwOnError();
    // A forecast whose period has begun since: given last month for this one.
    const past = new Date(Date.parse(thisMonth()) - 86_400_000 * 10).toISOString();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: thisMonth(), value: 5, submitter_id: ann, source: "web_form", created_at: past }).throwOnError();
    const flag = async () => ((await db().from("observations").select("given_ahead").eq("metric_id", m.id).single().throwOnError()).data as { given_ahead: boolean }).given_ahead;
    expect(await flag()).toBe(true);
    if (how === "corrected") {
      await db().from("observations").update({ value: 6, original_value: 5 }).eq("metric_id", m.id).throwOnError();
      expect(await flag()).toBe(false);
    } else {
      await db().from("actions").insert({ workspace_id: w.id, metric_id: m.id, period_start: thisMonth(), kind: "task", purpose: "approval", status: "closed", question: "Approve?", asker_id: ann, assignee_id: sara }).throwOnError();
    }
    // An Approval task is no value: the figure stays a forecast, and the actual replaces it.
    if (how === "approved") expect(await flag()).toBe(true);
    await record("9", 0).then((r) => expect(r).toMatchObject({ ok: how === "approved" }), () => {});
    expect((await valuesOf(m.id)).length).toBe(1);
    expect((await getLatestObservations(w.id, { metricIds: [m.id], withForecasts: true })).map((o) => o.value)).toEqual([how === "corrected" ? 6 : 9]);
  });

  // A Metric that would refuse or keep a later value by its rule, never replace with it.
  async function ruled(rule: "reject" | "keep_both") {
    const s = await setUp();
    await updateMetricDetails(s.w.actor(s.sara, "owner"), s.m.id, { acceptsFuture: true });
    await db().from("metrics").update({ submission_rule: rule }).eq("id", s.m.id).throwOnError();
    const place = { workspaceId: s.w.id, metricId: s.m.id, period: ahead(1) };
    const figures = async () => (await getLatestObservations(s.w.id, { metricIds: [s.m.id], withForecasts: true })).map((o) => o.value);
    const task = async (purpose: "approval" | null) => ((await db().from("actions").insert({ workspace_id: s.w.id, metric_id: s.m.id, period_start: ahead(1), kind: purpose ? "task" : "question", purpose, status: "closed", question: "?", asker_id: s.ann, assignee_id: s.sara }).select("id").single().throwOnError()).data as { id: number }).id;
    return { ...s, place, figures, task };
  }
  // What accepting a Correction does first, whichever way the number is then written.
  const accepted = (w: { id: string }, actionId: number, by: string) => db().from("thread_messages").insert({ workspace_id: w.id, action_id: actionId, author_id: by, body: "Accepted.", correction_status: "accepted" }).throwOnError();

  it("keeps the rule after a Correction into an empty period still to come", async () => {
    const s = await ruled("reject");
    await accepted(s.w, await s.task(null), s.ann);
    await addCorrectedValue(s.place, 6, s.ann, true);
    await s.record("9", 1);
    expect(await s.figures()).toEqual([6]);
  });

  it("keeps the rule after an accepted late value, also once its Raw Records are folded", async () => {
    const s = await ruled("keep_both");
    await db().from("metrics").update({ raw_keep_newest: 2 }).eq("id", s.m.id).throwOnError();
    await s.record("5", 1);
    await accepted(s.w, await s.task(null), s.ann);
    await s.record("7", 1);
    await s.record("8", 1);
    await s.record("9", 1);
    expect(await valuesOf(s.m.id)).toHaveLength(4);
  });

  it("keeps the rule after a Correction kept beside the forecast", async () => {
    const s = await ruled("keep_both");
    await s.record("5", 1);
    await addCorrectedValue(s.place, 6, s.ann, false);
    await s.record("9", 1);
    expect(await valuesOf(s.m.id)).toHaveLength(3);
  });

  it("keeps the rule for a value that arrives already corrected, as an import does", async () => {
    const s = await ruled("reject");
    await db().from("observations").insert({ workspace_id: s.w.id, metric_id: s.m.id, period_start: ahead(1), value: 6, original_value: 5, submitter_id: s.ann, source: "web_form" }).throwOnError();
    await s.record("9", 1);
    expect(await s.figures()).toEqual([6]);
  });

  it("stays a forecast while its Correction is only proposed or refused", async () => {
    const s = await ruled("reject");
    await s.record("5", 1);
    await db().from("observations").update({ period_start: thisMonth() }).eq("metric_id", s.m.id).throwOnError();
    const marks = async () => (await db().from("observations").select("given_ahead").eq("metric_id", s.m.id).throwOnError()).data;
    // A Correction is claimed as accepted before it is written, and released again where the write is refused.
    const { data } = await db().from("actions").insert({ workspace_id: s.w.id, metric_id: s.m.id, period_start: thisMonth(), kind: "question", status: "closed", question: "?", asker_id: s.ann, assignee_id: s.sara }).select("id").single().throwOnError();
    await accepted(s.w, (data as { id: number }).id, s.ann);
    expect(await marks()).toEqual([{ given_ahead: true }]);
  });

  it("has its Correction decided by someone other than whoever entered it", async () => {
    const s = await ruled("reject");
    await s.record("5", 1);
    await db().from("observations").update({ entered_by: s.sara }).eq("metric_id", s.m.id).throwOnError();
    const { data: task } = await db().from("actions").insert({ workspace_id: s.w.id, metric_id: s.m.id, period_start: ahead(1), kind: "question", status: "open", question: "?", asker_id: s.ann, assignee_id: s.sara }).select("id").single().throwOnError();
    const { data: msg } = await db().from("thread_messages").insert({ workspace_id: s.w.id, action_id: (task as { id: number }).id, author_id: s.ann, body: "Late.", correction_value: 6, correction_status: "proposed" }).select("id").single().throwOnError();
    await expect(decideCorrection(s.w.actor(s.sara, "owner"), (msg as { id: number }).id, false, { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) })).rejects.toThrow("You entered this value");
  });

  it("keeps the rule after an Approval", async () => {
    const s = await ruled("reject");
    await s.record("5", 1);
    await s.task("approval");
    await s.record("9", 1);
    expect(await s.figures()).toEqual([5]);
  });

  it("makes a corrected forecast an actual once its period has begun", async () => {
    const s = await ruled("reject");
    await db().from("observations").insert({ workspace_id: s.w.id, metric_id: s.m.id, period_start: thisMonth(), value: 5, submitter_id: s.ann, source: "web_form", created_at: new Date(Date.parse(thisMonth()) - 86_400_000 * 10).toISOString() }).throwOnError();
    const flag = async () => ((await db().from("observations").select("given_ahead").eq("metric_id", s.m.id).single().throwOnError()).data as { given_ahead: boolean }).given_ahead;
    expect(await flag()).toBe(true);
    await db().from("observations").update({ value: 6, original_value: 5 }).eq("metric_id", s.m.id).throwOnError();
    expect(await flag()).toBe(false);
    await s.record("9", 0).then((r) => expect(r).toMatchObject({ ok: false }), () => {});
    expect(await valuesOf(s.m.id)).toHaveLength(1);
  });

  it("are refused through the API and a paste unless the Metric accepts them, and marked in a download", async () => {
    const { w, sara, ann, m } = await setUp();
    const actor = w.actor(ann, "member");
    const send = () => submitObservation(actor, m.slug, { value: 5, period: ahead(1) }, effects());
    const paste = async () => {
      const r = await previewValues(actor, { text: `Pipeline\t${ahead(1)}\t5`, metricId: m.id });
      return JSON.stringify(r);
    };
    expect(await send()).toMatchObject({ ok: false });
    expect(await paste()).toContain("has not begun yet");
    expect(await valuesOf(m.id)).toEqual([]);
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    expect(await paste()).not.toContain("has not begun yet");
    expect(await send()).toMatchObject({ ok: true, detail: expect.stringContaining("(a forecast)") });
    const { csv } = await exportMetricValues(actor, [m.slug]);
    expect(csv.trim().split("\r\n")[1]).toContain('"Forecast"');
  });

  it("can only be switched on by someone who may edit the Metric", async () => {
    const { w, ann, m } = await setUp();
    await expect(updateMetricDetails(w.actor(ann, "member"), m.id, { acceptsFuture: true })).rejects.toThrow();
  });
});

describe("a forecast is no actual", () => {
  it.each(["reject", "add", "keep_both", "overwrite"] as const)("makes way for the actual after its period ended, under the Submission Rule %s", async (rule) => {
    const { w, sara, ann, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    await db().from("metrics").update({ submission_rule: rule }).eq("id", m.id).throwOnError();
    after.mockResolvedValue([] as never);
    // Given two months ago for last month.
    const before = new Date(Date.parse(ahead(-1)) - 86_400_000 * 10).toISOString();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: ahead(-1), value: 100, submitter_id: ann, source: "web_form", created_at: before }).throwOnError();
    expect(await record("95", -1)).toMatchObject({ ok: true });
    expect((await valuesOf(m.id)).map((o) => Number(o.value))).toEqual([95]);
    expect((await getLatestObservations(w.id, { metricIds: [m.id] })).map((o) => o.value)).toEqual([95]);
  });

  it("reaches no Approval, lock, publish or Workflow run, running or ended", async () => {
    const { w, sara, ann, bo, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    const wf = await saveWorkflow(w.actor(sara, "owner"), null, "Close", { dueWorkingDays: 1, steps: [{ type: "approve", approvers: [bo], values: "every" }, { type: "publish", lock: true }] });
    await setMetricWorkflow(w.actor(sara, "owner"), m.id, wf);
    await record("5", 1);
    const before = new Date(Date.parse(ahead(-1)) - 86_400_000 * 10).toISOString();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: ahead(-1), value: 100, submitter_id: ann, source: "web_form", created_at: before }).throwOnError();
    const full = [{ ...m, name: "Pipeline", period: "month" as const, submission_rule: "overwrite" as const }];
    for (const period of [ahead(1), ahead(-1)]) {
      await onValue(m.id, period, ann);
      await judgeUnapproved(w.id, full, sara, undefined, JANUARY, 0);
    }
    await runWorkflows(w.id, ahead(0), sara);
    const { data: tasks } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval");
    expect(tasks).toEqual([]);
    const { data: states } = await db().from("period_states").select("period_start, state, unapproved").eq("metric_id", m.id);
    expect((states ?? []).filter((s) => s.unapproved || s.state === "published" || s.state === "locked")).toEqual([]);
    // The actual goes the ordinary way: it waits for its Approval.
    await record("95", -1);
    const { data: state } = await db().from("period_states").select("unapproved").eq("metric_id", m.id).eq("period_start", ahead(-1)).single();
    expect(state).toEqual({ unapproved: true });
  });

  it("counts nowhere once its period ended unapproved, where an Approval is needed", async () => {
    const { w, sara, ann, bo, m } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    const wf = await saveWorkflow(w.actor(sara, "owner"), null, "Close", { dueWorkingDays: 1, steps: [{ type: "approve", approvers: [bo], values: "every" }] });
    await setMetricWorkflow(w.actor(sara, "owner"), m.id, wf);
    const before = new Date(Date.parse(ahead(-1)) - 86_400_000 * 10).toISOString();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: ahead(-1), value: 100, submitter_id: ann, source: "web_form", created_at: before }).throwOnError();
    expect(await getLatestObservations(w.id, { metricIds: [m.id] })).toEqual([]);
    expect((await getLatestObservations(w.id, { metricIds: [m.id], withForecasts: true })).map((o) => o.forecast)).toEqual([true]);
  });

  it("counts nowhere once its period ended, without an Approval step", async () => {
    const { w, ann, m } = await setUp();
    const before = new Date(Date.parse(ahead(-1)) - 86_400_000 * 10).toISOString();
    await db().from("metrics").update({ accepts_future: true }).eq("id", m.id).throwOnError();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: ahead(-1), value: 100, submitter_id: ann, source: "web_form", created_at: before }).throwOnError();
    expect(await getLatestObservations(w.id, { metricIds: [m.id] })).toEqual([]);
  });

  it("is approved outside the Allowed range without reaching the Workflow, never by its own sender", async () => {
    const { w, sara, ann, bo, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    const wf = await saveWorkflow(w.actor(sara, "owner"), null, "Close", { dueWorkingDays: 1, steps: [{ type: "approve", approvers: [bo], values: "every" }] });
    await setMetricWorkflow(w.actor(sara, "owner"), m.id, wf);
    await db().from("metrics").update({ allowed_max: 10 }).eq("id", m.id).throwOnError();
    await record("50", 1);
    const { data: task } = await db().from("actions").select("id, assignee_id").eq("metric_id", m.id).eq("purpose", "approval").single().throwOnError();
    expect(task!.assignee_id).not.toBe(ann);
    await expect(approve(w.id, task!.id, ann)).rejects.toThrow();
    // Nor by whoever entered it for its sender.
    await db().from("observations").update({ entered_by: sara }).eq("metric_id", m.id).throwOnError();
    if (task!.assignee_id === sara) await expect(approve(w.id, task!.id, sara)).rejects.toThrow();
    else await db().from("observations").update({ entered_by: bo }).eq("metric_id", m.id).throwOnError().then(async () => expect(approve(w.id, task!.id, bo)).rejects.toThrow());
    await db().from("observations").update({ entered_by: null }).eq("metric_id", m.id).throwOnError();
    await approve(w.id, task!.id, task!.assignee_id);
    const { data: tasks } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open");
    expect(tasks).toEqual([]);
    const { data: state } = await db().from("period_states").select("state").eq("metric_id", m.id).eq("period_start", ahead(1)).single();
    expect(state).toEqual({ state: "submitted" });
    expect(await getLatestObservations(w.id, { metricIds: [m.id] })).toEqual([]);
  });

  it("cannot be added further ahead by a Correction", async () => {
    const { w, sara, m } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    await expect(assertPeriodTaken(w.id, m.id, ahead(9))).rejects.toThrow("at most 8");
    await assertPeriodTaken(w.id, m.id, ahead(8));
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: false });
    await expect(assertPeriodTaken(w.id, m.id, ahead(1))).rejects.toThrow("has not begun");
  });
});
