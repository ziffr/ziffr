// The Feed endpoints over HTTP (spec 0012, ticket #160): per-item results, the body limit, which keys may call
// which endpoints, Idempotency-Key, the day's limit and what lands in the Access Log. The rules themselves are proven
// in feeds.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { addFeedToMetric, createFeed, createFeedKey, FEED_VALUES_PER_DAY } from "@ziffr/core/feeds";
import { accessLogOf, feedBatch, workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "./route";
import { GET } from "../route";
import { GET as listMetrics } from "../../metrics/route";
import { JANUARY, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { setYearStart } from "@ziffr/core/fiscal-year";
import { updateMetricDetails } from "@ziffr/core/metrics";
import { setRawAllowance } from "@ziffr/core/raw-allowance";
import { installationAdmin } from "@ziffr/core/test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const call = (secret: string, body: unknown, headers: Record<string, string> = {}) => POST(new Request("http://ziffr.test/api/v1/feed/observations", {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...headers },
}), {} as never);
const monthsAgo = (n: number) => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -n);
const get = (secret: string, path = "/api/v1/feed") => new Request(`http://ziffr.test${path}`, { headers: { authorization: `Bearer ${secret}` } });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const m = await w.metric(sara, { name: "Pipeline", submission_rule: "reject" });
  const { id: feedId } = await createFeed(w.actor(sara), "CRM");
  await addFeedToMetric(w.actor(sara), m.id, feedId);
  const { id, secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: inDays(30) });
  return { w, sara, m, id, secret, feedId };
}

