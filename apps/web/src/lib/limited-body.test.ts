// readLimited (spec 0023): a public endpoint never buffers a body whole before knowing its size.
import { describe, expect, it } from "vitest";
import { BodyTooSlow, readBytesLimited, readLimited } from "./limited-body";

/** A chunked body of `chunks` pieces of `size` bytes, without a Content-Length, that counts how much was pulled. */
function chunked(chunks: number, size: number) {
  const state = { pulled: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(c) { if (state.pulled >= chunks) return c.close(); state.pulled++; c.enqueue(new Uint8Array(size).fill(120)); },
    cancel() { state.cancelled = true; },
  });
  return { req: new Request("http://ziffr.test/mcp", { method: "POST", body, duplex: "half" } as RequestInit), state };
}

describe("readBytesLimited with a time limit", () => {
  it("cuts off a body that does not arrive in time, and never answers with a part of it", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(3)); }, cancel() { cancelled = true; } });
    const req = new Request("http://ziffr.test", { method: "POST", body, duplex: "half" } as RequestInit);
    await expect(readBytesLimited(req, 100, 20)).rejects.toThrow(BodyTooSlow);
    expect(cancelled).toBe(true);
    const whole = new Request("http://ziffr.test", { method: "POST", body: "abc" });
    expect((await readBytesLimited(whole, 100, 1000))?.byteLength).toBe(3);
  });
});

describe("readLimited", () => {
  it("reads a body within the limit, counting bytes rather than characters", async () => {
    expect(await readLimited(new Request("http://ziffr.test", { method: "POST", body: "{\"a\":1}" }), 100)).toBe("{\"a\":1}");
    // Four characters of two bytes each: eight bytes, over a limit of six.
    expect(await readLimited(new Request("http://ziffr.test", { method: "POST", body: "éééé" }), 6)).toBeNull();
    expect(await readLimited(new Request("http://ziffr.test", { method: "GET" }), 10)).toBe("");
  });
  it("refuses a declared length over the limit without reading", async () => {
    const { req, state } = chunked(10, 10);
    req.headers.set("content-length", "1000000");
    expect(await readLimited(req, 50)).toBeNull();
    expect(state.pulled).toBeLessThanOrEqual(1);
    const odd = chunked(1, 1).req;
    odd.headers.set("content-length", "12abc");
    expect(await readLimited(odd, 50)).toBeNull();
  });
  it("stops a chunked body as soon as it passes the limit", async () => {
    const { req, state } = chunked(1000, 1024);
    expect(await readLimited(req, 4096)).toBeNull();
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(10);
  });
});

describe("readBytesLimited with a pace", () => {
  const sending = (bytes: number, every: number, chunks: number) => {
    let sent = 0;
    const body = new ReadableStream({
      async pull(c) {
        await new Promise((r) => setTimeout(r, every));
        if (sent++ < chunks) c.enqueue(new Uint8Array(bytes));
        else c.close();
      },
    });
    return new Request("http://x/", { method: "POST", body, duplex: "half" } as RequestInit);
  };

  it("cuts off a sender that goes quiet, and one that trickles too slowly", async () => {
    await expect(readBytesLimited(sending(10, 500, 2), 100, { total: 5000, idle: 40 })).rejects.toThrow(BodyTooSlow);
    await expect(readBytesLimited(sending(1, 10, 80), 100, { total: 5000, idle: 1000, grace: 60, bytesPerSecond: 10_000 })).rejects.toThrow(BodyTooSlow);
  });

  it("lets a sender through that keeps the pace", async () => {
    const all = await readBytesLimited(sending(1000, 10, 10), 20_000, { total: 5000, idle: 1000, grace: 60, bytesPerSecond: 10_000 });
    expect(all?.byteLength).toBe(10_000);
  });
});
