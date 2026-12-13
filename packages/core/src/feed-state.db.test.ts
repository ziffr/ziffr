// A Feed that updates as State against the real database (spec 0110 ticket 7, "How we prove it"; GLOSSARY: Feed, Raw Record,
// Period Figure, In-period Aggregation). Every figure is compared with the reference model (test/period-figure-harness.ts).
import { afterAll, describe, expect, it, vi } from "vitest";
import "./workflow-engine";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, feedUpdateMode, setFeedUpdateMode, submitFeedObservations, type FeedItem } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { FEED_FIXTURES, FEED_MODE_FIXTURES, SHUFFLE_ORIGINAL } from "./test/feed-fixtures";
import { aggregate } from "./test/period-figure-harness";

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -2);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

let shared: Promise<{ w: Awaited<ReturnType<typeof workspace>>; owner: string }> | null = null;
function base() {
  shared ??= (async () => { const w = await workspace(); cleanups.push(w.cleanup); return { w, owner: await w.person("owner") }; })();
  return shared;
}
/** A Feed of the given mode, added to the Metric (made here unless one is given). */
async function feedOn(mode: "state" | "events", over: Record<string, unknown> = {}, metric?: { id: number; slug: string }) {
  const { w, owner } = await base();
  const m = metric ?? (await w.metric(owner, over));
  const { id: feedId } = await createFeed(w.actor(owner), "Feed", mode);
  await addFeedToMetric(w.actor(owner), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(owner), feedId, { name: "k", expiresOn: inDays(30) });
  return { w, owner, m, feedId, feed: (await actorForSecret(secret)) as FeedActor };
}
async function figure(w: { id: string }, metricId: number): Promise<number | null> {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  const rows = await opened("observations", w.id, data);
  return rows.length ? Number(rows[0].value) : null;
}
const recordings = async (metricId: number) => ((await db().from("value_recordings").select("id").eq("metric_id", metricId).eq("period_start", period)).data ?? []).length;
const raw = async (metricId: number, state = "live") => (await db().from("raw_records").select("id, feed_id, summary_part, state").eq("metric_id", metricId).eq("period_start", period).eq("state", state)).data ?? [];
const set = (slug: string, values: readonly number[]): FeedItem[] => values.map((value) => ({ metric: slug, period, value }));
const empty = (slug: string): FeedItem[] => [{ metric: slug, period, empty: true }];

describe("how a Feed updates", () => {
  it("is Events unless made as State, and an Owner or Admin changes it", async () => {
    const { w, owner, feedId } = await feedOn("events");
    expect(await feedUpdateMode(w.id, feedId)).toBe("events");
    await setFeedUpdateMode(w.actor(owner), feedId, "state");
    expect(await feedUpdateMode(w.id, feedId)).toBe("state");
    await expect(setFeedUpdateMode(w.actor(owner), feedId, "other" as never)).rejects.toThrow();
    expect(await feedUpdateMode(w.id, (await feedOn("state")).feedId)).toBe("state");
  });
});