describe("POST /api/v1/feed/observations", () => {
  it("takes an optional note per item, answers whether it was kept, and refuses a note that is not text (400)", async () => {
    const { m, secret } = await setup();
    const res = await call(secret, { items: [{ metric: m.slug, value: 5, note: "Approximate: filed 3 days late" }, { metric: m.slug, period: monthsAgo(1), value: 6, note: "x".repeat(1001) }, { metric: m.slug, period: monthsAgo(2), value: 7 }] });
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results[0]).toMatchObject({ status: "recorded", note: { saved: true } });
    expect(results[1]).toMatchObject({ status: "recorded", note: { saved: false, reason: expect.any(String) } });
    expect(results[2].note).toBeUndefined();
    expect((await call(secret, { items: [{ metric: m.slug, value: 5, note: 12 }] })).status).toBe(400);
    expect((await call(secret, { items: [{ metric: m.slug, value: 5, note: "x".repeat(4001) }] })).status).toBe(400);
  });

  it("answers 200 with a result per item in order, logs the values taken, and replays a repeated Idempotency-Key", async () => {
    const { m, id, secret } = await setup();
    const items = [{ metric: m.slug, value: 5 }, { metric: m.slug, value: 6 }, { metric: "not-mine", value: 1 }];
    const res = await call(secret, { items }, { "idempotency-key": "run-1" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [
      { metric: m.slug, period: periodStart(new Date(), "month", JANUARY), status: "recorded", imported: false, detail: "Recorded." },
      { metric: m.slug, period: periodStart(new Date(), "month", JANUARY), status: "refused", code: "duplicate", detail: expect.any(String) },
      { metric: "not-mine", period: null, status: "refused", code: "not_found", detail: expect.any(String) },
    ] });
    const again = await call(secret, { items }, { "idempotency-key": "run-1" });
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect((await call(secret, { items: items.slice(1) }, { "idempotency-key": "run-1" })).status).toBe(409);
    expect((await accessLogOf(id)).map(({ status, submitted }) => ({ status, submitted }))).toEqual([{ status: 200, submitted: 1 }, { status: 200, submitted: 0 }, { status: 409, submitted: 0 }]);
  });
  it("does not keep a batch the Raw Record allowance refused whole: the same Idempotency-Key works once it is raised", async () => {
    const { w, m, secret } = await setup();
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    // The smallest legal allowance is 10: fill it with ten Periods, then the eleventh is refused.
    await setRawAllowance(admin.actor, w.id, 10);
    const fill = await call(secret, { items: Array.from({ length: 10 }, (_, i) => ({ metric: m.slug, value: 1, period: monthsAgo(i + 3) })) });
    expect((await fill.json()).results.map((r: { status: string }) => r.status)).toEqual(Array(10).fill("recorded"));
    const items = [{ metric: m.slug, value: 5, period: monthsAgo(1) }];
    const refused = await call(secret, { items }, { "idempotency-key": "allow-1" });
    expect(refused.status).toBe(200);
    expect((await refused.json()).results[0]).toMatchObject({ status: "refused", code: "raw_allowance" });
    await setRawAllowance(admin.actor, w.id, 100);
    const again = await call(secret, { items }, { "idempotency-key": "allow-1" });
    expect(again.headers.get("idempotent-replayed")).toBeNull();
    expect((await again.json()).results[0]).toMatchObject({ status: "recorded" });
  });
  it("keeps the key of a mixed batch (one recorded, one refused by the allowance), so it is never recorded twice", async () => {
    const { w, m, secret } = await setup();
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    await setRawAllowance(admin.actor, w.id, 10);
    const fill = await call(secret, { items: Array.from({ length: 9 }, (_, i) => ({ metric: m.slug, value: 1, period: monthsAgo(i + 3) })) });
    expect((await fill.json()).results.map((r: { status: string }) => r.status)).toEqual(Array(9).fill("recorded"));
    const items = [{ metric: m.slug, value: 5, period: monthsAgo(1) }, { metric: m.slug, value: 6, period: monthsAgo(2) }];
    const first = await call(secret, { items }, { "idempotency-key": "allow-2" });
    const results = (await first.json()).results;
    expect(results.map((r: { status: string }) => r.status)).toEqual(["recorded", "refused"]);
    expect(results[1].code).toBe("raw_allowance");
    expect((await call(secret, { items }, { "idempotency-key": "allow-2" })).headers.get("idempotent-replayed")).toBe("true");
  });
  it("answers 400 for a bad or oversized body", async () => {
    const { m, secret } = await setup();
    for (const bad of ["not json", { items: [] }, { items: [{ metric: m.slug, value: "1" }] }, { items: [{ metric: m.slug, value: 1, extra: 1 }] }, { items: [{ metric: m.slug, value: 1, period: "May" }] }])
      expect((await call(secret, bad)).status).toBe(400);
    expect((await call(secret, { items: Array.from({ length: 501 }, () => ({ metric: m.slug, value: 1 })) })).status).toBe(400); // an events Feed: the route refuses above 500
    const huge = { items: [{ metric: m.slug, value: 1, breakdown: Array.from({ length: 500 }, (_, i) => ({ label: `${"x".repeat(190)}${i}`, value: i })) }], pad: "x".repeat(4_200_000) };
    const res = await call(secret, huge);
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/larger than 4 MB/);
  });
  it("answers 429 with Retry-After when the batch would cross the Feed's day, and records nothing", async () => {
    const { m, feedId, secret } = await setup();
    for (let n = 0; n < FEED_VALUES_PER_DAY - 1; n += 500) await feedBatch(feedId, Math.min(500, FEED_VALUES_PER_DAY - 1 - n));
    const res = await call(secret, { items: [{ metric: m.slug, value: 1 }, { metric: m.slug, value: 2, period: "2026-01-01" }] });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("counts every claimed item towards the day, refused or locked ones too", async () => {
    const { m, feedId, secret } = await setup();
    for (let n = 0; n < FEED_VALUES_PER_DAY - 3; n += 500) await feedBatch(feedId, Math.min(500, FEED_VALUES_PER_DAY - 3 - n));
    // Both refused (a Metric the Feed does not feed), and still counted: 2 of the 3 left are gone.
    expect((await call(secret, { items: [{ metric: "not-mine", value: 1 }, { metric: "not-mine-either", value: 1 }] })).status).toBe(200);
    expect((await call(secret, { items: [{ metric: m.slug, value: 1 }, { metric: m.slug, value: 2, period: "2026-01-01" }] })).status).toBe(429);
  });
  it("answers 429 while another batch of the Feed is still running", async () => {
    const { m, feedId, secret } = await setup();
    await feedBatch(feedId, 1, { taken: null, finished: false });
    const res = await call(secret, { items: [{ metric: m.slug, value: 1 }] });
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toMatch(/still running/);
  });
  it("refuses a person's key with 403, and a Feed Key on people's endpoints with 403", async () => {
    const { w, sara, secret } = await setup();
    const { secret: personal } = await createAccessKey(w.actor(sara), { name: "Mine", scopes: ["metrics:read", "values:submit"], expiresOn: inDays(5) });
    expect((await call(personal, { items: [{ metric: "x", value: 1 }] })).status).toBe(403);
    expect((await GET(get(personal), {} as never)).status).toBe(403);
    const res = await listMetrics(get(secret, "/api/v1/metrics"), {} as never);
    expect(res.status).toBe(403);
    expect((await res.json()).error.message).toMatch(/Feed Key/);
  });
});

