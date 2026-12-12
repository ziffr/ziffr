// The door of the Showcase service's admin API (lib/showcase-api.ts; spec 0101 decisions 11, 12, 13 and 16): the order of the
// checks, the one answer for every key that does not work, nothing read before the key is right and within its limit, a body that
// is cut off at its ceiling, and an error that carries nothing but plain words. The core is replaced by small stand-ins here; what
// the core does is proven against the database in packages/core/src/showcase-api.db.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  on: true,
  auth: null as null | { keyId: string; prefix: string; kind?: string; partnerId: string; partnerSlug: string; personId: string; scopes: string[]; onlyShowcase: string | null },
  admit: { ok: true } as { ok: true } | { ok: false; retryAfter: number },
  calls: [] as string[],
}));
vi.mock("@ziffr/core/showcase-switch", async () => {
  class ShowcaseRefused extends Error {}
  return { ShowcaseRefused, showcaseApiIsOn: async () => { core.calls.push("on"); return core.on; } };
});
vi.mock("@ziffr/core/showcase-keys", () => ({
  SHOWCASE_KEY_DOES_NOT_WORK: "The key does not work.",
  authenticateShowcaseKey: async (secret: unknown, opts: { address: string | null }) => { core.calls.push(`auth:${String(secret)}:${opts.address}`); return core.auth; },
  noteShowcaseKeyWrite: async () => { core.calls.push("note"); },
  showcaseKeyActor: (a: { personId: string; partnerId: string }) => ({ personId: a.personId, partnerId: a.partnerId }),
}));
vi.mock("@ziffr/core/showcase-api", () => ({ admitShowcaseKeyCall: async () => { core.calls.push("admit"); return core.admit; } }));
vi.mock("@ziffr/core/showcase-upload", () => ({ ShowcaseConflict: class ShowcaseConflict extends Error {}, ShowcaseSlowDown: class ShowcaseSlowDown extends Error {}, ShowcaseBadDigest: class ShowcaseBadDigest extends Error {} }));
vi.mock("@ziffr/core/showcase-service", () => ({ ShowcaseNotFound: class ShowcaseNotFound extends Error { constructor() { super("No such Showcase."); } } }));
vi.mock("@ziffr/core/actor", async (importOriginal) => ({ ...(await importOriginal<typeof import("@ziffr/core/actor")>()), Refused: class Refused extends Error {} }));
vi.mock("@ziffr/core/installation-address", () => ({ connectingAddress: (h: { get(n: string): string | null }) => h.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? null }));

import { readBytesLimited, showcaseRoute } from "./showcase-api";

const good = { keyId: "k", prefix: "p", partnerId: "P", partnerSlug: "firm", personId: "u", scopes: ["showcase:read"], onlyShowcase: null };
const call = (handler: ReturnType<typeof showcaseRoute>, headers: Record<string, string> = { authorization: "Bearer zsk_x" }) =>
  handler(new Request("http://ziffr.test/api/showcase/v1/status", { headers: { "x-forwarded-for": "198.51.100.7", ...headers } }), undefined);
beforeEach(() => { core.on = true; core.auth = good; core.admit = { ok: true }; core.calls = []; vi.unstubAllEnvs(); });

