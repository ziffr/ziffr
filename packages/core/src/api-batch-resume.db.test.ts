// A batch that dies half way is carried on by a retry (GLOSSARY: Access Key, Feed): items already taken are not run
// again and keep their stored results, an "add up" Metric counts each value once, two takers cannot both run, and a batch
// that is still making progress is not taken over. The route code around `once` is the same three lines in each batch
// route; here the batches run as the routes run them.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FeedActor, KeyActor } from "./actor";
import { actorForKey, actorForSecret, createAccessKey } from "./access-keys";
import { BATCH_STALE_SECONDS, canonical, once, submitObservations, type ApiItemResult, type BatchRun } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, claimFeedBatch, createFeed, createFeedKey, finishFeedBatch, submitFeedObservations, type FeedItemResult } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import type { SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const running = () => periodStart(new Date(), "month", JANUARY);
const ago = (n: number) => shiftPeriod(running(), "month", -n);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  // "add": a value sent twice for one period is counted twice, so a repeated item shows up in the total.
  const m = await w.metric(ben, { submission_rule: "add", sources: ["web_form", "api"] }); await w.token(m.id, ben);
  const { secret } = await createAccessKey(w.actor(ben), { name: "Export", scopes: ["metrics:read", "values:submit"], expiresOn: inDays(30) });
  const actor = (await actorForKey(secret)) as KeyActor;
  const items = [1, 2, 3, 4, 5].map((n) => ({ metric: m.slug, value: n * 10, period: ago(n) }));
  return { w, ben, m, actor, items };
}
/** The sum of the values a Metric holds: "add" folds a repeated period into one row, so a value taken twice shows only here. */
const total = async (metricId: number) => (await valuesOf(metricId)).reduce((a, v) => a + v.value, 0);
const stored = async (keyId: number, idem: string) => (await db().from("api_idempotency").select("*").eq("key_id", keyId).eq("idempotency_key", idem).maybeSingle()).data!;

/** The batch as /api/v1/observations runs it, crashing after `crashAfter` items when asked to. */
const batch = (actor: KeyActor, items: unknown[], crashAfter?: number, gate?: Promise<void>) => async (run: BatchRun) => {
  let taken = 0;
  const { results } = await submitObservations(actor, items as never, quiet(), {
    done: run.done as ApiItemResult[], alive: run.alive,
    record: async (r) => {
      await run.record(r);
      if (++taken === crashAfter) throw new Error("the process died");
      if (gate && taken === 1) await gate;
    },
  });
  return { status: 200, body: { results } };
};
const okResults = (r: Awaited<ReturnType<typeof once>>) => (("body" in r ? (r.body as { results: ApiItemResult[] }).results : []));

