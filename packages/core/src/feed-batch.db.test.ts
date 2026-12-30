// A full batch of a Feed (GLOSSARY: Feed, Import) against the database: Metrics side by side, one Metric's values in the
// order sent, a retry that carries on from a stored list in any order, and a bounded number of queries per value.
import { afterEach, expect, it, vi } from "vitest";
import { actorForSecret } from "./access-keys";
import { Refused } from "./actor";
import { LostBatch } from "./api-submissions";
import { addFeedToMetric, createFeed, createFeedKey, freshResults, submitFeedObservations, type FeedItem, type FeedItemResult } from "./feeds";
import { withBatchReads } from "./batch-reads";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, submitValue } from "./submissions";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { saveWorkflow } from "./workflows";
import type { FeedActor } from "./actor";

afterEach(() => vi.unstubAllGlobals());

const past = (n: number) => shiftPeriod(periodStart(new Date(), "week", JANUARY), "week", -n);

const now = () => periodStart(new Date(), "week", JANUARY);

async function setUp(metric: Record<string, unknown> = {}) {
  const w = await workspace();
  const owner = await w.person("owner");
  const { id: feedId } = await createFeed(w.actor(owner), "GitHub");
  const metrics = [];
  for (let i = 0; i < 3; i++) {
    const m = await w.metric(owner, { sources: ["api"], period: "week", ...metric });
    await addFeedToMetric(w.actor(owner), m.id, feedId);
    metrics.push(m);
  }
  const { secret } = await createFeedKey(w.actor(owner), feedId, { name: "n", expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
  const feed = (await actorForSecret(secret)) as FeedActor;
  // Grouped by Metric, as a sender of past values sends them.
  const items: FeedItem[] = metrics.flatMap((m) => Array.from({ length: 10 }, (_, i) => ({ metric: m.slug, value: i + 1, period: past(i + 1) })));
  return { w, owner, feedId, metrics, feed, items };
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

it("judges a value by a Workflow attached while the batch runs", async () => {
  const { w, owner, feed, metrics } = await setUp({ submission_rule: "add", in_period_aggregation: "sum" });
  try {
    const approver = await w.person("admin");
    const flow = await saveWorkflow(w.actor(owner), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [approver], values: "every" }, { type: "publish", lock: false }] });
    const m = metrics[0]!;
    let attached = false;
    const results = await submitFeedObservations(feed, [{ metric: m.slug, value: 1, period: now() }, { metric: m.slug, value: 2, period: now() }], undefined, {
      done: [],
      record: async () => {
        if (attached) return;
        attached = true;
        await db().from("metrics").update({ workflow_id: flow }).eq("id", m.id).throwOnError();
      },
    });
    expect(results.map((r) => r.status)).toEqual(["recorded", "recorded"]);
    // An add-up total of a period still running waits for its Approval: it is not released as if no Workflow were there.
    const { data: state } = await db().from("period_states").select("state, so_far").eq("metric_id", m.id).eq("period_start", now()).single().throwOnError();
    expect(state).toEqual({ state: "submitted", so_far: true });
  } finally { await w.cleanup(); }
}, 120_000);

it("releases a waiting period of a Metric with no Workflow", async () => {
  const { w, feed, metrics } = await setUp();
  try {
    const m = metrics[0]!;
    const send = (value: number) => submitFeedObservations(feed, [{ metric: m.slug, value, period: now() }]);
    await send(1);
    const state = () => db().from("period_states").select("lock_waits").eq("metric_id", m.id).eq("period_start", now()).single().throwOnError();
    await db().from("period_states").upsert({ metric_id: m.id, period_start: now(), state: "submitted", lock_waits: true }, { onConflict: "metric_id,period_start" }).throwOnError();
    await send(2);
    expect((await state()).data!.lock_waits).toBe(false);
  } finally { await w.cleanup(); }
}, 120_000);

it("does not keep a failed read for the rest of a batch", async () => {
  const { w, feed, metrics } = await setUp();
  try {
    const items: FeedItem[] = [{ metric: metrics[0]!.slug, value: 1, period: past(1) }];
    const real = globalThis.fetch;
    for (const table of ["tokens?select=workspace_id", "contacts?", "metrics?select=*&workspace_id"]) {
      await withBatchReads(async () => {
        let failed = false;
        vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
          if (!failed && String(input).includes(`/rest/v1/${table}`)) { failed = true; return Promise.resolve(new Response('{"message":"down"}', { status: 400 })); }
          return real(input, init);
        });
        const token = (await db().from("tokens").select("code").eq("metric_id", metrics[0]!.id).eq("submitter_id", feed.feedId).single().throwOnError()).data!.code;
        const send = () => submitValue({ source: "api", sender: token, workspaceId: feed.workspaceId, text: String(items[0]!.value), value: { value: 1, breakdown: [] }, period: items[0]!.period ?? undefined }, submissionEffects);
        await expect(send()).rejects.toThrow("could not read");
        expect((await send()).ok).toBe(true);
        expect(failed).toBe(true);
        vi.unstubAllGlobals();
      });
    }
  } finally { await w.cleanup(); }
}, 120_000);

it("refuses to carry a batch on once the Feed changed from events to state", async () => {
  const { w, feedId, feed, items } = await setUp();
  try {
    const m = items[0]!;
    await db().from("feeds").update({ update_mode: "state" }).eq("person_id", feedId).throwOnError();
    const done = [{ metric: m.metric, period: m.period!, status: "recorded" as const, imported: true, detail: "Imported.", at: 3 }];
    await expect(submitFeedObservations(feed, items.slice(0, 10), undefined, { done, record: async () => {} })).rejects.toBeInstanceOf(Refused);
  } finally { await w.cleanup(); }
}, 120_000);