describe("showcaseRoute", () => {
  it("is a bare 404 where the API is off, before any key is looked at", async () => {
    core.on = false;
    const res = await call(showcaseRoute("showcase:read", async () => Response.json({})));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(core.calls).toEqual(["on"]);
  });

  it("gives every key that does not work the same 401, never says why, and never runs the handler", async () => {
    let ran = false;
    const route = showcaseRoute("showcase:read", async () => { ran = true; return Response.json({}); });
    core.auth = null;
    const bodies = [];
    for (const headers of [{} as Record<string, string>, { authorization: "Bearer wrong" }, { authorization: "Basic abc" }, { authorization: `Bearer ${"x".repeat(500)}` }]) {
      const res = await call(route, headers);
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
      expect(res.headers.get("cache-control")).toBe("no-store");
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toContain("The key does not work.");
    expect(ran).toBe(false);
  });

  it("passes the connecting address the proxy wrote, not a header the caller chose", async () => {
    await call(showcaseRoute("showcase:read", async () => Response.json({})));
    expect(core.calls).toContain("auth:zsk_x:198.51.100.7");
  });

  it("refuses a key over plain HTTP in production, with the answer of a wrong key", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const route = showcaseRoute("showcase:read", async () => Response.json({}));
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "http" })).status).toBe(401);
    expect(core.calls.some((c) => c.startsWith("auth:"))).toBe(false);
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "https" })).status).toBe(200);
    // The leftmost entry is the client's to write; the one the own proxy appended counts.
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "https, http" })).status).toBe(401);
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "http, https" })).status).toBe(200);
    // With two proxies in front the header still holds one value: the hop count does not apply to it.
    vi.stubEnv("ZIFFR_PROXY_HOPS", "2");
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "https" })).status).toBe(200);
    expect((await call(route, { authorization: "Bearer zsk_x", "x-forwarded-proto": "http" })).status).toBe(401);
  });

  it("refuses a key without the scope (403) before it counts or reads anything", async () => {
    core.auth = { ...good, scopes: ["showcase:build"] };
    const res = await call(showcaseRoute("showcase:read", async () => Response.json({})));
    expect(res.status).toBe(403);
    expect(core.calls.includes("admit")).toBe(false);
  });

  it("answers 429 with a wait when the key is over its limit, and does not run the handler", async () => {
    core.admit = { ok: false, retryAfter: 12 };
    let ran = false;
    const res = await call(showcaseRoute("showcase:read", async () => { ran = true; return Response.json({}); }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("12");
    expect(ran).toBe(false);
  });

  it("tells a missing Showcase as 404 and a refusal in its own words, and anything else as a bare failure", async () => {
    const { ShowcaseNotFound } = await import("@ziffr/core/showcase-service");
    const { ShowcaseRefused } = await import("@ziffr/core/showcase-switch");
    const gone = await call(showcaseRoute("showcase:read", async () => { throw new ShowcaseNotFound(); }));
    expect(gone.status).toBe(404);
    expect((await gone.json()).error.message).toBe("No such Showcase.");
    const no = await call(showcaseRoute("showcase:read", async () => { throw new ShowcaseRefused("This Partner is suspended."); }));
    expect(no.status).toBe(403);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = await call(showcaseRoute("showcase:read", async () => { throw new Error('relation "showcase_keys" does not exist at /srv/app/x.ts:1'); }));
    log.mockRestore();
    expect(boom.status).toBe(500);
    const text = await boom.text();
    expect(text).not.toContain("showcase_keys");
    expect(text).not.toContain("/srv");
    expect(JSON.parse(text).error.message).toBe("Something went wrong on the server.");
  });
});

describe("readBytesLimited", () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request("http://ziffr.test/x", { method: "POST", body, headers });
  it("reads a body within the ceiling and cuts one past it", async () => {
    expect(Array.from((await readBytesLimited(post(new Uint8Array([1, 2, 3])), 10))!)).toEqual([1, 2, 3]);
    expect(await readBytesLimited(post(new Uint8Array(11)), 10)).toBeNull();
    expect((await readBytesLimited(post(null), 10))!.length).toBe(0);
  });
  it("refuses a declared length over the ceiling, or one that is not a number, without reading", async () => {
    expect(await readBytesLimited(post("x", { "content-length": "999" }), 10)).toBeNull();
    expect(await readBytesLimited(post("x", { "content-length": "1e3" }), 10)).toBeNull();
  });
  it("cuts a streamed body that has no length", async () => {
    const stream = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(4)); c.close(); } });
    const req = new Request("http://ziffr.test/x", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await readBytesLimited(req, 10)).toBeNull();
  });
});