describe("a batch of values that crashed half way", () => {
  it("is carried on by a retry: no item twice, an add-up Metric counted once, the whole answer in order", async () => {
    const { m, actor, items } = await setup();
    await expect(once(actor, "run-1", { items }, batch(actor, items, 3), { resumable: true })).rejects.toThrow("died");
    expect(await total(m.id)).toBe(60);
    expect((await stored(Number(actor.key.id), "run-1")).progress).toHaveLength(3);
    const retry = await once(actor, "run-1", { items }, batch(actor, items), { resumable: true });
    const results = okResults(retry);
    expect(results.map((r) => r.status)).toEqual(Array(5).fill("recorded"));
    expect(results.map((r) => ("value" in r ? r.value : null))).toEqual([10, 20, 30, 40, 50]);
    expect(await total(m.id)).toBe(150);
    // Answered now: a third call gets the stored whole answer back.
    const again = await once(actor, "run-1", { items }, batch(actor, items), { resumable: true });
    expect("replayed" in again && again.replayed).toBe(true);
    expect(okResults(again)).toEqual(results);
    expect(await total(m.id)).toBe(150);
  });

  it("is carried on when the process died without clearing anything, once its progress is 60 seconds old", async () => {
    const { m, actor, items } = await setup();
    // A real crash leaves the row as the last progress wrote it: simulate by recording items without finishing.
    await expect(once(actor, "run-2", { items }, batch(actor, items, 2), { resumable: true })).rejects.toThrow();
    await db().from("api_idempotency").update({ progress_at: new Date().toISOString() }).eq("idempotency_key", "run-2");
    // Still fresh: another call is told it is running.
    expect(await once(actor, "run-2", { items }, batch(actor, items), { resumable: true })).toMatchObject({ conflict: "in_progress" });
    await db().from("api_idempotency").update({ progress_at: new Date(Date.now() - (BATCH_STALE_SECONDS + 1) * 1000).toISOString() }).eq("idempotency_key", "run-2");
    expect(okResults(await once(actor, "run-2", { items }, batch(actor, items), { resumable: true }))).toHaveLength(5);
    expect(await total(m.id)).toBe(150);
  });

  it("is not taken over while it makes progress, and the slow call, once taken over, stops writing", async () => {
    const { m, actor, items } = await setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const slow = once(actor, "run-3", { items }, batch(actor, items, undefined, gate), { resumable: true });
    // Wait until the first item is on record, then ask again: the call is alive.
    for (let i = 0; i < 100 && (((await stored(Number(actor.key.id), "run-3")) ?? { progress: [] }).progress ?? []).length < 1; i++) await new Promise((r) => setTimeout(r, 50));
    expect(await once(actor, "run-3", { items }, batch(actor, items), { resumable: true })).toMatchObject({ conflict: "in_progress" });
    // It stalls for a minute: a taker takes over, the slow call finds the key no longer its own and stops.
    await db().from("api_idempotency").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("idempotency_key", "run-3");
    const taker = await once(actor, "run-3", { items }, batch(actor, items), { resumable: true });
    // The stall is real for the slow call too: its clock is past the point where it asks again whether the key is its own.
    const later = Date.now() + 120_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    release();
    expect(await slow).toMatchObject({ conflict: "in_progress" });
    clock.mockRestore();
    expect(okResults(taker)).toHaveLength(5);
    expect(await total(m.id)).toBe(150);
  });

  it("lets only one of two takers run", async () => {
    const { m, actor, items } = await setup();
    await expect(once(actor, "run-4", { items }, batch(actor, items, 2), { resumable: true })).rejects.toThrow();
    const [a, b] = await Promise.all([1, 2].map(() => once(actor, "run-4", { items }, batch(actor, items), { resumable: true })));
    const ran = [a, b].filter((r) => "status" in r);
    expect(ran).toHaveLength(1);
    expect([a, b].filter((r) => "conflict" in r)).toMatchObject([{ conflict: "in_progress" }]);
    expect(await total(m.id)).toBe(150);
  });

  it("is still a conflict with another body, and a call that finishes normally is unchanged", async () => {
    const { m, actor, items } = await setup();
    await expect(once(actor, "run-5", { items }, batch(actor, items, 2), { resumable: true })).rejects.toThrow();
    expect(await once(actor, "run-5", { items: items.slice(1) }, batch(actor, items.slice(1)), { resumable: true })).toEqual({ conflict: "different_body" });
    const fine = await once(actor, "fine", { items }, batch(actor, items), { resumable: true });
    expect(okResults(fine)).toHaveLength(5);
    expect(await total(m.id)).toBe(180);
  });

  it("never takes over a call that is not a batch", async () => {
    const { actor } = await setup();
    const hash = createHash("sha256").update(canonical({ x: 1 })).digest("hex");
    await db().from("api_idempotency").insert({ key_id: Number(actor.key.id), idempotency_key: "single", body_hash: hash, progress_at: new Date(0).toISOString() });
    expect(await once(actor, "single", { x: 1 }, async () => ({ status: 200, body: {} }))).toMatchObject({ conflict: "in_progress" });
  });
});

