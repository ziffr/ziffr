// jsonBody (spec 0023): API request bodies are read with a byte limit, never buffered whole first.
import { describe, expect, it } from "vitest";
import { jsonBody } from "./api";

const H = { "content-type": "application/json" };

describe("jsonBody", () => {
  it("reads a body under the limit", async () => {
    expect(await jsonBody(new Request("http://ziffr.test", { method: "POST", headers: H, body: "{\"a\":1}" }), 100)).toEqual({ a: 1 });
  });

  it("counts bytes, so multi-byte characters can exceed the limit", async () => {
    // {"a":"éééé"} is 12 characters but 16 bytes.
    const body = "{\"a\":\"éééé\"}";
    await expect(jsonBody(new Request("http://ziffr.test", { method: "POST", headers: H, body }), 14)).rejects.toMatchObject({ code: "invalid_request", message: expect.stringContaining("larger than") });
  });

  it("stops a chunked body with no Content-Length once it passes the limit", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) { if (pulled >= 100) return c.close(); pulled++; c.enqueue(new Uint8Array(10).fill(120)); },
    });
    const req = new Request("http://ziffr.test", { method: "POST", headers: H, body: stream, duplex: "half" } as RequestInit);
    expect(req.headers.get("content-length")).toBeNull();
    await expect(jsonBody(req, 50)).rejects.toMatchObject({ code: "invalid_request" });
    expect(pulled).toBeLessThan(100);
  });
});
