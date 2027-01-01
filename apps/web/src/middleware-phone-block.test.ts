// The middleware's part of the phone block (spec 0055, #1915): the rewrite, the headers, and no change while it is off.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const ask = (path: string, userAgent: string, method = "GET") => middleware(new NextRequest(`http://localhost:3000${path}`, { method, headers: { "user-agent": userAgent } }));

afterEach(() => vi.unstubAllEnvs());

describe("middleware: the phone block", () => {
  it("on: a phone at a Desktop-first page gets the notice by rewrite, private and varied", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    const res = await ask("/developer-tools/design", IPHONE);
    expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/phone-notice");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("User-Agent, Sec-CH-UA-Mobile");
    expect(res.status).toBe(200);
  });

  it("on: a computer after a phone gets the page, with Vary, and no rewrite", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    await ask("/developer-tools/design", IPHONE);
    const res = await ask("/developer-tools/design", DESKTOP);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    expect(res.headers.get("vary")).toContain("User-Agent");
  });

  it("on: a phone's page that works on a phone, an API call and a POST are not touched", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    for (const [path, method] of [["/api/v1/metrics", "GET"], ["/mcp", "GET"], ["/v/open/abc", "GET"], ["/developer-tools/design", "POST"]] as const) {
      const res = await ask(path, IPHONE, method);
      expect(res.headers.get("x-middleware-rewrite")).not.toBe("http://localhost:3000/phone-notice");
      expect(res.headers.get("vary")).toBeNull();
    }
  });

  it("off: nothing changes for a phone", async () => {
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    const res = await ask("/developer-tools/design", IPHONE);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    expect(res.headers.get("vary")).toBeNull();
  });
});