describe("GET /api/v1/feed", () => {
  it("names the Feed and its Metrics with the periods that have a value", async () => {
    const { w, sara, m, secret } = await setup();
    // A value no slug can contain (slugs are hex, without a point): the value itself must never be in the answer.
    await w.value(m.id, "2026-01-01", 1234.5, sara);
    const res = await GET(get(secret), {} as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ name: "CRM", update_mode: "events", year_start_month: 1, metrics: { items: [expect.objectContaining({ slug: m.slug, name: "Pipeline", period: "month", filled: ["2026-01-01"] })], next: null } });
    expect(JSON.stringify(body)).not.toContain("1234.5");
  });
  it("sends one value per quarter for a quarterly Metric, of the workspace's fiscal year", async () => {
    const { w, sara, m, secret } = await setup();
    await setYearStart(w.actor(sara), 4);
    await updateMetricDetails(w.actor(sara), m.id, { period: "quarter" });
    const body = await (await GET(get(secret), {} as never)).json();
    expect(body).toMatchObject({ year_start_month: 4, metrics: { items: [{ slug: m.slug, period: "quarter", current: periodStart(new Date(), "quarter", 4) }] } });
    const answer = await (await call(secret, { items: [{ metric: m.slug, period: "2026-07-01", value: 12 }, { metric: m.slug, period: "2026-08-01", value: 13 }] })).json();
    expect(answer.results).toEqual([
      expect.objectContaining({ period: "2026-07-01", status: "recorded" }),
      expect.objectContaining({ period: "2026-08-01", status: "refused", code: "period" }),
    ]);
  });
});

describe("a State Feed's call over 500 items (spec 0110: up to 20,000)", () => {
  async function stateSetup() {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Deals", submission_rule: "overwrite", in_period_aggregation: "sum" });
    const { id: feedId } = await createFeed(w.actor(sara), "CRM", "state");
    await addFeedToMetric(w.actor(sara), m.id, feedId);
    const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: inDays(30) });
    return { m, secret };
  }

  it("is taken whole, with and without an Idempotency-Key, and replays", { timeout: 120_000 }, async () => {
    const { m, secret } = await stateSetup();
    const items = [...Array.from({ length: 1500 }, () => ({ metric: m.slug, value: 1 })), ...Array.from({ length: 700 }, () => ({ metric: m.slug, period: monthsAgo(1), value: 2 }))];
    const res = await call(secret, { items }, { "idempotency-key": "big-1" });
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(2200);
    expect(new Set(results.map((r: { status: string }) => r.status))).toEqual(new Set(["recorded"]));
    const again = await call(secret, { items }, { "idempotency-key": "big-1" });
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect((await again.json()).results).toHaveLength(2200);
    const plain = await call(secret, { items });
    expect((await plain.json()).results.every((r: { status: string }) => r.status === "unchanged")).toBe(true);
  });

  it("over 2,000 sets is a 400 that says so, and takes nothing", async () => {
    const { secret } = await stateSetup();
    const res = await call(secret, { items: Array.from({ length: 2001 }, (_, i) => ({ metric: `nope-${i}`, value: 1 })) }, { "idempotency-key": "sets-1" });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain("at most 2000 sets");
    expect(res.headers.get("x-ziffr-submitted")).toBeNull();
  });

  it("over 20,000 items is a 400 that names the field, and over the day's limit a 429 that says so", async () => {
    const { m, secret } = await stateSetup();
    const many = (n: number) => ({ items: Array.from({ length: n }, () => ({ metric: m.slug, value: 1 })) });
    const tooBig = await call(secret, many(20_001));
    expect(tooBig.status).toBe(400);
    expect((await tooBig.json()).error.message).toContain("items");
    const overDay = await call(secret, many(FEED_VALUES_PER_DAY + 1));
    expect(overDay.status).toBe(429);
    expect((await overDay.json()).error.message).toContain(String(FEED_VALUES_PER_DAY));
  });
});
