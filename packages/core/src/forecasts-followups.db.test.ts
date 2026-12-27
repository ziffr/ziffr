// Six follow-ups on forecasts (ticket #3561; GLOSSARY: Forecast, Metric Record, Retention, Allowed range, Approval).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { currentForecasts, deleteForecast, decideForecastTask, latestForecast, reassignOwnForecastTasks, waitingForecast, withdrawForecasts } from "./forecast-values";
import { buildMetricRecord } from "./metric-record";
import { updateMetricDetails } from "./metrics";
import { recheckWorkspaceHeld } from "./range-hold";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { retentionJob } from "./retention-job";
import { retentionPreview } from "./retention-setting";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
/** The shape of a sealed value, under no key: it does not open. */
const BROKEN = `w1.1.${"A".repeat(16)}.AAAA.${"A".repeat(22)}`;
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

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

describe("Retention and forecasts", () => {
  it("counts them in the preview, and keeps one of a period with open work and no value", async () => {
    const { w, sara, m, rows, insert } = await setUp({ period: "day", aggregation: "sum" });
    await w.value(m.id, inDays(-800), 1, sara);
    await insert(inDays(-700));
    await insert(inDays(-900));
    await db().from("actions").insert({ workspace_id: w.id, metric_id: m.id, period_start: inDays(-900), asker_id: sara, assignee_id: sara, question: "?", kind: "task" }).throwOnError();
    const actor = w.actor(sara, "owner");
    const retention = { keep_months: 13, then: "delete" } as const;
    await db().from("metrics").update({ retention, retention_pending: null }).eq("id", m.id).throwOnError();
    const p = await retentionPreview(actor, m.id, retention);
    expect(p.forecasts).toBe(1);
    const cap = { id: randomUUID(), confirmed_on: inDays(0), periods: p.periods, values: p.values, held_back_periods: p.heldBack, held_back_values: p.heldBackValues };
    await db().from("metrics").update({ retention_cap: cap }).eq("id", m.id).throwOnError();
    await retentionJob(undefined, { workspaceId: w.id });
    expect((await rows()).map((r) => r.period_start)).toEqual([inDays(-900)]);
  });
});

describe("a forecast that stands again after Send back", () => {
  it("is judged against the Allowed range as it is now, held and asked about", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    await insert(next(), { value: 500 });
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    await insert(next(), { value: 999, held: true });
    const task = await w.action({ metric_id: m.id, period_start: next(), asker_id: sara, assignee_id: sara, kind: "task", purpose: "approval" });
    await db().from("forecasts").update({ approval_action_id: task }).eq("metric_id", m.id).eq("held", true).throwOnError();
    const f = (await waitingForecast(w.id, task))!;
    await decideForecastTask(w.id, { id: task, metric_id: m.id, period_start: next() }, f, sara, "reject", "too high");
    const left = await rows();
    expect(left).toMatchObject([{ held: true }]);
    expect(left[0]!.approval_action_id).not.toBeNull();
    expect(await currentForecasts(w.id, [m.id])).toEqual([]);
  });
});

describe("an out-of-range forecast", () => {
  it("is held before the Undo that would let it stand, and by the nightly pass when the range changes", async () => {
    const { w, sara, ann, m, rows, insert } = await setUp();
    await insert(next(), { value: 500 });
    await insert(next(), { value: 50 });
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    await deleteForecast(w.id, (await latestForecast(w.id, m.id, next()))!);
    expect(await rows()).toMatchObject([{ held: true, submitter_id: ann }]);
    const later = shiftPeriod(next(), "month", 1);
    await insert(later, { value: 700 });
    await insert(shiftPeriod(later, "month", 1), { value: 700, approved_by: sara });
    await recheckWorkspaceHeld(w.id);
    expect((await rows()).map((r) => r.held)).toEqual([true, true, false]);
    expect((await rows())[1]!.approval_action_id).not.toBeNull();
  });
});

describe("a withdrawn forecast", () => {
  it("leaves the one before it held when that lies outside the range", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    await insert(next(), { value: 500, submitter_id: sara });
    await insert(next(), { value: 50 });
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    await withdrawForecasts(w.id, m.id, next(), (await rows())[1]!.submitter_id as string);
    expect(await rows()).toMatchObject([{ held: true, submitter_id: sara }]);
    expect(await currentForecasts(w.id, [m.id])).toEqual([]);
  });
});

describe("a Contact merged into the Approver of their own forecast", () => {
  it("loses that task, and somebody else is asked", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    const bo = await w.person("admin");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    const task = await w.action({ metric_id: m.id, period_start: next(), asker_id: bo, assignee_id: sara, kind: "task", purpose: "approval" });
    // As the merge leaves it: the sender is now the person who holds the task.
    await insert(next(), { value: 500, submitter_id: sara, held: true, approval_action_id: task });
    await reassignOwnForecastTasks(w.id, sara);
    const [left] = await rows();
    expect(left!.approval_action_id).not.toBe(task);
    const { data } = await db().from("actions").select("status").eq("id", task).single().throwOnError();
    expect(data!.status).not.toBe("open");
    if (left!.approval_action_id !== null) expect((await db().from("actions").select("assignee_id").eq("id", left!.approval_action_id).single().throwOnError()).data!.assignee_id).not.toBe(sara);
  });
});

describe("the nightly pass", () => {
  it("takes a task from whoever sent or entered its forecast, when the merge could not", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    const bo = await w.person("admin");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    const task = await w.action({ metric_id: m.id, period_start: next(), asker_id: bo, assignee_id: sara, kind: "task", purpose: "approval" });
    await insert(next(), { value: 500, entered_by: sara, held: true, approval_action_id: task });
    await recheckWorkspaceHeld(w.id);
    const [left] = await rows();
    expect(left!.approval_action_id).not.toBe(task);
    expect((await db().from("actions").select("status").eq("id", task).single().throwOnError()).data!.status).not.toBe("open");
    if (left!.approval_action_id !== null) expect((await db().from("actions").select("assignee_id").eq("id", left!.approval_action_id).single().throwOnError()).data!.assignee_id).not.toBe(sara);
  });

  it("holds a forecast outside the Allowed range only while its period has not ended", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    const month = periodStart(new Date(), "month", JANUARY);
    await insert(shiftPeriod(month, "month", -1), { value: 500 });
    await insert(month, { value: 500 });
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    await recheckWorkspaceHeld(w.id);
    expect((await rows()).map((r) => r.held)).toEqual([false, true]);
  });
});
