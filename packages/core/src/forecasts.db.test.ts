// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): a Metric takes a value for a period not yet
// begun only where it is set to, up to 8 periods ahead; the value is marked and is no actual.
import { afterEach, describe, expect, it, vi } from "vitest";
import { forecastsFor } from "./access";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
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

  it("can only be switched on by someone who may edit the Metric", async () => {
    const { w, ann, m } = await setUp();
    await expect(updateMetricDetails(w.actor(ann, "member"), m.id, { acceptsFuture: true })).rejects.toThrow();
  });
});
