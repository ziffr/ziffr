// Taking a value back or correcting it works on the Raw Records (spec 0110, ticket 3; GLOSSARY: Raw Record, Period Figure,
// In-period Aggregation, Undo, Correction): the live Raw Records keep making the figure, so the figure always equals the model
// (aggregate of the live values), no figure stands in for them, and the writers that race on one period never deadlock.
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { addCorrectedValue, readForReplacing, replaceValue, VALUE_CHANGED } from "./replace-value";
import { undoOffers } from "./undo-offer";
import { undoValue } from "./undo-value";
import { opened, workspace } from "./test/db-fixtures";
import { figureOf, type InPeriodAggregation } from "./period-aggregation";
import type { SubmissionRule } from "./types";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Raw take back");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  return { w, owner, ann, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function metricOf(s: Setup, rule: SubmissionRule, aggregation: InPeriodAggregation) {
  const m = await s.w.metric(s.owner, { submission_rule: rule });
  await s.w.token(m.id, s.ann); await s.w.share(m.id, s.ann);
  expect((await db().from("metrics").update({ in_period_aggregation: aggregation }).eq("id", m.id)).error).toBeNull();
  return m;
}
const submit = async (s: Setup, slug: string, value: number) => expect(await submitObservation(s.actor, slug, { value, period })).toMatchObject({ ok: true });
async function raws(s: Setup, metricId: number, state = "live") {
  const { data } = await db().from("raw_records").select("id, value, value_sealed, state").eq("metric_id", metricId).eq("period_start", period).eq("state", state).order("id");
  return (await opened("raw_records", s.w.id, data ?? [])).map((r) => Number(r.value));
}
async function figure(s: Setup, metricId: number) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("created_at").order("id");
  const rows = await opened("observations", s.w.id, data ?? []);
  return { id: rows.length ? Number(data![rows.length - 1].id) : null, value: rows.length ? Number(rows[rows.length - 1].value) : null };
}
/** The figure equals what the aggregation makes of the live Raw Records: the model, with no stand-in value. */
async function expectModel(s: Setup, metricId: number, kind: InPeriodAggregation) {
  expect((await figure(s, metricId)).value).toBe(figureOf(kind, await raws(s, metricId)));
}
const place = (s: Setup, metricId: number) => ({ workspaceId: s.w.id, metricId, period });
async function correct(s: Setup, metricId: number, value: number) {
  const { id } = await figure(s, metricId);
  const was = await readForReplacing(place(s, metricId), id!);
  await replaceValue(place(s, metricId), was!, value, false);
}

describe("Undo voids the Raw Records the value made", () => {
  // The value taken back must have changed the figure: a value that changes nothing cannot be undone (#2787), so under min the
  // first value is the larger one and the second (taken back) lowers the figure.
  for (const [rule, kind, first, second] of [["add", "sum", 10, 20], ["add", "average", 10, 20], ["add", "min", 20, 10], ["add", "max", 10, 20], ["overwrite", "last", 10, 20]] as const) {
    it(`under ${kind} (rule ${rule}): the figure equals the model after Undo and after the next value`, async () => {
      const s = await setup();
      const m = await metricOf(s, rule, kind);
      await submit(s, m.slug, first); await submit(s, m.slug, second);
      await undoValue(s.actor, { metric: m.slug, period });
      await expectModel(s, m.id, kind);
      expect(await raws(s, m.id, "voided")).toContain(second);
      await submit(s, m.slug, 30);
      await expectModel(s, m.id, kind);
      // No stand-in: the live Raw Records are the values that count, nothing else.
      if (rule === "add") expect(await raws(s, m.id)).toEqual([first, 30]);
    });
  }
});

