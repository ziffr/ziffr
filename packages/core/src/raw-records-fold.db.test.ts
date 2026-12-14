// Folding and rolling up Raw Records (spec 0110, ticket 4; GLOSSARY: Raw Record, Period Figure, In-period Aggregation, Lock, Undo):
// the newest K stay, older ones become one summary in the write that crosses K, a Lock removes the period's Raw Records, and a
// period never locked is folded N days after it ends. The figure is the same as without folding. Against the real database.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { undoValue } from "./undo-value";
import { opened, workspace } from "./test/db-fixtures";
import { figureOf, IN_PERIOD_AGGREGATIONS, type InPeriodAggregation } from "./period-aggregation";
import { rollUpAtLock, rollUpJob } from "./raw-roll-up";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Raw fold");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  return { w, owner, ann, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;
async function metricOf(s: Setup, kind: InPeriodAggregation, over: Record<string, unknown> = {}) {
  const m = await s.w.metric(s.owner, { submission_rule: "overwrite" });
  await s.w.token(m.id, s.ann); await s.w.share(m.id, s.ann);
  expect((await db().from("metrics").update({ in_period_aggregation: kind, raw_keep_newest: 3, ...over }).eq("id", m.id)).error).toBeNull();
  return m;
}
const submit = (s: Setup, slug: string, value: number) => submitObservation(s.actor, slug, { value, period });
async function rawRows(s: Setup, metricId: number) {
  const { data } = await db().from("raw_records").select("id, value, value_sealed, state, summary_part").eq("metric_id", metricId).eq("period_start", period).order("id");
  return opened("raw_records", s.w.id, data ?? []);
}
async function figure(s: Setup, metricId: number) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("id");
  return (await opened("observations", s.w.id, data ?? [])).map((r) => Number(r.value));
}
const VALUES = [0.1, 0.2, 2.5, -7.25, 10, 0.3, 1234567.89, 3.14, 0.001, -1, 100, 0.7];

describe("folding the Raw Records of a period", () => {
  it("keeps the figure of every aggregation as without folding, with the newest K as values and one summary", async () => {
    const s = await setup();
    for (const kind of IN_PERIOD_AGGREGATIONS) {
      const m = await metricOf(s, kind);
      const sent: number[] = [];
      for (const v of VALUES) {
        expect((await submit(s, m.slug, v)).ok, kind).toBe(true);
        sent.push(v);
        expect(await figure(s, m.id), `${kind} after ${sent.length}`).toEqual([figureOf(kind, sent)]);
      }
      const rows = await rawRows(s, m.id);
      expect(rows.filter((r) => r.summary_part === null && r.state === "live").length, kind).toBe(3);
      expect(rows.filter((r) => r.summary_part !== null).length, kind).toBe(8);
      expect(rows.some((r) => r.state === "folded"), kind).toBe(false);
    }
  });

  it("refuses to Undo a write that folded, and still Undoes one that did not", async () => {
    const s = await setup();
    const m = await metricOf(s, "sum", { raw_keep_newest: 3 });
    for (const v of [1, 2, 3]) await submit(s, m.slug, v);
    await submit(s, m.slug, 4); // crosses K = 3: folds
    await expect(undoValue(s.actor, { metric: m.slug, period })).rejects.toThrow(/Correction/);
    expect(await figure(s, m.id)).toEqual([10]);
    const n = await metricOf(s, "sum", { raw_keep_newest: 3 });
    for (const v of [1, 2]) await submit(s, n.slug, v);
    await undoValue(s.actor, { metric: n.slug, period });
    expect(await figure(s, n.id)).toEqual([1]);
  });

  it("loses and double counts nothing when writers race across K", async () => {
    const s = await setup();
    const m = await metricOf(s, "sum", { raw_keep_newest: 4 });
    const sent = Array.from({ length: 20 }, (_, i) => i + 1);
    // Twenty writers read the period at the same moment and one gets in per round, so on a busy machine a writer can spend its
    // dozen reads (record-value.ts) and be told "try again in a moment". That answer is by design, and a real sender tries again:
    // so does each writer here, a few times. What must hold is the final state: no value lost, none counted twice.
    const sendAgain = async (v: number) => {
      for (let tries = 1; ; tries++) {
        try { return await submit(s, m.slug, v); } catch (e) { if (tries >= 3 || !/Try again in a moment/.test(String(e))) throw e; }
      }
    };
    const results = await Promise.all(sent.map(sendAgain));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await figure(s, m.id)).toEqual([210]);
    const rows = await rawRows(s, m.id);
    expect(rows.filter((r) => r.summary_part === null).length).toBe(4);
  });
});

