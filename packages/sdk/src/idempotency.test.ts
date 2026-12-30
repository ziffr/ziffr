// The SDK's Idempotency status call and the two kinds of 409 (ticket #2370), checked against a recording fetch.
import { describe, expect, it } from "vitest";
import { Ziffr, ZiffrError } from "./index";

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("idempotency.status", () => {
  it("asks /idempotency/{key} with the key percent-encoded and returns the status", async () => {
    const paths: string[] = [];
    const fetch: typeof globalThis.fetch = async (input) => {
      paths.push(new URL(String(input)).pathname);
      return reply(200, { state: "running", items_total: 50, items_done: 34, results: [], updated_at: "2026-12-09T10:00:00.000Z" });
    };
    const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch });
    const status = await ziffr.idempotency.status("crm/2026-12-09");
    expect(status).toMatchObject({ state: "running", items_total: 50, items_done: 34 });
    expect(paths).toEqual(["/api/v1/idempotency/crm%2F2026-12-09"]);
  });

  it("throws not_found for a key it does not know", async () => {
    const fetch: typeof globalThis.fetch = async () => reply(404, { error: { code: "not_found", message: "Not found." } });
    const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch });
    await expect(ziffr.idempotency.status("nope")).rejects.toMatchObject({ status: 404, code: "not_found" });
  });
});

describe("409 codes", () => {
  it("keep in_progress (with its Retry-After) apart from idempotency_conflict, and neither is retried with maxRetries 0", async () => {
    let calls = 0;
    const fetch: typeof globalThis.fetch = async () => {
      calls += 1;
      return calls === 1 ? reply(409, { error: { code: "in_progress", message: "running", items_done: 3 } }, { "retry-after": "5" }) : reply(409, { error: { code: "idempotency_conflict", message: "other body" } });
    };
    const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch, maxRetries: 0 });
    const first = await ziffr.observations.submit("sales", { value: 1 }, { idempotencyKey: "k" }).catch((e: ZiffrError) => e);
    expect(first).toMatchObject({ status: 409, code: "in_progress", retryAfter: 5 });
    const second = await ziffr.observations.submit("sales", { value: 2 }, { idempotencyKey: "k" }).catch((e: ZiffrError) => e);
    expect(second).toMatchObject({ status: 409, code: "idempotency_conflict", retryAfter: null });
    expect(calls).toBe(2);
  });
});
