// The SDK retries when Ziffr cannot be reached (ticket #2362), checked against an injected fetch and fake timers.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ziffr } from "./index";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const ok = () => json(200, { items: [], next: null });

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, "random").mockReturnValue(0); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function client(answers: Array<Response | Error>, options: { maxRetries?: number; maxRetryWait?: number } = {}) {
  const times: number[] = [];
  const fetch: typeof globalThis.fetch = async () => {
    times.push(Date.now());
    const a = answers.shift() ?? ok();
    if (a instanceof Error) throw a;
    return a;
  };
  return { ziffr: new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch, ...options }), times };
}
const gaps = (t: number[]) => t.slice(1).map((x, i) => x - t[i]!);
// `request` is private; the public calls all go through it.
/** The client's private request method, which the tests call to reach every verb with or without a key. */
type Raw = { request(method: string, path: string, query?: unknown, body?: unknown, idempotencyKey?: string): Promise<unknown> };
const call = (z: Ziffr) => (z as unknown as Raw).request("GET", "/metrics") as Promise<unknown>;

describe("retry when Ziffr cannot be reached", () => {
  it("retries a GET after a network error with waits of 1, 2, 4 seconds", async () => {
    const { ziffr, times } = client([new Error("down"), new Error("down"), new Error("down"), ok()]);
    const p = call(ziffr);
    await vi.runAllTimersAsync();
    await p;
    expect(gaps(times)).toEqual([1000, 2000, 4000]);
  });

  it.each([500, 502, 503, 504])("retries a GET after %i", async (status) => {
    const { ziffr, times } = client([json(status, { error: { code: "x", message: "x" } }), ok()]);
    const p = call(ziffr);
    await vi.runAllTimersAsync();
    await p;
    expect(gaps(times)).toEqual([1000]);
  });

  it("adds a little jitter", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { ziffr, times } = client([new Error("down"), json(503, {}), ok()]);
    const p = call(ziffr);
    await vi.runAllTimersAsync();
    await p;
    expect(gaps(times)).toEqual([1125, 2125]);
  });

  it("honours Retry-After on a 503 and gives up when it is longer than maxRetryWait", async () => {
    const { ziffr, times } = client([json(503, {}, { "retry-after": "3" }), ok()]);
    const p = call(ziffr);
    await vi.runAllTimersAsync();
    await p;
    expect(gaps(times)).toEqual([3000]);
    const long = client([json(503, {}, { "retry-after": "61" })]);
    await expect(call(long.ziffr)).rejects.toMatchObject({ status: 503 });
    expect(long.times).toHaveLength(1);
  });

  it("stops after maxRetries and throws the last error", async () => {
    const { ziffr, times } = client([new Error("a"), new Error("b"), new Error("c"), new Error("d")]);
    const p = call(ziffr).catch((e) => e);
    await vi.runAllTimersAsync();
    expect(await p).toMatchObject({ status: 0, code: "network" });
    expect(times).toHaveLength(4);
  });

  it("does not wait longer than maxRetryWait", async () => {
    const { ziffr, times } = client([new Error("a"), new Error("b")], { maxRetryWait: 1 });
    const p = call(ziffr).catch((e) => e);
    await vi.runAllTimersAsync();
    expect(await p).toMatchObject({ code: "network" });
    expect(times).toHaveLength(2);
  });

  it("retries a POST that carries an Idempotency-Key, with the same key", async () => {
    const keys: Array<string | undefined> = [];
    const answers: Array<Response | Error> = [new Error("down"), json(200, {})];
    const fetch: typeof globalThis.fetch = async (_u, init) => {
      keys.push((init?.headers as Record<string, string>)["idempotency-key"]);
      const a = answers.shift()!;
      if (a instanceof Error) throw a;
      return a;
    };
    const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch });
    const p = (ziffr as unknown as Raw).request("POST", "/x", undefined, { a: 1 }, "k1");
    await vi.runAllTimersAsync();
    await p;
    expect(keys).toEqual(["k1", "k1"]);
  });

  it("does not retry a POST without a key", async () => {
    const calls: string[] = [];
    const http: typeof globalThis.fetch = async () => { calls.push("http"); return json(503, {}); };
    await expect((new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch: http }) as unknown as Raw).request("POST", "/x", undefined, { a: 1 })).rejects.toMatchObject({ status: 503 });
    const net: typeof globalThis.fetch = async () => { calls.push("net"); throw new Error("down"); };
    await expect((new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", fetch: net }) as unknown as Raw).request("POST", "/x", undefined, { a: 1 })).rejects.toMatchObject({ code: "network" });
    expect(calls).toEqual(["http", "net"]);
  });

  it.each([400, 401, 403, 404, 409])("never retries %i", async (status) => {
    const { ziffr, times } = client([json(status, { error: { code: "x", message: "x" } })]);
    await expect(call(ziffr)).rejects.toMatchObject({ status });
    expect(times).toHaveLength(1);
  });
});

describe("a call whose first try is still running", () => {
  const running = () => json(409, { error: { code: "in_progress", message: "still running" } }, { "retry-after": "5" });
  const post = (z: Ziffr) => (z as unknown as Raw).request("POST", "/x", undefined, { a: 1 }, "key-1");

  it("is asked again with the same key until it is answered, past maxRetries", async () => {
    const { ziffr, times } = client([...Array.from({ length: 20 }, running), ok()]);
    const p = post(ziffr);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBeDefined();
    expect(times).toHaveLength(21);
    expect(gaps(times).every((g) => g === 5000)).toBe(true);
  });
  it("waits 10 seconds for a Retry-After that is no number, and still gives up after 10 minutes", async () => {
    const dated = () => json(409, { error: { code: "in_progress", message: "still running" } }, { "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" });
    const { ziffr, times } = client(Array.from({ length: 500 }, dated));
    const p = expect(post(ziffr)).rejects.toMatchObject({ code: "in_progress" });
    await vi.runAllTimersAsync();
    await p;
    expect(times).toHaveLength(61);
    expect(gaps(times).every((g) => g === 10_000)).toBe(true);
  });
  it("is given up after 10 minutes, and at once with maxRetries 0 or for another 409", async () => {
    const long = client(Array.from({ length: 500 }, running));
    const p = expect(post(long.ziffr)).rejects.toMatchObject({ status: 409, code: "in_progress" });
    await vi.runAllTimersAsync();
    await p;
    expect(long.times).toHaveLength(121);
    const off = client([running()], { maxRetries: 0 });
    await expect(post(off.ziffr)).rejects.toMatchObject({ code: "in_progress" });
    const other = client([json(409, { error: { code: "idempotency_conflict", message: "no" } })]);
    await expect(post(other.ziffr)).rejects.toMatchObject({ code: "idempotency_conflict" });
    expect(other.times).toHaveLength(1);
  });
});
