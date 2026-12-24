// How a period's value is made (GLOSSARY: In-period Aggregation): choosing Average, Min and Max, the older rules as
// before, and figures that stay when the choice changes.
import { afterAll, describe, expect, it } from "vitest";
import { judgeUnapproved } from "./workflow-engine";
import { share } from "./sharing";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { fillInVerdict } from "./fill-in-check";
import { decideCorrection, submitValue } from "./submissions";
import { getMetrics } from "./workspace-data";
import { createMetric, metricDraftFrom, updateMetricDetails } from "./metrics";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { opened, workspace } from "./test/db-fixtures";
import { listVersions, restoreVersion } from "./version-history";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Period choices");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { w, owner, actor: w.actor(owner, "owner") };
}
const stored = async (id: number) => (await db().from("metrics").select("submission_rule, in_period_aggregation").eq("id", id).single()).data;
async function figure(w: { id: string }, metricId: number) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("id");
  return (await opened("observations", w.id, data ?? [])).map((r) => Number(r.value));
}

describe("how a period's value is made", () => {
  it("is chosen when a Metric is made, the older four rules as before", async () => {
    const s = await setup();
    for (const [choice, rule, how] of [["average", "overwrite", "average"], ["min", "overwrite", "min"], ["max", "overwrite", "max"], ["add", "add", "sum"], ["reject", "reject", "first"], ["keep_both", "keep_both", "last"], ["overwrite", "overwrite", "last"]]) {
      const made = await createMetric(s.actor, { name: `Choice ${choice}`, period: "month", submissionRule: choice });
      expect(await stored(made.id), choice).toEqual({ submission_rule: rule, in_period_aggregation: how });
      expect((await metricDraftFrom(s.actor, made.id)).submission_rule).toBe(choice);
    }
  });

  it("keeps the recorded figure when changed, and a Version brings the choice back", async () => {
    const s = await setup();
    const made = await createMetric(s.actor, { name: "Visitors", period: "month", submissionRule: "add" });
    await s.w.token(made.id, s.owner);
    const send = (value: number) => submitObservation(s.actor, made.slug, { value, period });
    for (const v of [6, 4]) expect((await send(v)).ok).toBe(true);
    await updateMetricDetails(s.actor, made.id, { submissionRule: "max" });
    expect(await stored(made.id)).toEqual({ submission_rule: "overwrite", in_period_aggregation: "max" });
    expect(await figure(s.w, made.id)).toEqual([10]);
    const answer = await send(3);
    expect(answer.ok).toBe(true);
    expect(await figure(s.w, made.id)).toEqual([10]);
    await updateMetricDetails(s.actor, made.id, { submissionRule: "average" });
    const { versions } = await listVersions(s.actor, "metric", made.id);
    // The Versions say the choice, and tell Average from Max though both are stored as `overwrite`.
    expect(versions[0].changes.join(" ")).toMatch(/rule/i);
    await restoreVersion(s.actor, versions.at(-1)!.id);
    expect(await stored(made.id)).toEqual({ submission_rule: "add", in_period_aggregation: "sum" });
    expect(await figure(s.w, made.id)).toEqual([10]);
  });

  it("refuses Average for a Rating", async () => {
    const s = await setup();
    const made = await createMetric(s.actor, { name: "Mood", period: "month", kind: "rating", scalePreset: "1-5" } as never);
    await expect(updateMetricDetails(s.actor, made.id, { submissionRule: "average" })).rejects.toThrow(/one check-in per period/);
  });

  it("cannot be filled in for someone else, by the core or by the database", async () => {
    const s = await setup();
    const sara = await s.w.person("member");
    const made = await createMetric(s.actor, { name: "Lowest", period: "month", submissionRule: "min" });
    const metric = (await getMetrics(s.w.id)).find((m) => m.id === made.id)!;
    expect(await fillInVerdict(s.w.id, metric, period, { id: s.owner, viaKey: false }, sara)).toMatchObject({ ok: false, refusal: expect.stringContaining("several people") });
    const { error } = await db().rpc("record_value", { p_metric: made.id, p_period: period, p_op: "insert", p_new_id: 1, p_value: 1, p_value_sealed: null, p_submitter: sara, p_source: "web_form", p_access_key: null, p_imported: false, p_expect_id: null, p_expect_count: 0, p_expect_value: null, p_expect_rows: null, p_rows: [], p_entered_by: s.owner });
    expect(error?.code).toBe("ZF452");
  });

  it("never asks the sender to check a figure made from others' values", async () => {
    const s = await setup();
    const ed = await s.w.person("member");
    const made = await createMetric(s.actor, { name: "Highest", period: "month", submissionRule: "max" });
    await share(s.actor, "metric", made.id, ed, "editor");
    const wf = await saveWorkflow(s.actor, null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ed], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(s.actor, made.id, wf);
    const code = await s.w.token(made.id, ed);
    const now = periodStart(new Date(), "month", JANUARY);
    await submitValue({ source: "web_form", sender: code, text: "7" }, { notifyCorrection: async () => {}, afterValue: async () => [] });
    await judgeUnapproved(s.w.id, [{ id: made.id, name: "Highest", period: "month", submission_rule: "overwrite", in_period_aggregation: "max" }], s.owner, undefined, 1, 0);
    expect((await db().from("period_states").select("state").eq("metric_id", made.id).eq("period_start", now).single()).data!.state).toBe("approval");
    expect((await db().from("actions").select("id").eq("metric_id", made.id).eq("assignee_id", ed).eq("status", "open")).data).toEqual([]);
  });

  it("counts a late value as one more value, never as the figure", async () => {
    const s = await setup();
    const made = await createMetric(s.actor, { name: "Response time", period: "month", submissionRule: "average" });
    await s.w.token(made.id, s.owner);
    const send = (value: number) => submitObservation(s.actor, made.slug, { value, period });
    for (const v of [2, 4]) await send(v);
    const lock = await db().from("period_states").upsert({ workspace_id: s.w.id, metric_id: made.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    expect(lock.error).toBeNull();
    await send(9);
    expect(await figure(s.w, made.id)).toEqual([3]);
    const { data: proposal } = await db().from("thread_messages").select("id, correction_apply").eq("workspace_id", s.w.id).single();
    expect(proposal!.correction_apply).toBe("one_more");
    await decideCorrection(s.actor, proposal!.id, true);
    expect(await figure(s.w, made.id)).toEqual([5]);
  });
});

