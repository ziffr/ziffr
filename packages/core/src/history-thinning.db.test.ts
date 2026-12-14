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
import { readForReplacing, replaceValue } from "./replace-value";
import { submitValue, submissionEffects } from "./submissions";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup(keep = 3) {
  const w = await workspace("History thinning");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: "overwrite" });
  const code = await w.token(m.id, ann); await w.share(m.id, ann);
  expect((await db().from("metrics").update({ in_period_aggregation: "sum", raw_keep_newest: keep }).eq("id", m.id)).error).toBeNull();
  return { w, m, code, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const submit = (s: Setup, value: number) => submitObservation(s.actor, s.m.slug, { value, period });
async function figure(s: Setup) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", s.m.id).eq("period_start", period);
  return (await opened("observations", s.w.id, data ?? [])).map((r) => Number(r.value));
}
async function history(s: Setup, p = period) {
  const { data } = await db().from("observation_history").select("id, value, value_sealed, readings_folded, change").eq("metric_id", s.m.id).eq("period_start", p).order("id");
  return opened("observation_history", s.w.id, data ?? []);
}
/** The id of the newest history row of the period (the row the write just made). */
async function lastRowId(s: Setup, p = period) {
  const { data } = await db().from("observation_history").select("id").eq("metric_id", s.m.id).eq("period_start", p).order("id", { ascending: false }).limit(1);
  return Number(data![0].id);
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

  it("keeps the history row of a Correction when the roll-up folds its Raw Record (rolling fold and Lock)", async () => {
    const s = await setup(3);
    await submit(s, 1); await submit(s, 2);
    const { data: o } = await db().from("observations").select("id").eq("metric_id", s.m.id).eq("period_start", period).single();
    const place = { workspaceId: s.w.id, metricId: s.m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(o!.id)))!, 50, false);
    const correction = await lastRowId(s);
    for (let i = 3; i <= 10; i++) await submit(s, i);
    await db().from("period_states").insert({ metric_id: s.m.id, period_start: period, state: "locked" });
    await rollUpAtLock(s.m.id, period);
    const rows = await history(s);
    const mine = rows.find((r) => Number(r.id) === correction);
    // The Correction's own change stays as it was, counting for itself alone; the readings after it are folded without it.
    expect(mine).toBeTruthy();
    expect(mine!.readings_folded).toBeNull();
    expect(rows.filter((r) => r.readings_folded !== null).length).toBeLessThanOrEqual(1);
  });

  it("never merges readings across a kept Correction row: before and after it are thinned separately", async () => {
    const s = await setup(2);
    for (let i = 1; i <= 6; i++) await submit(s, i);
    const { data: o } = await db().from("observations").select("id").eq("metric_id", s.m.id).eq("period_start", period).single();
    const place = { workspaceId: s.w.id, metricId: s.m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(o!.id)))!, 100, false);
    const correction = await lastRowId(s);
    for (let i = 7; i <= 14; i++) await submit(s, i);
    const rows = await history(s);
    const at = rows.findIndex((r) => Number(r.id) === correction);
    expect(at).toBeGreaterThan(0);
    const before = rows.slice(0, at); const after = rows.slice(at + 1);
    // The Correction's row stays alone, and both sides were thinned on their own: nothing before it is merged with anything after it.
    expect(rows[at].readings_folded).toBeNull();
    expect(before.some((r) => r.readings_folded !== null)).toBe(true);
    expect(after.some((r) => r.readings_folded !== null)).toBe(true);
    expect(after.filter((r) => r.readings_folded !== null)).toHaveLength(1);
    // The oldest row after the Correction is the survivor of the new run, and it comes after the Correction row (ids ascend).
    expect(Number(after[0].id)).toBeGreaterThan(correction);
    expect(after[0].readings_folded).not.toBeNull();
    // 5 changes before the Correction (readings 2-6), the Correction itself, 8 after: no reading lost its count.
    expect(readingsStood(before)).toBe(5);
    expect(readingsStood(after)).toBe(8);
    expect(rows[at].change).toBe("updated");
  });

  it("keeps the history row of a person's web-form value", async () => {
    const s = await setup(3);
    // The form link takes the running period; the readings go to it too.
    const now = periodStart(new Date(), "month", JANUARY);
    const read = (value: number) => submitObservation(s.actor, s.m.slug, { value, period: now });
    // A Metric that adds, so that the person's value joins the readings as one more entry of the figure.
    expect((await db().from("metrics").update({ submission_rule: "add" }).eq("id", s.m.id)).error).toBeNull();
    await read(1); await read(2);
    expect((await submitValue({ source: "web_form", sender: s.code, text: "100", workspaceId: s.w.id }, submissionEffects)).ok).toBe(true);
    const typed = await lastRowId(s, now);
    for (let i = 3; i <= 10; i++) await read(i);
    const rows = await history(s, now);
    const mine = rows.find((r) => Number(r.id) === typed);
    expect(typed).toBeGreaterThan(Number(rows[0].id));
    expect(mine).toBeTruthy();
    expect(mine!.readings_folded).toBeNull();
  });

  it("keeps the row of a write whose stand-in baseline is folded while the write is still loose", async () => {
    const s = await setup(2);
    // A figure no Raw Record made: the first reading stands the figure in as a baseline, which shares its instant with that reading.
    await s.w.value(s.m.id, period, 10);
    await submit(s, 1);
    const first = await lastRowId(s);
    await submit(s, 2); // folds the oldest live Raw Record (the baseline) while the first reading is still loose
    const mine = (await history(s)).find((r) => Number(r.id) === first);
    expect(mine).toBeTruthy();
    expect(mine!.readings_folded).toBeNull();
  });

  it("Undoes the write that made a stand-in baseline: its row is the one thinning keeps, so Undo does not answer 'changed'", async () => {
    // The baseline is the legacy figure (no Raw Record made it); a stand-in baseline only exists for such a figure, so the normal path cannot build one.
    // A fold that takes the baseline needs a later write, and that write is then the newest one, so the baseline-maker is Undone before it, not after.
    // What can be checked: with the thinning in place the write that made the baseline still Undoes (K = 2: baseline and reading are both loose).
    const s = await setup(2);
    await s.w.value(s.m.id, period, 10);
    await submit(s, 1);
    const rows = await history(s);
    expect(rows.every((r) => r.readings_folded === null)).toBe(true);
    await undoValue(s.actor, { metric: s.m.slug, period });
    expect(await figure(s)).toEqual([10]);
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

  it("keeps a period of 1,100 readings bounded and counts every reading", async () => {
    const s = await setup(100);
    let total = 0;
    for (let i = 1; i <= 1100; i++) { total += i; const r = await submit(s, i); if (!r.ok) throw new Error(`reading ${i} refused`); }
    expect(await figure(s)).toEqual([total]);
    const rows = await history(s);
    expect(readingsStood(rows)).toBe(1099);
    expect(rows.length).toBeLessThanOrEqual(2 * 100 + 2);
  }, 600_000);
});
