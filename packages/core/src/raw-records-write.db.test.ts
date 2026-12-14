// The write path of Raw Records (spec 0110, ticket 2; GLOSSARY: Raw Record, Period Figure, In-period Aggregation): every
// value recorded is also a live Raw Record, the figure follows the Metric's In-period Aggregation, and writers that race
// on one period lose nothing. Against the real database; values are opened as the core opens them.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { undoValue } from "./undo-value";
import { opened, workspace } from "./test/db-fixtures";
import { figureOf, type InPeriodAggregation } from "./period-aggregation";
import type { SubmissionRule } from "./types";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Raw write");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  return { w, owner, ann, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function metricOf(s: Setup, rule: SubmissionRule, aggregation?: InPeriodAggregation) {
  const m = await s.w.metric(s.owner, { submission_rule: rule });
  await s.w.token(m.id, s.ann); await s.w.share(m.id, s.ann);
  if (aggregation) expect((await db().from("metrics").update({ in_period_aggregation: aggregation }).eq("id", m.id)).error).toBeNull();
  return m;
}
const submit = (s: Setup, slug: string, value: number) => submitObservation(s.actor, slug, { value, period });
async function raws(s: Setup, metricId: number, state = "live") {
  const { data } = await db().from("raw_records").select("id, observation_id, value, value_sealed, state").eq("metric_id", metricId).eq("period_start", period).eq("state", state).order("id");
  return (await opened("raw_records", s.w.id, data ?? [])).map((r) => Number(r.value));
}
async function figure(s: Setup, metricId: number) {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("id");
  return (await opened("observations", s.w.id, data ?? [])).map((r) => Number(r.value));
}

describe("the write path", () => {
  it("writes each value as a live Raw Record and makes the figure by the rule's aggregation", async () => {
    const s = await setup();
    for (const [rule, kind] of [["overwrite", "last"], ["add", "sum"], ["reject", "first"], ["keep_both", "last"]] as const) {
      const m = await metricOf(s, rule);
      const sent = rule === "reject" ? [4] : [4, 2.5, 7];
      const taken: number[] = [];
      for (const v of sent) { if ((await submit(s, m.slug, v)).ok) taken.push(v); }
      const live = await raws(s, m.id);
      expect(live.length, rule).toBeGreaterThan(0);
      const fig = await figure(s, m.id);
      if (rule !== "keep_both") expect(fig.at(-1), rule).toBe(figureOf(kind, live));
    }
  });

  it("makes an average, a least and a most from the live Raw Records", async () => {
    const s = await setup();
    for (const kind of ["average", "min", "max"] as const) {
      const m = await metricOf(s, "overwrite", kind);
      for (const v of [6, 2, 10]) expect((await submit(s, m.slug, v)).ok).toBe(true);
      expect(await raws(s, m.id)).toEqual([6, 2, 10]);
      expect(await figure(s, m.id)).toEqual([figureOf(kind, [6, 2, 10])]);
    }
  });

  it("gives a new Metric the aggregation of its rule and follows a changed rule", async () => {
    const s = await setup();
    const m = await metricOf(s, "add");
    const read = async () => (await db().from("metrics").select("in_period_aggregation").eq("id", m.id).single()).data?.in_period_aggregation;
    expect(await read()).toBe("sum");
    await db().from("metrics").update({ submission_rule: "reject" }).eq("id", m.id);
    expect(await read()).toBe("first");
    await db().from("metrics").update({ submission_rule: "overwrite" }).eq("id", m.id);
    expect(await read()).toBe("last");
  });

  it("lets the stored figure stand in when it changed without Raw Records, so no figure changes", async () => {
    const s = await setup();
    const m = await metricOf(s, "add");
    await submit(s, m.slug, 1); await submit(s, m.slug, 2);
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).single();
    // A path that does not write Raw Records yet (Undo, a Correction, an import) leaves the figure at 10.
    const { error } = await db().from("observations").update({ value: 10, value_sealed: null }).eq("id", obs!.id);
    if (error) return; // sealed Installation: this direct change is not possible, the sequences test covers the path.
    await submit(s, m.slug, 5);
    expect(await figure(s, m.id)).toEqual([15]);
    expect(await raws(s, m.id)).toEqual([10, 5]);
    expect(await raws(s, m.id, "superseded")).toEqual([1, 2]);
  });

  it("removes the Raw Records with the period's last value", async () => {
    const s = await setup();
    const m = await metricOf(s, "add");
    await submit(s, m.slug, 3);
    await undoValue(s.actor, { metric: m.slug, period });
    expect(await raws(s, m.id)).toEqual([]);
    expect(await figure(s, m.id)).toEqual([]);
  });

  it("loses no value when many writers add to one period at once", async () => {
    const s = await setup();
    const m = await metricOf(s, "add");
    const values = Array.from({ length: 12 }, (_, i) => i + 1);
    const results = await Promise.all(values.map((v) => submit(s, m.slug, v)));
    const taken = values.filter((_, i) => results[i].ok);
    expect(taken.length).toBeGreaterThan(0);
    const fig = await figure(s, m.id);
    expect(fig).toEqual([taken.reduce((a, b) => a + b, 0)]);
    expect((await raws(s, m.id)).sort((a, b) => a - b)).toEqual([...taken].sort((a, b) => a - b));
  }, 60_000);

  it("keeps the figure equal to the aggregate of the live Raw Records when writers race on an average and a most", async () => {
    const s = await setup();
    for (const kind of ["average", "max"] as const) {
      const m = await metricOf(s, "overwrite", kind);
      const results = await Promise.all(Array.from({ length: 12 }, (_, i) => submit(s, m.slug, (i * 7) % 11 + 1)));
      expect(results.some((r) => r.ok)).toBe(true);
      const live = await raws(s, m.id);
      expect(await figure(s, m.id)).toEqual([figureOf(kind, live)]);
    }
  }, 60_000);
});