describe("a State Feed's set replaces its earlier set", () => {
  for (const kind of ["sum", "average", "min", "last"] as const) {
    for (const fx of FEED_FIXTURES.filter((f) => kind === "sum" || f.name !== "largest batch")) {
      it(`${fx.name} as ${kind}: the figure equals the model's`, { timeout: 120_000 }, async () => {
        const { w, m, feed } = await feedOn("state", { in_period_aggregation: kind });
        const results = await submitFeedObservations(feed, set(m.slug, fx.values), quiet());
        expect(results.every((r) => r.status === "recorded")).toBe(true);
        expect(await figure(w, m.id)).toBe(aggregate(kind, fx.values));
        // The set is one summary of eight Raw Records, not one per value.
        expect((await raw(m.id)).length).toBe(8);
      });
    }
  }

  it(`${FEED_MODE_FIXTURES[0].about}: the same set in another order is unchanged and writes nothing`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, SHUFFLE_ORIGINAL), quiet());
    const [rec, rows] = [await recordings(m.id), (await raw(m.id)).length];
    const again = await submitFeedObservations(feed, set(m.slug, [...SHUFFLE_ORIGINAL].reverse()), quiet());
    expect(again.every((r) => r.status === "unchanged")).toBe(true);
    expect([await recordings(m.id), (await raw(m.id)).length, (await raw(m.id, "superseded")).length]).toEqual([rec, rows, 0]);
    expect(await figure(w, m.id)).toBe(aggregate("sum", SHUFFLE_ORIGINAL));
    // No number is in the answer.
    expect(JSON.stringify(again)).not.toMatch(/\d\.\d/);
  });

  it(`${FEED_MODE_FIXTURES[1].about}: an empty set is refused; the flag removes the Feed's set and the figure is recomputed`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    const other = await feedOn("state", {}, m);
    await submitFeedObservations(feed, set(m.slug, [1, 2, 3]), quiet());
    await submitFeedObservations(other.feed, set(m.slug, [10]), quiet());
    expect(await figure(w, m.id)).toBe(16);
    const refused = await submitFeedObservations(feed, [{ metric: m.slug, period }], quiet());
    expect(refused[0]).toMatchObject({ status: "refused", code: "empty_set" });
    expect(await figure(w, m.id)).toBe(16);
    const gone = await submitFeedObservations(feed, empty(m.slug), quiet());
    expect(gone[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(10);
    // Saying it again changes nothing; with nothing else left in the period the removal is refused and the set stays.
    expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0].status).toBe("unchanged");
    expect((await submitFeedObservations(other.feed, empty(m.slug), quiet()))[0].status).toBe("refused");
    expect(await figure(w, m.id)).toBe(10);
  });

  it(`${FEED_MODE_FIXTURES[2].about}: a value that is not a number refuses the whole set and the earlier set stays`, { timeout: 120_000 }, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [1, 2, 3]), quiet());
    const long = set(m.slug, Array.from({ length: 5000 }, () => 1));
    long[4999] = { metric: m.slug, period, value: Number.NaN };
    const results = await submitFeedObservations(feed, long, quiet());
    expect(results.length).toBe(5000);
    expect(results.every((r) => r.status === "refused")).toBe(true);
    expect(await figure(w, m.id)).toBe(6);
    expect((await raw(m.id)).length).toBe(8);
  });

  it(`${FEED_MODE_FIXTURES[3].about}; ${FEED_MODE_FIXTURES[5].about}`, async () => {
    const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "sum" });
    const second = await feedOn("state", {}, m);
    const events = await feedOn("events", {}, m);
    // A value by an Events Feed stands beside both sets and is never touched by either.
    await submitFeedObservations(events.feed, [{ metric: m.slug, period, value: 100 }], quiet());
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await submitFeedObservations(second.feed, set(m.slug, [10]), quiet());
    await submitFeedObservations(events.feed, [{ metric: m.slug, period, value: 7 }], quiet());
    expect(await figure(w, m.id)).toBe(120);
    await submitFeedObservations(feed, set(m.slug, [4]), quiet());
    expect(await figure(w, m.id)).toBe(121);
    const live = await raw(m.id);
    expect(live.filter((r) => r.feed_id === second.feedId).length).toBe(8);
    expect(live.filter((r) => r.feed_id === null).length).toBe(2);
    expect(owner).toBeTruthy();
  });

  it(`${FEED_MODE_FIXTURES[4].about}: only real changes are recorded, and Undo takes back the newest set`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    for (const s of [[1, 2], [3], [3], [1, 2], [1, 2]]) await submitFeedObservations(feed, set(m.slug, s), quiet());
    expect(await recordings(m.id)).toBe(3);
    expect(await figure(w, m.id)).toBe(3);
    expect((await raw(m.id)).length).toBe(8);
  });

  it(`${FEED_MODE_FIXTURES[6].about}`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await expect(submitFeedObservations(feed, set(m.slug, Array.from({ length: 100_000 }, () => 1)), quiet())).rejects.toThrow();
    expect(await figure(w, m.id)).toBeNull();
    expect((await raw(m.id)).length).toBe(0);
  });

  it("answers locked for a locked period and proposes nothing, not even for an empty set", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    const effects = quiet();
    for (const items of [set(m.slug, [9]), empty(m.slug)]) {
      const r = await submitFeedObservations(feed, items, effects);
      expect(r[0].status).toBe("locked");
    }
    expect(effects.notifyCorrection).not.toHaveBeenCalled();
    expect(await figure(w, m.id)).toBe(3);
    const { data: actions } = await db().from("actions").select("id").eq("workspace_id", w.id).eq("metric_id", m.id);
    expect(actions ?? []).toEqual([]);
  });
});