describe("the key row belongs to the call that owns it", () => {
  const hashOf = (body: unknown) => createHash("sha256").update(canonical(body)).digest("hex");
  const ownerRow = async (keyId: number, idem: string) => (await db().from("api_idempotency").select("owner, status").eq("key_id", keyId).eq("idempotency_key", idem).maybeSingle()).data;

  it("is never deleted or finished by a call that lost it: its taker's row stays and a third call is told it is running", async () => {
    const { actor } = await setup();
    const keyId = Number(actor.key.id);
    let failA!: () => void; let finishB!: () => void;
    const gateA = new Promise<void>((r) => { failA = r; });
    const gateB = new Promise<void>((r) => { finishB = r; });
    // A stalls before it takes any item, so it has recorded nothing when it fails with an ordinary error.
    const a = once(actor, "run-lost", { x: 1 }, async () => { await gateA; throw new Error("the database went away"); }, { resumable: true });
    const aRejected = expect(a).rejects.toThrow("database");
    for (let i = 0; i < 100 && !(await ownerRow(keyId, "run-lost")); i++) await new Promise((r) => setTimeout(r, 50));
    await db().from("api_idempotency").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("idempotency_key", "run-lost");
    const b = once(actor, "run-lost", { x: 1 }, async () => { await gateB; return { status: 200, body: { done: true } }; }, { resumable: true });
    // B has the key once the row's owner changed.
    const before = (await ownerRow(keyId, "run-lost"))!.owner;
    for (let i = 0; i < 100 && (await ownerRow(keyId, "run-lost"))!.owner === before; i++) await new Promise((r) => setTimeout(r, 50));
    failA();
    await aRejected;
    expect(await ownerRow(keyId, "run-lost")).toMatchObject({ status: null });
    expect(await once(actor, "run-lost", { x: 1 }, async () => ({ status: 200, body: { ranAgain: true } }), { resumable: true })).toMatchObject({ conflict: "in_progress" });
    finishB();
    expect(await b).toMatchObject({ status: 200, body: { done: true } });
    expect(await ownerRow(keyId, "run-lost")).toMatchObject({ status: 200 });
  });

  it("is taken over without a claim when the first call died before it claimed: the taker claims, and the day counts the values", async () => {
    const { actor } = await setup();
    const keyId = Number(actor.key.id);
    const since = () => new Date(Date.now() - 86_400_000).toISOString();
    const counted = async () => Number((await db().rpc("key_values_total", { p_key: keyId, p_since: since() })).data);
    const body = { x: 2 };
    // The first process died between the key insert and the claim: a row with no claim, no progress, an old heartbeat.
    await db().from("api_idempotency").insert({ key_id: keyId, idempotency_key: "no-claim", body_hash: hashOf(body), owner: crypto.randomUUID(), progress_at: new Date(0).toISOString() });
    const before = await counted();
    const seen: boolean[] = [];
    await once(actor, "no-claim", body, async (run) => {
      seen.push(run.resumed, run.claimed);
      if (!run.claimed) expect((await run.claimValues(7)).ok).toBe(true);
      return { status: 200, body: {} };
    }, { resumable: true });
    expect(seen).toEqual([true, false]);
    expect(await counted()).toBe(before + 7);
    // A call that did claim leaves the flag for its taker, which then claims nothing.
    await db().from("api_idempotency").insert({ key_id: keyId, idempotency_key: "claimed", body_hash: hashOf(body), owner: crypto.randomUUID(), claimed: true, progress_at: new Date(0).toISOString() });
    const again: boolean[] = [];
    await once(actor, "claimed", body, async (run) => { again.push(run.claimed); return { status: 200, body: {} }; }, { resumable: true });
    expect(again).toEqual([true]);
  });
});

