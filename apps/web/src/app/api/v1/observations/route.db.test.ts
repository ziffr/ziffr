// POST /api/v1/observations over HTTP (spec 0077, ticket #1547; GLOSSARY: Access Key): the day's limit refuses a call
// whole, also between calls that run at the same time, what counts is counted once, and an Idempotency-Key stores an
// answer only when something happened. What each value does is proven in submit-several.db.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { VALUES_PER_DAY } from "@ziffr/core/api-submissions";
import { JANUARY, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { accessLogOf, logCalls, valuesCounted, workspace } from "@ziffr/core/test/db-fixtures";
import { ObservationBatchAnswer } from "../schemas";
import { POST } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
/** The first day of the month `n` months ago. */
const ago = (n: number) => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -n);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const m = await w.metric(ben, { submission_rule: "overwrite" }); await w.token(m.id, ben);
  const { id, secret } = await createAccessKey(w.actor(ben, "member"), { name: "Shop export", scopes: ["metrics:read", "values:submit"], expiresOn: inDays(30) });
  const post = (items: { value: number; period: string; metric?: string }[], headers: Record<string, string> = {}) => POST(new Request("http://ziffr.test/api/v1/observations", {
    method: "POST", body: JSON.stringify({ items: items.map((item) => ({ metric: m.slug, ...item })) }), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...headers },
  }), { params: Promise.resolve({}) });
  /** Leaves room for `room` more values in the key's day. */
  const leaveRoom = (room: number) => logCalls(id, 1, { method: "POST", status: 201, submitted: VALUES_PER_DAY - room });
  return { w, m, id, post, leaveRoom };
}

describe("POST /api/v1/observations", () => {
  it("refuses a call that would cross the day's limit whole, and keeps no answer for it", async () => {
    const { w, m, id, post, leaveRoom } = await setup();
    await leaveRoom(1);
    const refused = await post([{ value: 1, period: ago(1) }, { value: 2, period: ago(2) }], { "idempotency-key": "run-1" });
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await refused.json()).error.code).toBe("rate_limited");
    expect(await w.valueCount(m.id)).toBe(0);
    expect(await valuesCounted(id)).toBe(VALUES_PER_DAY - 1);
    // Another body under the same key is no conflict, as nothing was stored.
    expect((await post([{ value: 1, period: ago(1) }], { "idempotency-key": "run-1" })).status).toBe(200);
    expect(await valuesCounted(id)).toBe(VALUES_PER_DAY);
    expect((await post([{ value: 2, period: ago(2) }])).status).toBe(429);
    expect(await w.valueCount(m.id)).toBe(1);
  });

  it("holds the limit for calls that run at the same time", async () => {
    const { w, m, id, post, leaveRoom } = await setup();
    await leaveRoom(5);
    const answers = await Promise.all([1, 3, 5, 7].map((n) => post([{ value: n, period: ago(n) }, { value: n + 1, period: ago(n + 1) }])));
    expect(answers.map((a) => a.status).sort()).toEqual([200, 200, 429, 429]);
    expect(await w.valueCount(m.id)).toBe(4);
    expect(await valuesCounted(id)).toBe(VALUES_PER_DAY - 1);
  });

  it("counts each value taken or sent on as a Correction once, and no other", async () => {
    const { w, m, id, post } = await setup();
    await w.lock(m.id, ago(2));
    const res = await post([{ value: 1, period: ago(1) }, { value: 2, period: ago(2) }, { value: 3, period: ago(1), metric: "no-such-metric" }, { value: 4, period: "yesterday" }]);
    expect(res.status).toBe(200);
    expect((await res.json()).results.map((r: { status: string; code?: string }) => r.code ?? r.status)).toEqual(["recorded", "locked", "not_found", "unprocessable"]);
    expect(res.headers.get("x-ziffr-submitted")).toBeNull();
    expect(await valuesCounted(id)).toBe(2);
    // The Access Log holds the call, and the values are counted in its claim alone.
    expect((await accessLogOf(id)).map(({ status, submitted }) => ({ status, submitted }))).toEqual([{ status: 200, submitted: 0 }]);
  });

  it("stores no answer when nothing happened, so the same Idempotency-Key takes the next try", async () => {
    const { w, m, id, post } = await setup();
    const nothing = await post([{ value: 1, period: "yesterday" }], { "idempotency-key": "run-2" });
    expect(nothing.status).toBe(200);
    expect(await valuesCounted(id)).toBe(0);
    const named = await post([{ value: 1, period: ago(1) }], { "idempotency-key": "run-2" });
    expect(named.status).toBe(200);
    expect(named.headers.get("idempotent-replayed")).toBeNull();
    expect(await w.valueCount(m.id)).toBe(1);
    expect(await valuesCounted(id)).toBe(1);
  });

  it("replays a repeated Idempotency-Key without recording or counting again", async () => {
    const { w, m, id, post } = await setup();
    const items = [{ value: 1, period: ago(1) }, { value: 2, period: ago(2) }];
    const first = await (await post(items, { "idempotency-key": "run-3" })).json();
    const again = await post(items, { "idempotency-key": "run-3" });
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(await again.json()).toEqual(first);
    expect((await post(items.slice(1), { "idempotency-key": "run-3" })).status).toBe(409);
    expect(await w.valueCount(m.id)).toBe(2);
    expect(await valuesCounted(id)).toBe(2);
  });

  it("keeps the Idempotency-Key when values are written and the answer cannot be built", async () => {
    const { w, m, id, post } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ObservationBatchAnswer, "safeParse").mockReturnValueOnce({ success: false, error: new Error("no answer") } as never);
    const items = [{ value: 1, period: ago(1) }];
    expect((await post(items, { "idempotency-key": "run-4" })).status).toBe(500);
    const again = await post(items, { "idempotency-key": "run-4" });
    expect(again.status).toBe(500);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(await w.valueCount(m.id)).toBe(1);
    expect(await valuesCounted(id)).toBe(1);
  });
});
