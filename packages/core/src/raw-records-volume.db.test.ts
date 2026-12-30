// The volume run, the speed budgets and the query plans of Raw Records (spec 0110 ticket 10, "How we prove it" 5 and 7; GLOSSARY: Raw Record,
// Period Figure, In-period Aggregation, Feed). 30,000 values in one monthly period (1,000 a day), against the real database. The values are put
// into the table directly (30,000 writes take too long for every change); ZIFFR_VOLUME=<n> also makes n real writes and logs the numbers the spec
// records. The budgets are generous: they are there to catch a change of order (a read per value, a scan of the table), not to time a machine.
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { figureOf, type InPeriodAggregation } from "./period-aggregation";
import { foldWhole, liveRawOf, rollUpAtLock } from "./raw-roll-up";
import { written } from "./record-value";
import { reserveIds } from "./sealed-columns";
import { submissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { activateWorkspaceKeys, addWorkspaceKeyVersion, forgetWorkspaceKey, sealedVersion, workspaceCipher } from "./workspace-keys";

const VOLUME = 30_000;
const RUN = Number(process.env.ZIFFR_VOLUME) || 0;
// The volume run sends more in a day than the daily limits let one person and one Workspace send; only this process is lifted.
if (RUN) process.env.ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY = process.env.ZIFFR_LIMIT_VALUES_PER_WORKSPACE_PER_DAY = "1000000";
const SEALING = Boolean(process.env.ZIFFR_SECRETS_KEY);
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

/** The database itself, for what the API does not say (table size, how often a table was scanned): a local Supabase serves it one port above the API. */
function sql(query: string, input?: string): string {
  const url = process.env.ZIFFR_DB_URL ?? `postgresql://postgres:postgres@127.0.0.1:${Number(new URL(process.env.SUPABASE_URL!).port) + 1}/postgres?sslmode=disable`;
  return execFileSync("psql", [url, "-tAXq", "-v", "ON_ERROR_STOP=1", ...(input === undefined ? ["-c", query] : [])], { encoding: "utf8", input: input === undefined ? undefined : `${query}\n${input}\\.\n`, maxBuffer: 1 << 24 }).trim();
}

async function setup(name = "Volume") {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  return { w, owner, ann, actor: w.actor(ann, "member") };
}
type Setup = Awaited<ReturnType<typeof setup>>;
async function metricOf(s: Setup, kind: InPeriodAggregation, over: Record<string, unknown> = {}) {
  const m = await s.w.metric(s.owner, { submission_rule: "overwrite" });
  await s.w.token(m.id, s.ann); await s.w.share(m.id, s.ann);
  expect((await db().from("metrics").update({ in_period_aggregation: kind, ...over }).eq("id", m.id)).error).toBeNull();
  return m;
}
const submit = async (s: Setup, slug: string, value: number) => expect((await submitObservation(s.actor, slug, { value, period })).ok).toBe(true);
/** Whole numbers, so that sums are exact and every figure can be compared to the last digit. */
const valueAt = (i: number) => ((i * 7919) % 1000) - 200;
/** Puts `n` live Raw Records beside the period's value, as `n` readings of that period would leave them without a fold. */
async function seed(s: Setup, metricId: number, n: number): Promise<number[]> {
  const values = Array.from({ length: n }, (_, i) => valueAt(i));
  const cipher = await workspaceCipher(s.w.id);
  // Copied into the table: the ids are reserved first, as every write does, because a sealed value is bound to its row's id.
  const rows: string[] = [];
  for (let at = 0; at < n; at += 1000) {
    const ids = await reserveIds("raw_records", Math.min(1000, n - at));
    ids.forEach((id, i) => {
      const v = written(cipher, "raw_records", id, values[at + i]);
      rows.push([id, s.w.id, metricId, period, v.value ?? "", v.value_sealed ?? "", "api"].join("\t"));
    });
  }
  // Text format: an empty number is written as the null marker.
  sql("copy raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, source) from stdin with (null '');", rows.map((r) => r + "\n").join(""));
  // The period's figure is made to match, as each of those writes would have left it: a figure its Raw Records do not make is not trusted.
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("id", { ascending: false }).limit(1).single();
  const [had] = await opened("observations", s.w.id, [data!]);
  const total = figureOf("sum", [Number(had.value), ...values]);
  expect((await db().from("observations").update(written(cipher, "observations", data!.id as number, total!)).eq("id", data!.id)).error).toBeNull();
  return values;
}
const live = async (metricId: number) => (await db().from("raw_records").select("id", { count: "exact", head: true }).eq("metric_id", metricId).eq("period_start", period).eq("state", "live")).count;
async function figure(s: Setup, metricId: number): Promise<number> {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  return Number((await opened("observations", s.w.id, data ?? []))[0].value);
}
async function timed<T>(what: string, budgetMs: number | null, work: () => Promise<T>): Promise<T> {
  const heap = process.memoryUsage().heapUsed;
  const started = performance.now();
  const out = await work();
  const ms = performance.now() - started;
  console.info(`[volume] ${what}: ${Math.round(ms)} ms, heap +${Math.round((process.memoryUsage().heapUsed - heap) / 1e6)} MB, rss ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
  if (budgetMs !== null) expect(ms, what).toBeLessThan(budgetMs);
  return out;
}

describe("30,000 values in one period", () => {
  it("keeps the model's figure before, during and after the fold and after the roll-up", { timeout: 300_000 }, async () => {
    const s = await setup();
    const m = await metricOf(s, "sum");
    await submit(s, m.slug, 1);
    const sent = [1, ...(await seed(s, m.id, VOLUME - 1))];
    expect(await live(m.id)).toBe(VOLUME);
    const before = await timed(`read and open ${VOLUME} values`, 30_000, () => liveRawOf(s.w.id, m.id, period));
    expect(figureOf("sum", before.values)).toBe(figureOf("sum", sent));

    // The write that finds them over K folds them all in its own transaction.
    await timed(`a write that reads ${VOLUME} values and folds them`, 30_000, () => submit(s, m.slug, 5));
    sent.push(5);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
    expect(await live(m.id)).toBe(300 + 8);

    await timed("a write on a folded period (K = 300)", 5_000, () => submit(s, m.slug, 9));
    sent.push(9);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
    expect(await live(m.id)).toBe(300 + 8);

    await s.w.lock(m.id, period);
    await timed("the roll-up at the Lock", 15_000, () => rollUpAtLock(m.id, period));
    // What is left of a rolled-up period is its summary alone.
    expect(await live(m.id)).toBe(8);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
  });

  it("takes a value into a period that holds a Feed's set, which is never folded, and reads all of it", { timeout: 300_000 }, async () => {
    const s = await setup();
    const m = await metricOf(s, "sum");
    const { id: feedId } = await createFeed(s.w.actor(s.owner), "State", "state");
    await addFeedToMetric(s.w.actor(s.owner), m.id, feedId);
    const { secret } = await createFeedKey(s.w.actor(s.owner), feedId, { name: "k", expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    const items = (n: number) => Array.from({ length: 10_000 }, (_, i) => ({ metric: m.slug, period, value: i < n ? 2 : 1 }));
    const first = await timed("a 10,000-item State call", 30_000, () => submitFeedObservations(feed, items(0), submissionEffects));
    expect(first[0].status).toBe("recorded");
    expect(await figure(s, m.id)).toBe(10_000);
    const sent = [10_000, ...(await seed(s, m.id, VOLUME))];
    // A person's value and the Feed's changed set both read every row of the period.
    await timed(`a write beside a set and ${VOLUME} values`, 30_000, () => submit(s, m.slug, 5));
    sent.push(5);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
    const again = await timed(`a changed 10,000-item State call beside ${VOLUME} values`, 30_000, () => submitFeedObservations(feed, items(3), submissionEffects));
    expect(again[0].status).toBe("recorded");
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent)! + 3);
  });

  it("recomputes a period of K = 300 values within its budget, and no query of the write, fold or Feed replace scans the table", { timeout: 300_000 }, async () => {
    const s = await setup();
    // Enough rows of another Workspace that reading the whole table would be the wrong plan. (Where one Workspace is nearly
    // the whole table, Postgres rightly reads the table to count its rows for the allowance.)
    const other = await setup("Volume other");
    const bulk = await metricOf(other, "sum");
    await submit(other, bulk.slug, 1);
    await seed(other, bulk.id, VOLUME);
    const m = await metricOf(s, "sum");
    await submit(s, m.slug, 1);
    const sent = [1, ...(await seed(s, m.id, 299))];
    const fed = await metricOf(s, "sum");
    const { id: feedId } = await createFeed(s.w.actor(s.owner), "State", "state");
    await addFeedToMetric(s.w.actor(s.owner), fed.id, feedId);
    const { secret } = await createFeedKey(s.w.actor(s.owner), feedId, { name: "k", expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    sql("analyze raw_records");

    // What the database counted for the table, after the API's idle connections had time to report.
    const scans = async () => {
      await new Promise((r) => setTimeout(r, 12_000));
      const [seq, idx] = sql("select pg_stat_force_next_flush(); select seq_scan || ',' || idx_scan from pg_stat_user_tables where relname = 'raw_records'").split("\n").pop()!.split(",").map(Number);
      return { seq, idx };
    };
    const was = await scans();
    await timed("a write on a period of 300 values (folds)", 5_000, () => submit(s, m.slug, 5));
    sent.push(5);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
    await submit(s, fed.slug, 4);
    for (const value of [2, 3]) expect((await submitFeedObservations(feed, [{ metric: fed.slug, period, value }], submissionEffects))[0].status).toBe("recorded");
    expect(await foldWhole(s.w.id, m.id, period, false)).toBe(true);
    await s.w.lock(m.id, period);
    await rollUpAtLock(m.id, period);
    const now = await scans();
    expect(now.idx, "the counters moved, so they are read").toBeGreaterThan(was.idx);
    expect(now.seq - was.seq, "sequential scans of raw_records").toBe(0);
  });
});

describe.skipIf(!SEALING)("a sealed Workspace's keys and the fold", () => {
  it("refuses to fold or write without the key and leaves every row as it was", { timeout: 120_000 }, async () => {
    const s = await setup("Volume keys");
    const m = await metricOf(s, "sum");
    await submit(s, m.slug, 1);
    await seed(s, m.id, 400);
    const stored = async () => (await db().from("raw_records").select("id, value, value_sealed, state, summary_part").eq("metric_id", m.id).order("id")).data;
    const was = await stored();
    // The key is gone (destroyed, or its row removed): the Workspace stays marked as keyed, so no new key is made in its place.
    expect((await db().from("workspace_keys").delete().eq("workspace_id", s.w.id)).error).toBeNull();
    forgetWorkspaceKey(s.w.id);
    await expect(foldWhole(s.w.id, m.id, period, false)).rejects.toThrow("key is gone");
    await expect(submitObservation(s.actor, m.slug, { value: 2, period })).rejects.toThrow("key is gone");
    expect(await stored()).toEqual(was);
  });

  it("folds values sealed under both key versions while the key changes", { timeout: 120_000 }, async () => {
    const s = await setup("Volume rotation");
    const m = await metricOf(s, "sum");
    await submit(s, m.slug, 1);
    const sent = [1, ...(await seed(s, m.id, 400))];
    expect(await addWorkspaceKeyVersion(s.w.id)).toBe(2);
    expect((await db().from("workspace_keys").update({ pending_until: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", s.w.id).eq("version", 2)).error).toBeNull();
    // The new version takes over while the write that folds is on its way.
    await Promise.all([submit(s, m.slug, 5), activateWorkspaceKeys(s.w.id)]);
    forgetWorkspaceKey(s.w.id);
    await submit(s, m.slug, 7);
    sent.push(5, 7);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
    const { data } = await db().from("raw_records").select("value_sealed").eq("metric_id", m.id).eq("state", "live");
    expect(new Set((data ?? []).map((r) => sealedVersion(r.value_sealed)))).toEqual(new Set([1, 2]));
    expect(await foldWhole(s.w.id, m.id, period, false)).toBe(true);
    expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
  });
});

// The run the spec records: n real writes into one monthly period, then the size of a stored record.
describe.skipIf(!RUN)(`${RUN} real writes into one period`, () => {
  it("keeps the figure, the rows bounded and the time of a write flat", { timeout: 850_000 }, async () => {
    const s = await setup("Volume run");
    const m = await metricOf(s, "sum");
    const sent: number[] = [];
    const step = Math.max(1, Math.floor(RUN / 10));
    let mark = performance.now();
    let most = 0;
    for (let i = 0; i < RUN; i++) {
      await submit(s, m.slug, valueAt(i));
      sent.push(valueAt(i));
      if ((i + 1) % step === 0) {
        const rows = (await live(m.id))!;
        most = Math.max(most, rows);
        console.info(`[volume] ${i + 1} writes: ${((performance.now() - mark) / step).toFixed(1)} ms a write, ${rows} live rows, rss ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
        expect(await figure(s, m.id)).toBe(figureOf("sum", sent));
        mark = performance.now();
      }
    }
    expect(most).toBeLessThanOrEqual(2 * 300 + 8);
    const history = (await db().from("observation_history").select("id", { count: "exact", head: true }).eq("metric_id", m.id)).count;
    const all = (await db().from("raw_records").select("id", { count: "exact", head: true }).eq("metric_id", m.id)).count;
    console.info(`[volume] rows stored: ${all} Raw Records, ${history} history entries`);
    // Table and indexes, per row: these rows copied into an empty table of the same shape, so that dead rows and other Workspaces do not count.
    const big = await metricOf(s, "sum");
    await submit(s, big.slug, 1);
    await seed(s, big.id, VOLUME);
    const bytes = sql(`create temp table size_probe (like raw_records including all); insert into size_probe overriding system value select * from raw_records where metric_id = ${big.id}; select round(pg_total_relation_size('size_probe')::numeric / count(*)) from size_probe`);
    console.info(`[volume] bytes per Raw Record with indexes: ${bytes.split("\n").at(-1)}`);
  });
});