describe("the day's claim of a batch is counted once", () => {
  const hashOf = (body: unknown) => createHash("sha256").update(canonical(body)).digest("hex");
  const counted = async (keyId: number) => Number((await db().rpc("key_values_total", { p_key: keyId, p_since: new Date(Date.now() - 86_400_000).toISOString() })).data);
  const stale = (idem: string) => db().from("api_idempotency").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("idempotency_key", idem);

  it("(a) the first call claimed and died: the taker sees the claim and claims nothing", async () => {
    const { actor } = await setup();
    const keyId = Number(actor.key.id);
    const before = await counted(keyId);
    await expect(once(actor, "claim-a", { x: 1 }, async (run) => { await run.claimValues(5); await run.record({ status: "recorded" }); throw new Error("the process died"); }, { resumable: true })).rejects.toThrow("died");
    // A call that took an item leaves its row (with no item taken the row is deleted and a retry starts afresh, which is not this case).
    expect((await stored(keyId, "claim-a")).claimed).toBe(true);
    await stale("claim-a");
    const seen: boolean[] = [];
    await once(actor, "claim-a", { x: 1 }, async (run) => { seen.push(run.claimed); if (!run.claimed) await run.claimValues(5); return { status: 200, body: {} }; }, { resumable: true });
    expect(seen).toEqual([true]);
    expect(await counted(keyId)).toBe(before + 5);
  });

  it("(b) a stalled call that wakes after its taker claimed claims nothing and is told it lost", async () => {
    const { actor } = await setup();
    const keyId = Number(actor.key.id);
    const before = await counted(keyId);
    let wake!: () => void;
    const gate = new Promise<void>((r) => { wake = r; });
    const a = once(actor, "claim-b", { x: 1 }, async (run) => { await gate; await run.claimValues(5); return { status: 200, body: { a: true } }; }, { resumable: true });
    for (let i = 0; i < 100 && !(await db().from("api_idempotency").select("owner").eq("idempotency_key", "claim-b").maybeSingle()).data; i++) await new Promise((r) => setTimeout(r, 50));
    await stale("claim-b");
    const b = await once(actor, "claim-b", { x: 1 }, async (run) => { if (!run.claimed) await run.claimValues(5); return { status: 200, body: { b: true } }; }, { resumable: true });
    expect(b).toMatchObject({ status: 200, body: { b: true } });
    wake();
    expect(await a).toMatchObject({ conflict: "in_progress" });
    expect(await counted(keyId)).toBe(before + 5);
  });

  it("two parallel takers claim once", async () => {
    const { actor } = await setup();
    const keyId = Number(actor.key.id);
    const before = await counted(keyId);
    await db().from("api_idempotency").insert({ key_id: keyId, idempotency_key: "claim-c", body_hash: hashOf({ x: 1 }), owner: crypto.randomUUID(), progress_at: new Date(0).toISOString() });
    const take = () => once(actor, "claim-c", { x: 1 }, async (run) => { if (!run.claimed) await run.claimValues(5); return { status: 200, body: {} }; }, { resumable: true });
    const results = await Promise.all([take(), take()]);
    expect(results.filter((r) => "status" in r)).toHaveLength(1);
    expect(await counted(keyId)).toBe(before + 5);
  });
});

describe("a Feed batch that crashed half way", () => {
  it("is carried on, its dead claim released and only the rest claimed", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const m = await w.metric(sara, { submission_rule: "add" });
    const { id: feedId } = await createFeed(w.actor(sara), "CRM");
    await addFeedToMetric(w.actor(sara), m.id, feedId);
    const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: inDays(30) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    const items = [1, 2, 3, 4].map((n) => ({ metric: m.slug, value: n, period: ago(n) }));
    /** The Feed route's answer. */
    const route = (crashAfter?: number) => async (run: BatchRun) => {
      const already = Math.min(run.done.length, items.length);
      const left = items.length - already;
      const claim = await claimFeedBatch(feed, left);
      if (!claim.ok) return { status: 429, body: { busy: claim.reason }, keep: false, pause: run.resumed };
      await run.attachBatch(claim.batchId);
      try {
        let taken = 0;
        const results = await submitFeedObservations(feed, items, quiet(), { done: run.done as FeedItemResult[], alive: run.alive, record: async (r) => { await run.record(r); if (++taken === crashAfter) throw new Error("the process died"); } });
        return { status: 200, body: { results } };
      } finally {
        // As the route does, but a crash that kills the process never gets here: the claim stays open until a takeover.
        if (crashAfter === undefined) await finishFeedBatch(feed, claim.batchId, left);
      }
    };
    const open = async () => ((await db().from("feed_batches").select("id, items, taken, finished_at").eq("feed_id", feedId).order("id")).data ?? []);
    // The process dies: no finish, the batch stays open, and the Feed is busy for other batches.
    await expect(once(feed, "f-1", { items }, route(2), { resumable: true })).rejects.toThrow();
    expect((await open())[0]!.finished_at).toBeNull();
    expect((await claimFeedBatch(feed, 1)).ok).toBe(false);
    const retry = await once(feed, "f-1", { items }, route(), { resumable: true });
    expect("body" in retry && (retry.body as { results: unknown[] }).results).toHaveLength(4);
    expect(await total(m.id)).toBe(10);
    const batches = await open();
    // The dead batch counts the items it took (2), the taker claimed the other 2.
    expect(batches.map((b) => ({ items: b.items, taken: b.taken, done: b.finished_at !== null }))).toEqual([{ items: 4, taken: 2, done: true }, { items: 2, taken: 2, done: true }]);
  });
});