describe("a Correction is a live Raw Record of the corrected figure", () => {
  it("Average after a Correction is the average of what counts (10, 20, corrected to 18, then 30 gives 24)", async () => {
    const s = await setup();
    const m = await metricOf(s, "add", "average");
    await submit(s, m.slug, 10); await submit(s, m.slug, 20);
    await correct(s, m.id, 18);
    expect((await figure(s, m.id)).value).toBe(18);
    expect(await raws(s, m.id)).toEqual([18]);
    expect((await raws(s, m.id, "voided")).sort()).toEqual([10, 20].sort());
    await submit(s, m.slug, 30);
    expect((await figure(s, m.id)).value).toBe(24);
    expect(await raws(s, m.id)).toEqual([18, 30]);
  });

  it("a Correction of an empty period and one kept beside others write the one live Raw Record", async () => {
    const s = await setup();
    const none = await metricOf(s, "overwrite", "last");
    await addCorrectedValue(place(s, none.id), 7, s.ann, true);
    expect(await raws(s, none.id)).toEqual([7]);
    const beside = await metricOf(s, "keep_both", "last");
    await submit(s, beside.slug, 3); await submit(s, beside.slug, 4);
    await addCorrectedValue(place(s, beside.id), 9, s.ann, false);
    expect(await raws(s, beside.id)).toEqual([9]);
    expect((await figure(s, beside.id)).value).toBe(9);
  });

  it("of an earlier value, where every value is kept, leaves the latest value as the figure and its Raw Record (#2790)", async () => {
    const s = await setup();
    const m = await metricOf(s, "keep_both", "last");
    await submit(s, m.slug, 5); const first = (await figure(s, m.id)).id!;
    await submit(s, m.slug, 7);
    const was = await readForReplacing(place(s, m.id), first);
    await replaceValue(place(s, m.id), was!, 6, false);
    expect((await figure(s, m.id)).value).toBe(7);
    expect(await raws(s, m.id)).toEqual([7]);
  });

  it("refuses a value that changed meanwhile, with nothing written", async () => {
    const s = await setup();
    const m = await metricOf(s, "add", "sum");
    await submit(s, m.slug, 10);
    const was = await readForReplacing(place(s, m.id), (await figure(s, m.id)).id!);
    await submit(s, m.slug, 5);
    await expect(replaceValue(place(s, m.id), was!, 1, false)).rejects.toThrow(VALUE_CHANGED);
    expect(await raws(s, m.id)).toEqual([10, 5]);
    expect((await raws(s, m.id, "voided")).length).toBe(0);
  });
});

describe("writers racing on one period", () => {
  it("never deadlock and leave the figure equal to the model", async () => {
    const s = await setup();
    const m = await metricOf(s, "add", "sum");
    await submit(s, m.slug, 1);
    const runs = await Promise.allSettled([
      ...[2, 3, 4, 5].map((v) => submitObservation(s.actor, m.slug, { value: v, period })),
      correct(s, m.id, 100), correct(s, m.id, 200),
      undoValue(s.actor, { metric: m.slug, period }),
    ]);
    // A lost race is answered in words (changed meanwhile, or refused); a deadlock would show as the generic failure.
    for (const r of runs) if (r.status === "rejected") expect(String(r.reason?.message ?? r.reason)).not.toMatch(/could not be saved|could not be undone|deadlock/i);
    await expectModel(s, m.id, "sum");
  });
});

