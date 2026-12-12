// Extreme Feeds against the real database (spec 0110 "How we prove it", ticket H2; GLOSSARY: Feed, Period Figure,
// Submission Rule, Lock, Correction, Allowed range). Today's path: a Feed's items, each through the Submission Rules.
// Every figure is compared with the reference model (test/period-figure-harness.ts), never with what the code did.
// The State and Events modes of a Feed (spec 0110 ticket 7) do not exist yet: their cases are skipped with a reason.
import { afterAll, describe, expect, it, vi } from "vitest";
import "./workflow-engine";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { once } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, FEED_BATCH_MAX, submitFeedObservations } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { opened, valuesOf, workspace } from "./test/db-fixtures";
import { FEED_FIXTURES, FEED_MODE_FIXTURES, figureAfter, NOT_NUMBERS, SHUFFLE_ORIGINAL } from "./test/feed-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });
const thisMonth = periodStart(new Date(), "month", JANUARY);
const period = shiftPeriod(thisMonth, "month", -2);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** One Workspace with an Owner, shared by the cases; each case gets its own Metric and Feed. */
let shared: Promise<{ w: Awaited<ReturnType<typeof workspace>>; owner: string }> | null = null;
function base() {
  shared ??= (async () => { const w = await workspace(); cleanups.push(w.cleanup); return { w, owner: await w.person("owner") }; })();
  return shared;
}
async function feedFor(metricOver: Record<string, unknown> = {}) {
  const { w, owner } = await base();
  const m = await w.metric(owner, metricOver);
  const { id: feedId } = await createFeed(w.actor(owner), "Extreme");
  await addFeedToMetric(w.actor(owner), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(owner), feedId, { name: "k", expiresOn: inDays(30) });
  return { w, owner, m, feedId, feed: (await actorForSecret(secret)) as FeedActor };
}
/** The Period Figure as stored: the newest value of the period, opened as the core reads it. */
async function storedFigure(w: { id: string }, metricId: number, at = period): Promise<number | null> {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", at).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  const rows = await opened("observations", w.id, data);
  return rows.length ? Number(rows[0].value) : null;
}
const items = (slug: string, values: readonly number[], at: string = period) => values.map((value) => ({ metric: slug, period: at, value }));

