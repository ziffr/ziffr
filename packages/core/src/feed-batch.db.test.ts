// A full batch of a Feed (GLOSSARY: Feed, Import) against the database: Metrics side by side, one Metric's values in the
// order sent, a retry that carries on from a stored list in any order, and a bounded number of queries per value.
import { afterEach, expect, it, vi } from "vitest";
import { actorForSecret } from "./access-keys";
import { LostBatch } from "./api-submissions";
import { addFeedToMetric, createFeed, createFeedKey, freshResults, submitFeedObservations, type FeedItem, type FeedItemResult } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { workspace } from "./test/db-fixtures";
import type { FeedActor } from "./actor";

afterEach(() => vi.unstubAllGlobals());

const past = (n: number) => shiftPeriod(periodStart(new Date(), "week", JANUARY), "week", -n);

async function setUp() {
  const w = await workspace();
  const owner = await w.person("owner");
  const { id: feedId } = await createFeed(w.actor(owner), "GitHub");
  const metrics = [];
  for (let i = 0; i < 3; i++) {
    const m = await w.metric(owner, { sources: ["api"], period: "week" });
    await addFeedToMetric(w.actor(owner), m.id, feedId);
    metrics.push(m);
  }
  const { secret } = await createFeedKey(w.actor(owner), feedId, { name: "n", expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
  const feed = (await actorForSecret(secret)) as FeedActor;
  // Grouped by Metric, as a sender of past values sends them.
  const items: FeedItem[] = metrics.flatMap((m) => Array.from({ length: 10 }, (_, i) => ({ metric: m.slug, value: i + 1, period: past(i + 1) })));
  return { w, feed, items };
}

it("records every item, answers in the order sent and asks the database a bounded number of times", async () => {
  const { w, feed, items } = await setUp();
  try {
    const real = globalThis.fetch;
    let queries = 0;
    vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => { queries++; return real(input, init); });
    const results = await submitFeedObservations(feed, items);
    vi.unstubAllGlobals();
    expect(results.map((r) => [r.metric, r.period, r.status])).toEqual(items.map((i) => [i.metric, i.period, "recorded"]));
    // About 18 per value and a few per batch; before the settings reads were shared it was 42.
    expect(queries).toBeLessThan(items.length * 24);
  } finally { await w.cleanup(); }
}, 120_000);

it("carries on from a stored list whose items are out of order, and stops everything once the batch is lost", async () => {
  const { w, feed, items } = await setUp();
  try {
    const stored: (FeedItemResult & { at?: number })[] = [];
    await expect(submitFeedObservations(feed, items, undefined, {
      done: [],
      record: async (r) => { if (stored.length === 8) throw new LostBatch(); stored.push(r); },
    })).rejects.toBeInstanceOf(LostBatch);
    // Several Metrics ran side by side, so what is stored names its items.
    expect(new Set(stored.map((r) => r.metric)).size).toBeGreaterThan(1);
    expect(stored.every((r) => items[r.at!]?.metric === r.metric && items[r.at!]?.period === r.period)).toBe(true);
    const again: FeedItemResult[] = [];
    const results = await submitFeedObservations(feed, items, undefined, { done: stored, record: async (r) => { again.push(r); } });
    expect(results.map((r) => r.period)).toEqual(items.map((i) => i.period));
    expect(again).toHaveLength(items.length - stored.length);
    expect(freshResults(stored, results)).toHaveLength(items.length - stored.length);
  } finally { await w.cleanup(); }
}, 120_000);
