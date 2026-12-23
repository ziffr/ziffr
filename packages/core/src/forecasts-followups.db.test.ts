// Six follow-ups on forecasts (ticket #3561; GLOSSARY: Forecast, Metric Record, Retention, Allowed range, Approval).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { currentForecasts } from "./forecast-values";
import { buildMetricRecord } from "./metric-record";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
/** The shape of a sealed value, under no key: it does not open. */
const BROKEN = `w1.1.${"A".repeat(16)}.AAAA.${"A".repeat(22)}`;
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);

async function setUp(metric: Record<string, unknown> = {}) {
  const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(sara, { name: "Pipeline", ...metric });
  await w.token(m.id, ann); await w.share(m.id, ann);
  await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
  const rows = async () => (await db().from("forecasts").select("*").eq("metric_id", m.id).order("seq").throwOnError()).data ?? [];
  const insert = (period: string, more: Record<string, unknown> = {}) => db().from("forecasts").insert({ id: randomUUID(), workspace_id: w.id, metric_id: m.id, period_start: period, value: 2, source: "api", submitter_id: ann, ...more }).throwOnError();
  return { w, sara, ann, m, rows, insert };
}

describe("an unreadable forecast", () => {
  it("is written as 'could not be read' in the Metric Record, never as 0, and is no number anywhere else", async () => {
    const { w, sara, m, insert } = await setUp();
    await insert(next(), { value: null, value_sealed: BROKEN, breakdown: BROKEN, note: BROKEN });
    const record = await buildMetricRecord(w.actor(sara, "owner"), [m.id]);
    const lines = record.metrics[0]!.files.find((f) => f.name === "forecasts.csv")!.text.trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    expect(lines[1]!.match(/could not be read/g)).toHaveLength(2);
    expect(lines[2]!.match(/could not be read/g)).toHaveLength(2);
    expect(await currentForecasts(w.id, [m.id], {}, { held: true })).toEqual([]);
  });
});