describe("Undo after a Lock that condensed the period (#2815)", () => {
  /** Two values (10 then 20, a Sum); the second one's write took the first out of the figure (as a skipped, inexact Average fold leaves it),
   * then the period is locked, its non-live Raw Records are rolled up (no fold), and it is unlocked. */
  async function lockedAndUnlocked(replaced: boolean) {
    const s = await setup();
    const m = await metricOf(s, "add", "sum");
    await submit(s, m.slug, 10); await submit(s, m.slug, 20);
    if (replaced) {
      const { data: rec } = await db().from("value_recordings").select("raw_write_id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
      const { data: first } = await db().from("raw_records").select("id").eq("metric_id", m.id).eq("period_start", period).order("id").limit(1);
      expect((await db().from("raw_records").update({ state: "superseded", left_at_write: rec![0].raw_write_id }).eq("id", first![0].id)).error).toBeNull();
    }
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" });
    expect((await db().rpc("roll_up_locked_period", { p_metric: m.id, p_period: period })).error).toBeNull();
    await db().from("period_states").delete().eq("metric_id", m.id).eq("period_start", period);
    return { s, m };
  }
  const everything = async (s: Setup, metricId: number) => ({
    figure: await figure(s, metricId),
    raws: (await db().from("raw_records").select("id, state, left_at_write, write_id").eq("metric_id", metricId).eq("period_start", period).order("id")).data,
  });

  it("refuses when the Raw Records it replaced are gone, and changes nothing", async () => {
    const { s, m } = await lockedAndUnlocked(true);
    const before = await everything(s, m.id);
    await expect(undoValue(s.actor, { metric: m.slug, period })).rejects.toThrow("That value can no longer be taken back: the older values it replaced were already condensed.");
    expect(await everything(s, m.id)).toEqual(before);
    expect((await db().from("value_recordings").select("undone_at").eq("metric_id", m.id).eq("period_start", period)).data!.every((r) => r.undone_at === null)).toBe(true);
  });

  it("offers no Undo for a value whose replaced Raw Records were condensed, and still offers one where nothing was replaced (#2849)", async () => {
    const condensed = await lockedAndUnlocked(true);
    expect(await undoOffers(condensed.s.actor, condensed.m.id, period)).toEqual([]);
    const plain = await lockedAndUnlocked(false);
    expect(await undoOffers(plain.s.actor, plain.m.id, period)).toHaveLength(1);
  });

  it("still takes back a value that replaced nothing, after a Lock and an unlock", async () => {
    const { s, m } = await lockedAndUnlocked(false);
    await undoValue(s.actor, { metric: m.slug, period });
    expect((await figure(s, m.id)).value).toBe(10);
    expect(await raws(s, m.id)).toEqual([10]);
  });
});

describe("the lock order", () => {
  it("takes the period's lock before reading which recordings exist (#2790)", () => {
    const later = readFileSync(new URL("../../../supabase/migrations/20270729500000_period_lock_before_recordings.sql", import.meta.url), "utf8");
    for (const name of ["public.record_value_checked", "public.record_feed_set"]) {
      const from = later.indexOf(`function ${name}(`);
      const text = later.slice(from, later.indexOf("end $$;", from));
      expect(text.indexOf("pg_advisory_xact_lock"), name).toBeGreaterThan(-1);
      expect(text.indexOf("pg_advisory_xact_lock"), name).toBeLessThan(text.indexOf("from value_recordings"));
    }
  });

  const sql = readFileSync(new URL("../../../supabase/migrations/20270717000000_raw_records_take_back.sql", import.meta.url), "utf8");
  const body = (name: string) => { const from = sql.indexOf(`function ${name}(`); return sql.slice(from, sql.indexOf("$$;", sql.indexOf("$$", from) + 2)); };
  it("takes the period's lock first and the Raw Records last, in every writer of this ticket", () => {
    for (const name of ["public.correct_value_checked", "undo_value"]) {
      const text = body(name);
      const lock = text.indexOf("pg_advisory_xact_lock");
      const observation = Math.max(text.indexOf("from observations"), text.indexOf("update observations"));
      const raw = text.indexOf("raw_records");
      expect(lock, name).toBeGreaterThan(-1);
      expect(observation, name).toBeGreaterThan(lock);
      expect(raw, name).toBeGreaterThan(observation);
    }
    // record_value_checked asks record_value first (the same lock, then the observation's row), and reads Raw Records after.
    const rvc = body("public.record_value_checked");
    expect(rvc.indexOf("public.record_value(")).toBeLessThan(rvc.indexOf("from raw_records"));
  });
});
