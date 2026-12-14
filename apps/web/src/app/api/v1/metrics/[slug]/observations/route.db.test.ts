// POST /api/v1/metrics/{slug}/observations over HTTP (spec 0002, ticket #49): status codes, the error shape,
// Idempotency-Key and what lands in the Access Log. The rules themselves are proven in api-submissions.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { setRawAllowance } from "@ziffr/core/raw-allowance";
import { accessLogOf, changeRows, installationAdmin, workspace } from "@ziffr/core/test/db-fixtures";
import { POST } from "./route";
import { JANUARY, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup(scopes: ("metrics:read" | "values:submit")[] = ["metrics:read", "values:submit"]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const m = await w.metric(ben, { submission_rule: "add" }); await w.token(m.id, ben);
  const { id, secret } = await createAccessKey(w.actor(ben, "member"), { name: "Shop export", scopes, expiresOn: inDays(30) });
  const post = (body: unknown, headers: Record<string, string> = {}) => POST(new Request(`http://ziffr.test/api/v1/metrics/${m.slug}/observations`, {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...headers },
  }), { params: Promise.resolve({ slug: m.slug }) });
  return { w, ben, m, id, post };
}

describe("POST /api/v1/metrics/{slug}/observations", () => {
  it("does not keep a refusal by the allowance under the Idempotency-Key: after it is raised, the same key is taken", async () => {
    const { w, post } = await setup();
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    await setRawAllowance(admin.actor, w.id, 10);
    for (let i = 0; i < 10; i++) expect((await post({ value: 1, period: shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -i - 1) })).status).toBe(201);
    const late = { value: 3, period: shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -11) };
    const refused = await post(late, { "idempotency-key": "feed-1" });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe("raw_allowance");
    await setRawAllowance(admin.actor, w.id, 20);
    const retry = await post(late, { "idempotency-key": "feed-1" });
    expect(retry.status).toBe(201);
  });

  it("answers 201 with the outcome, logs the submitted value, and replays a repeated Idempotency-Key", async () => {
    const { id, post } = await setup();
    const res = await post({ value: 5 }, { "idempotency-key": "run-1" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ status: "recorded", period: periodStart(new Date(), "month", JANUARY), value: 5, detail: expect.any(String) });
    expect(res.headers.get("x-ziffr-submitted")).toBeNull();
    const again = await post({ value: 5 }, { "idempotency-key": "run-1" });
    expect(again.status).toBe(201);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect((await again.json()).value).toBe(5);
    const conflict = await post({ value: 6 }, { "idempotency-key": "run-1" });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe("idempotency_conflict");
    // Without the key the rule adds: 5 + 7.
    expect((await (await post({ value: 7 })).json()).value).toBe(12);
    expect((await accessLogOf(id)).map(({ status, submitted }) => ({ status, submitted }))).toEqual([{ status: 201, submitted: 1 }, { status: 201, submitted: 0 }, { status: 409, submitted: 0 }, { status: 201, submitted: 1 }]);
  });
  it("answers 422 locked for a locked period, 400 for a bad body and 403 without the scope", async () => {
    const { w, m, post } = await setup();
    await w.lock(m.id, periodStart(new Date(), "month", JANUARY));
    const locked = await post({ value: 1 });
    expect(locked.status).toBe(422);
    expect((await locked.json()).error.code).toBe("locked");
    for (const bad of ["not json", { value: "12" }, { value: 1, extra: true }, { value: 1, period: "May" }]) expect((await post(bad)).status).toBe(400);
    expect((await post({ value: 1 }, { "idempotency-key": "x".repeat(201) })).status).toBe(400);
    expect((await (await setup(["metrics:read"])).post({ value: 1 })).status).toBe(403);
  });
  it("answers 422 which_period only when asked to, and answers the retry under the same Idempotency-Key afresh", async () => {
    const { w, ben, m, post } = await setup();
    const close = await saveWorkflow(w.actor(await w.person("owner")), null, "Close", { dueWorkingDays: 30, steps: [{ type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(ben, "member"), m.id, close);
    await changeRows("metrics", { id: m.id }, { created_at: new Date(Date.now() - 100 * 86_400_000).toISOString() });
    const running = periodStart(new Date(), "month", JANUARY);
    const ended = shiftPeriod(running, "month", -1);
    const asked = await post({ value: 5, ask_which_period: true }, { "idempotency-key": "run-2" });
    expect(asked.status).toBe(422);
    expect(await asked.json()).toMatchObject({ error: { code: "which_period", message: expect.stringContaining(ended) } });
    const named = await post({ value: 5, period: ended }, { "idempotency-key": "run-2" });
    expect(named.status).toBe(201);
    expect(await named.json()).toMatchObject({ status: "recorded", period: ended });
    // With the period that ended filled, nothing is missing any more.
    expect(await (await post({ value: 6 })).json()).not.toHaveProperty("missing_period");
  });
});