describe("values of very different size", () => {
  it("never leave more than 2K live values, and the other figures stay exact", async () => {
    const s = await setup();
    const wide = [1e15, 1.2345678901234567, 1.2345678901234567e-20, 3, 0.5];
    for (const kind of IN_PERIOD_AGGREGATIONS) {
      const m = await metricOf(s, kind); // K = 3
      const sent: number[] = [];
      for (let i = 0; i < 20; i++) {
        const v = wide[i % wide.length];
        expect((await submit(s, m.slug, v)).ok, kind).toBe(true);
        sent.push(v);
        const live = (await rawRows(s, m.id)).filter((r) => r.state === "live" && r.summary_part === null).length;
        expect(live, `${kind} after ${sent.length}`).toBeLessThanOrEqual(6);
        if (kind !== "average") expect(await figure(s, m.id), `${kind} after ${sent.length}`).toEqual([figureOf(kind, sent)]);
      }
    }
  });
});

describe("the keep-newest cap", () => {
  it("refuses a setting above 5000 on a Metric and on a Workspace, and takes 5000", async () => {
    const s = await setup();
    const m = await metricOf(s, "sum");
    expect((await db().from("metrics").update({ raw_keep_newest: 5001 }).eq("id", m.id)).error).not.toBeNull();
    expect((await db().from("metrics").update({ raw_keep_newest: 5000 }).eq("id", m.id)).error).toBeNull();
    expect((await db().from("workspaces").update({ raw_keep_newest: 5001 }).eq("id", s.w.id)).error).not.toBeNull();
    expect((await db().from("workspaces").update({ raw_keep_newest: 5000 }).eq("id", s.w.id)).error).toBeNull();
  });
});

describe("rolling up", () => {
  it("removes every Raw Record of a locked period and keeps the figure", async () => {
    const s = await setup();
    const m = await metricOf(s, "average");
    for (const v of [4, 8, 9, 1, 2]) await submit(s, m.slug, v);
    const before = await figure(s, m.id);
    expect(await rollUpAtLock(m.id, period)).toBe(0); // not locked: nothing happens
    expect((await rawRows(s, m.id)).length).toBeGreaterThan(0);
    await db().from("period_states").insert({ metric_id: m.id, period_start: period, state: "locked" });
    expect(await rollUpAtLock(m.id, period)).toBeGreaterThan(0);
    // One summary stays (the count and the exact total), no value and nothing that is not live.
    const rows = await rawRows(s, m.id);
    expect(rows.filter((r) => r.summary_part === null).length).toBe(0);
    expect(rows.filter((r) => r.summary_part !== null).length).toBe(8);
    expect(rows.every((r) => r.state === "live")).toBe(true);
    expect(await figure(s, m.id)).toEqual(before);
    // Rolling up again changes nothing.
    await rollUpAtLock(m.id, period);
    expect((await rawRows(s, m.id)).length).toBe(8);
  });

  it("gives the exact Average for a value that comes after a Lock and an unlock", async () => {
    const s = await setup();
    const m = await metricOf(s, "average", { raw_keep_newest: 100 });
    const sent = Array.from({ length: 30 }, (_, i) => (i % 2 ? 80 : 80 + i / 3));
    for (const v of sent) await submit(s, m.slug, v);
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" });
    expect(await rollUpAtLock(m.id, period)).toBeGreaterThan(0);
    expect(await figure(s, m.id)).toEqual([figureOf("average", sent)]);
    await db().from("period_states").delete().eq("metric_id", m.id).eq("period_start", period);
    expect((await submit(s, m.slug, 90)).ok).toBe(true);
    expect(await figure(s, m.id)).toEqual([figureOf("average", [...sent, 90])]);
  });

  it("folds a period that was never locked N days after it ended, by the job, and keeps the figure", async () => {
    const s = await setup();
    const m = await metricOf(s, "average", { raw_keep_newest: 100, raw_roll_up_days: 1 });
    const sent = [3, 5, 8];
    for (const v of sent) await submit(s, m.slug, v);
    const result = await rollUpJob(new Date());
    expect(result.failed).toBe(0);
    const rows = await rawRows(s, m.id);
    expect(rows.filter((r) => r.summary_part === null).length).toBe(0);
    expect(rows.filter((r) => r.summary_part !== null).length).toBe(8);
    expect(await figure(s, m.id)).toEqual([figureOf("average", sent)]);
    // A late value after the roll-up still gives the exact average.
    expect((await submit(s, m.slug, 10)).ok).toBe(true);
    expect(await figure(s, m.id)).toEqual([figureOf("average", [...sent, 10])]);
  });

  it("leaves a period alone before its N days are over", async () => {
    const s = await setup();
    const m = await metricOf(s, "sum", { raw_keep_newest: 100, raw_roll_up_days: 3650 });
    await submit(s, m.slug, 1); await submit(s, m.slug, 2);
    await rollUpJob(new Date());
    expect((await rawRows(s, m.id)).filter((r) => r.summary_part === null).length).toBe(2);
  });
});