describe("extreme Feeds on today's Submission Rules", () => {
  for (const rule of ["add", "overwrite", "reject"] as const) {
    // The largest batch runs under "add" only (500 values through the whole path take seconds); the others run under every rule.
    for (const fx of FEED_FIXTURES.filter((f) => rule === "add" || f.name !== "largest batch")) {
      it(`${fx.name} (${fx.note}) under ${rule}: the figure equals the model's`, { timeout: 5 * 60_000 }, async () => {
        const { w, m, feed } = await feedFor({ submission_rule: rule });
        const results = await submitFeedObservations(feed, items(m.slug, fx.values), quiet());
        expect(results.length).toBe(fx.values.length);
        // Under "reject" the later values are refused by the rule; every other value is taken.
        expect(results.filter((r) => r.status === "refused").map((r) => (r as { code: string }).code)).toEqual(rule === "reject" ? Array(fx.values.length - 1).fill("duplicate") : []);
        expect(await storedFigure(w, m.id)).toBe(figureAfter(rule, fx.values));
      });
    }
  }

  it("the same set in another order gives the same sum", async () => {
    const [a, b] = [await feedFor({ submission_rule: "add" }), await feedFor({ submission_rule: "add" })];
    await submitFeedObservations(a.feed, items(a.m.slug, SHUFFLE_ORIGINAL), quiet());
    await submitFeedObservations(b.feed, items(b.m.slug, [...SHUFFLE_ORIGINAL].reverse()), quiet());
    expect(await storedFigure(a.w, a.m.id)).toBe(await storedFigure(b.w, b.m.id));
    expect(await storedFigure(a.w, a.m.id)).toBe(figureAfter("add", SHUFFLE_ORIGINAL));
  });

  it("out-of-order and mixed periods land each in its own period; a late value for an older period changes only that period", async () => {
    const { w, m, feed } = await feedFor({ submission_rule: "add" });
    const [p1, p2, p3] = [period, shiftPeriod(period, "month", -1), shiftPeriod(period, "month", -2)];
    const sent: [string, number][] = [[p2, 2], [p1, 1], [p3, 3], [p1, 0.5], [p2, 0.25]];
    await submitFeedObservations(feed, sent.map(([at, value]) => ({ metric: m.slug, period: at, value })), quiet());
    for (const at of [p1, p2, p3]) expect(await storedFigure(w, m.id, at)).toBe(figureAfter("add", sent.filter(([p]) => p === at).map(([, v]) => v)));
    const before = await storedFigure(w, m.id, p1);
    await submitFeedObservations(feed, [{ metric: m.slug, period: p3, value: 10 }], quiet());
    expect(await storedFigure(w, m.id, p3)).toBe(13);
    expect(await storedFigure(w, m.id, p1)).toBe(before);
  });

  it("a batch over the limit is refused whole and writes nothing (500 is accepted, 501 and 100,000 are not)", { timeout: 60_000 }, async () => {
    const { m, feed } = await feedFor({ submission_rule: "add" });
    for (const n of [FEED_BATCH_MAX + 1, 100_000]) {
      await expect(submitFeedObservations(feed, items(m.slug, Array.from({ length: n }, () => 1)), quiet())).rejects.toThrow(/1 to 500/);
    }
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("a value that is not a number is refused and stores nothing", async () => {
    const { m, feed } = await feedFor({ submission_rule: "add" });
    // Only the kinds the core can see as not numbers: the API's shape check refuses the rest before the core (feed-batch-shape.test.ts).
    for (const bad of NOT_NUMBERS.filter((v) => typeof v === "string" ? v !== "" && v !== "12" : typeof v === "number")) {
      const [r] = await submitFeedObservations(feed, [{ metric: m.slug, period, value: bad as number }], quiet());
      expect(r, JSON.stringify(bad)).toMatchObject({ status: "refused" });
    }
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("an unknown Metric, a Metric the Feed does not feed and another Workspace's Metric are refused as the same thing; nothing is written elsewhere", async () => {
    const { w, owner, m, feed } = await feedFor({ submission_rule: "add" });
    const notFed = await w.metric(owner, { submission_rule: "add" });
    const other = await workspace(); cleanups.push(other.cleanup);
    const stranger = await other.metric(await other.person("owner"), {});
    const results = await submitFeedObservations(feed, [
      { metric: "no-such-metric", period, value: 1 }, { metric: notFed.slug, period, value: 2 }, { metric: stranger.slug, period, value: 3 }, { metric: m.slug, period, value: 4 },
    ], quiet());
    expect(results.map((r) => r.status)).toEqual(["refused", "refused", "refused", "recorded"]);
    expect(new Set(results.slice(0, 3).map((r) => JSON.stringify([(r as { code: string }).code, (r as { detail: string }).detail])))).toHaveProperty("size", 1);
    expect(await valuesOf(notFed.id)).toEqual([]);
    expect(await valuesOf(stranger.id)).toEqual([]);
    expect(await storedFigure(w, m.id)).toBe(4);
  });

  it("wrong period boundaries and future periods are refused or land on the period's first day; never in another period", async () => {
    const { m, feed } = await feedFor({ submission_rule: "add" });
    const midMonth = period.slice(0, 8) + "15";
    const future = shiftPeriod(thisMonth, "month", 3);
    // A made-up day ("2025-13-45") never gets this far: the API's shape check turns it away (feed-batch-shape.test.ts).
    const results = await submitFeedObservations(feed, [{ metric: m.slug, period: midMonth, value: 5 }, { metric: m.slug, period: future, value: 6 }], quiet());
    const rows = await valuesOf(m.id);
    // Whatever was taken is in a period that is a first day of a month and never in the future or on a made-up day.
    const { data: stored } = await db().from("observations").select("period_start").eq("metric_id", m.id);
    for (const s of stored ?? []) { expect(String(s.period_start).slice(8, 10)).toBe("01"); expect(String(s.period_start) <= thisMonth).toBe(true); }
    expect(rows.length).toBe(results.filter((r) => r.status === "recorded").length);
  });

  it("an impossible day that the API's shape check lets through is refused by the core, nothing stored", async () => {
    const { m, feed } = await feedFor({ submission_rule: "add" });
    const [r] = await submitFeedObservations(feed, [{ metric: m.slug, period: "2026-02-31", value: 5 }], quiet());
    expect(r).toMatchObject({ status: "refused", code: "period" });
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("a Feed value for a locked period becomes a proposed Correction and the figure stays", async () => {
    const { w, m, feed } = await feedFor({ submission_rule: "overwrite" });
    await submitFeedObservations(feed, [{ metric: m.slug, period, value: 10 }], quiet());
    await w.lock(m.id, period);
    const results = await submitFeedObservations(feed, items(m.slug, [11, 12, 13]), quiet());
    expect(results.map((r) => r.status)).toEqual(["locked", "locked", "locked"]);
    expect(await storedFigure(w, m.id)).toBe(10);
  });

  it("the Allowed range judges the Period Figure: a value or a total outside it holds the period for Approval, a fitting one does not", async () => {
    for (const rule of ["overwrite", "add"] as const) {
      const { w, m, feed } = await feedFor({ submission_rule: rule, allowed_min: 1, allowed_max: 5 });
      const sent = [3, 4, 0.5];
      const seen: string[] = [];
      for (const v of sent) {
        const [r] = await submitFeedObservations(feed, [{ metric: m.slug, period, value: v }], quiet());
        seen.push(r.status);
        const figure = figureAfter(rule, sent.slice(0, seen.length));
        const { data: state } = await db().from("period_states").select("state").eq("metric_id", m.id).eq("period_start", period).maybeSingle();
        // The model: the period is held exactly when its figure is outside the range.
        const outside = figure! < 1 || figure! > 5;
        expect(r.status, `${rule} after ${seen.length} values, figure ${figure}`).toBe(outside ? "awaiting_approval" : "recorded");
        expect(state?.state === "approval", `${rule} held after ${seen.length} values`).toBe(outside);
        expect(await storedFigure(w, m.id)).toBe(figure);
      }
    }
  });

  it("a retry storm with one Idempotency-Key does the work once", { timeout: 60_000 }, async () => {
    const { w, m, feed } = await feedFor({ submission_rule: "add" });
    const batch = items(m.slug, [1, 2, 3]);
    let runs = 0;
    const answer = async () => { runs++; await submitFeedObservations(feed, batch, quiet()); return { status: 200, body: { results: [] } }; };
    const calls = await Promise.all(Array.from({ length: 25 }, () => once(feed, "storm-key", { endpoint: "feed_batch", items: batch }, answer, { resumable: true, items: 3 })));
    expect(runs).toBe(1);
    expect(calls.filter((c) => "status" in c && !("replayed" in c && c.replayed)).length).toBe(1);
    expect(await storedFigure(w, m.id)).toBe(6);
  });

  describe.skip("State and Events modes (spec 0110 ticket 7: not built yet, each case runs in both modes when it lands)", () => {
    for (const c of FEED_MODE_FIXTURES) it(`${c.about}: ${c.name}`, () => { throw new Error("not built yet"); });
  });
});
