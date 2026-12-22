// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): a Metric takes a value for a period not yet
// begun only where it is set to, up to 8 periods ahead; the value is marked and is no actual.
import { afterEach, describe, expect, it, vi } from "vitest";
import { forecastsFor } from "./access";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import { addCorrectedValue } from "./replace-value";
import type { SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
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

  it.each(["corrected", "approved"] as const)("no longer replaces a %s figure whatever the rule, once its period runs", async (how) => {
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
    await record("9", 0).then((r) => expect(r).toMatchObject({ ok: false }), () => {});
    expect((await valuesOf(m.id)).length).toBe(1);
    expect((await getLatestObservations(w.id, { metricIds: [m.id], withForecasts: true })).map((o) => o.value)).toEqual([how === "corrected" ? 6 : 5]);
  });

  it("no longer replaces a figure corrected by a value of its own beside the forecast", async () => {
    const { w, sara, ann, m, record } = await setUp();
    await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
    await db().from("metrics").update({ submission_rule: "keep_both" }).eq("id", m.id).throwOnError();
    await record("5", 1);
    await addCorrectedValue({ workspaceId: w.id, metricId: m.id, period: ahead(1) }, 6, ann, false);
    await record("9", 1);
    expect((await valuesOf(m.id)).length).toBe(3);
  });

  it("can only be switched on by someone who may edit the Metric", async () => {
    const { w, ann, m } = await setUp();
    await expect(updateMetricDetails(w.actor(ann, "member"), m.id, { acceptsFuture: true })).rejects.toThrow();
  });
});
