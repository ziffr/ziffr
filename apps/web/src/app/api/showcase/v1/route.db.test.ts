// The Showcase service's read routes called with real requests against the local database (spec 0101, ticket 5; GLOSSARY:
// Showcase Key): the HTTP layer a Partner's program sees. A key that is wrong, revoked or expired gets one and the same 401; a
// good key reads its own Partner's Showcases and no other's; an oversized body is cut off at the route, before any check.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { makeShowcaseKey, revokeShowcaseKey } from "@ziffr/core/showcase-keys";
import { showcasePartners } from "@ziffr/core/test/showcase-fixtures";
import { GET as statusRoute } from "./status/route";
import { GET as skillRoute } from "./skill/route";
import { GET as listRoute } from "./showcases/route";
import { GET as getShowcase } from "./showcases/[name]/route";
import { POST as checkRoute } from "./check/route";
import { POST as exchangeRoute } from "./auth/exchange/route";

// The routes take (request, context); these have no context.
const getStatus = (r: Request) => statusRoute(r, undefined);
const listShowcases = (r: Request) => listRoute(r, undefined);
const check = (r: Request) => checkRoute(r, undefined);
const URL_ = "http://ziffr.test/api/showcase/v1/";
const get = (path: string, secret?: string) => new Request(URL_ + path, { headers: secret ? { authorization: `Bearer ${secret}`, "x-forwarded-for": "198.51.100.9" } : { "x-forwarded-for": "198.51.100.9" } });
let fx: Awaited<ReturnType<typeof showcasePartners>>;
let good: { id: string; secret: string };
const hops = process.env.ZIFFR_PROXY_HOPS;

beforeAll(async () => {
  process.env.ZIFFR_PROXY_HOPS = "1";
  fx = await showcasePartners();
  good = await makeShowcaseKey(fx.A.admin, { name: "good" });
});
afterAll(async () => {
  await fx.cleanup();
  if (hops === undefined) delete process.env.ZIFFR_PROXY_HOPS; else process.env.ZIFFR_PROXY_HOPS = hops;
});

describe("the read routes", () => {
  it("serve the skill text with its version to a good key, and one 401 to a wrong one", async () => {
    const res = await skillRoute(get("skill", good.secret), undefined);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.version).toMatch(/^[0-9a-f]{10}$/);
    expect(body.tier).toBe("basic");
    expect(body.text).toContain("name: showcase-file");
    expect((await skillRoute(get("skill", "zsk_wrongwrongwrong"), undefined)).status).toBe(401);
    expect((await skillRoute(get("skill"), undefined)).status).toBe(401);
  });
  it("answer a good key with its own Partner's Showcases only", async () => {
    const res = await listShowcases(get("showcases", good.secret));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.showcases.map((s: { name: string }) => s.name)).toEqual(["fund"]);
    expect(JSON.stringify(body)).not.toContain("secret-of-b");
    expect((await getStatus(get("status", good.secret))).status).toBe(200);
  });

  it("answer another Partner's Showcase and a missing one with the same 404", async () => {
    const ctx = (name: string) => ({ params: Promise.resolve({ name }) });
    const other = await getShowcase(get("showcases/secret-of-b", good.secret), ctx("secret-of-b"));
    const none = await getShowcase(get("showcases/nothing-here", good.secret), ctx("nothing-here"));
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual(await none.json());
  });

  it("answer a wrong, a missing, a revoked and an expired key with one and the same 401", async () => {
    const revoked = await makeShowcaseKey(fx.A.admin, { name: "revoked" });
    await revokeShowcaseKey(fx.A.admin, revoked.id);
    const expired = await makeShowcaseKey(fx.A.admin, { name: "expired" });
    await fx.expireKey(expired.id);
    const answers: string[] = [];
    for (const secret of [undefined, "zsk_000000000000_" + "x".repeat(43), revoked.secret, expired.secret]) {
      const res = await getStatus(get("status", secret));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
      answers.push(await res.text());
    }
    expect(new Set(answers).size).toBe(1);
  });

  it("cut an oversized body off at the route, declared or streamed, and still check a small one", async () => {
    const headers = { authorization: `Bearer ${good.secret}`, "content-type": "application/json", "x-forwarded-for": "198.51.100.9" };
    const declared = await check(new Request(URL_ + "check", { method: "POST", headers: { ...headers, "content-length": String(SHOWCASE_BODY_BYTES + 1) }, body: "{}" }));
    expect(declared.status).toBe(400);
    expect((await declared.json()).error.code).toBe("body_too_big");
    const chunk = new Uint8Array(1_000_000);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { if (sent++ < 8) c.enqueue(chunk); else c.close(); } });
    const streamed = await check(new Request(URL_ + "check", { method: "POST", headers, body: stream, duplex: "half" } as RequestInit));
    expect(streamed.status).toBe(400);
    const small = await check(new Request(URL_ + "check", { method: "POST", headers, body: JSON.stringify({ files: { "showcase.json": "{ nope" } }) }));
    expect(small.status).toBe(422);
  });
});

describe("the CI exchange route", () => {
  const post = (body: string, tls = true) => exchangeRoute(new Request("https://ziffr.test/api/showcase/v1/auth/exchange", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.44", ...(tls ? {} : { "x-forwarded-proto": "http" }) }, body }));
  it("answers as if there were nothing there while it is off", async () => {
    await fx.setOidc(false);
    expect((await post(JSON.stringify({ token: "a.b.c", showcase: "fund" }))).status).toBe(404);
  });
  it("gives one 401 with one sentence for a bad token, a bad body and an oversized body", async () => {
    await fx.setOidc(true);
    for (const body of [JSON.stringify({ token: "a.b.c", showcase: "fund" }), "not json", JSON.stringify({ token: "x".repeat(20_000), showcase: "fund" })]) {
      const res = await post(body);
      expect(res.status).toBe(401);
      expect((await res.json()).error.message).toBe("The token is not accepted.");
    }
  });
});
