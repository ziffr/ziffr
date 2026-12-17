import { describe, expect, it } from "vitest";
import { BodyTooLarge, readCappedBody } from "./capped-body";

const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request("http://x.test/", { method: "POST", body, headers, ...(body !== null && typeof body !== "string" ? { duplex: "half" } : {}) } as RequestInit);

describe("readCappedBody", () => {
  it("reads a body within the size", async () => {
    expect(new TextDecoder().decode(await readCappedBody(post("hello"), 10))).toBe("hello");
    expect((await readCappedBody(post(null), 10)).length).toBe(0);
  });
  it("refuses on the declared length before reading", async () => {
    let pulled = false;
    const body = new ReadableStream<Uint8Array>({ pull() { pulled = true; } }, { highWaterMark: 0 });
    await expect(readCappedBody(post(body, { "content-length": "11" }), 10)).rejects.toBeInstanceOf(BodyTooLarge);
    expect(pulled).toBe(false);
    await expect(readCappedBody(post("x", { "content-length": "abc" }), 10)).rejects.toBeInstanceOf(BodyTooLarge);
  });
  it("stops a stream that goes past the size with no or a false length", async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { sent += 4; c.enqueue(new Uint8Array(4)); if (sent > 4000) c.close(); } });
    await expect(readCappedBody(post(body, { "content-length": "3" }), 10)).rejects.toBeInstanceOf(BodyTooLarge);
    expect(sent).toBeLessThan(100);
  });
});
