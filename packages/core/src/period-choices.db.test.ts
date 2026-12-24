// How a period's value is made (GLOSSARY: In-period Aggregation): choosing Average, Min and Max, the older rules as
// before, and figures that stay when the choice changes.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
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
});
