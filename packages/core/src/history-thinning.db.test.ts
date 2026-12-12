// History thinning (spec 0110, ticket 6; GLOSSARY: Raw Record, Period Figure, Lock, Undo): when readings are folded the history rows they made
// are folded too, into the oldest one, which says how many readings it stands for. The figure and what a person changed stay. Against the real database.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { undoValue } from "./undo-value";
import { opened, workspace } from "./test/db-fixtures";
import { figureOf } from "./period-aggregation";
import { rollUpAtLock } from "./raw-roll-up";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup(keep = 3) {
  const w = await workspace("History thinning");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: "overwrite" });
  await w.token(m.id, ann); await w.share(m.id, ann);
  expect((await db().from("metrics").update({ in_period_aggregation: "sum", raw_keep_newest: keep }).eq("id", m.id)).error).toBeNull();
  return { w, m, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const submit = (s: Setup, value: number) => submitObservation(s.actor, s.m.slug, { value, period });
async function figure(s: Setup) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", s.m.id).eq("period_start", period);
  return (await opened("observations", s.w.id, data ?? [])).map((r) => Number(r.value));
}
async function history(s: Setup) {
  const { data } = await db().from("observation_history").select("id, value, value_sealed, readings_folded, change").eq("metric_id", s.m.id).eq("period_start", period).order("id");
  return opened("observation_history", s.w.id, data ?? []);
}
const readingsStood = (rows: { readings_folded: unknown }[]) => rows.reduce((n, r) => n + (r.readings_folded === null ? 1 : Number(r.readings_folded)), 0);

describe("thinning the history of folded readings", () => {
  it("merges the rows of folded readings into the oldest, keeps the figure, and loses no count", async () => {
    const s = await setup(3);
    const sent: number[] = [];
    for (let i = 1; i <= 12; i++) { expect((await submit(s, i)).ok).toBe(true); sent.push(i); }
    expect(await figure(s)).toEqual([figureOf("sum", sent)]);
    const rows = await history(s);
    // 12 readings: the first made the figure, the other 11 each changed it. The loose ones keep their row; the folded ones are one row.
    expect(readingsStood(rows)).toBe(11);
    expect(rows.length).toBeLessThan(11);
    expect(rows.filter((r) => r.readings_folded !== null)).toHaveLength(1);
    expect(rows.every((r) => r.change === "updated")).toBe(true);
    // The oldest row survives and says how many it stands for.
    expect(Number(rows[0].readings_folded)).toBeGreaterThanOrEqual(2);
    expect(rows.slice(1).every((r) => r.readings_folded === null)).toBe(true);
  });

  it("leaves a history row that no reading made", async () => {
    const s = await setup(3);
    for (let i = 1; i <= 2; i++) await submit(s, i);
    const { data: o } = await db().from("observations").select("id").eq("metric_id", s.m.id).eq("period_start", period).single();
    // A change by something else than a reading: its own instant, so it matches no Raw Record.
    const own = await db().from("observation_history").insert({ workspace_id: s.w.id, observation_id: o!.id, metric_id: s.m.id, period_start: period, value: 999, recorded_at: new Date().toISOString(), superseded_at: "2020-01-01T00:00:00Z", change: "updated" }).select("id").single();
    expect(own.error).toBeNull();
    for (let i = 3; i <= 14; i++) await submit(s, i);
    const rows = await history(s);
    expect(rows.some((r) => r.id === own.data!.id && r.readings_folded === null)).toBe(true);
  });

  it("changes nothing when it runs again (roll-up twice, a Lock)", async () => {
    const s = await setup(100);
    for (let i = 1; i <= 10; i++) await submit(s, i);
    expect((await history(s)).length).toBe(9); // nothing folded yet: one row per change
    await db().from("period_states").insert({ metric_id: s.m.id, period_start: period, state: "locked" });
    expect(await rollUpAtLock(s.m.id, period)).toBeGreaterThan(0);
    const once = await history(s);
    expect(once).toHaveLength(1);
    expect(Number(once[0].readings_folded)).toBe(9);
    expect(await figure(s)).toEqual([55]);
    await rollUpAtLock(s.m.id, period);
    expect(await history(s)).toEqual(once);
  });

  it("cuts nothing loose that Undo still needs: a reading below K still Undoes, a folded one says Correction", async () => {
    const s = await setup(5);
    for (let i = 1; i <= 5; i++) await submit(s, i);
    await undoValue(s.actor, { metric: s.m.slug, period });
    expect(await figure(s)).toEqual([10]);
    for (let i = 5; i <= 12; i++) await submit(s, i);
    await expect(undoValue(s.actor, { metric: s.m.slug, period })).rejects.toThrow(/Correction/);
    expect(await figure(s)).toEqual([10 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12]);
  });

  it("keeps a period of 1,200 readings bounded and counts every reading", async () => {
    const s = await setup(100);
    let total = 0;
    for (let i = 1; i <= 1200; i++) { total += i; const r = await submit(s, i); if (!r.ok) throw new Error(`reading ${i} refused`); }
    expect(await figure(s)).toEqual([total]);
    const rows = await history(s);
    expect(readingsStood(rows)).toBe(1199);
    expect(rows.length).toBeLessThanOrEqual(2 * 100 + 2);
  }, 600_000);
});
