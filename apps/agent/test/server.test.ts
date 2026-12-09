import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeHandler } from "../src/server.ts";
import { loadConfig } from "../src/config.ts";
import { openDb } from "../src/db.ts";
import { buildIndex } from "../src/search.ts";
import type { ModelClient } from "../src/agent.ts";

// Turnstile is a stub server standing in for Cloudflare's siteverify: success only for the documented always-pass secret.
let turnstile: Server, app: Server, base = "", calls = 0;
const ORIGIN = "https://ziffr.net";

beforeAll(async () => {
  turnstile = createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { res.end(JSON.stringify({ success: new URLSearchParams(b).get("secret") === "1x0000000000000000000000000000000AA", hostname: "ziffr.net", action: "agent-chat" })); });
  });
  await new Promise<void>((r) => turnstile.listen(0, r));
  const cfg = loadConfig({ SESSION_SECRET: "s", IP_SALT: "i", KILL_FILE: "/nonexistent/KILL", ZIFFR_TURNSTILE_SECRET: "1x0000000000000000000000000000000AA", TURNSTILE_VERIFY_URL: `http://127.0.0.1:${(turnstile.address() as AddressInfo).port}/` });
  const client: ModelClient = { messages: { create: async () => { calls++; throw new Error("the model must not be called in this test"); } } };
  const cx = { cfg, db: openDb(":memory:"), index: buildIndex([]), client, digest: "d", hash: "h", env: {}, resolver: { resolveMx: async () => [{ exchange: "mx.example.com", priority: 10 }], resolve4: async () => [], resolve6: async () => [] } };
  const handler = makeHandler(cx, ["What is Ziffr?"]);
  app = createServer((q, s) => void handler(q, s));
  await new Promise<void>((r) => app.listen(0, r));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
afterAll(() => { turnstile.close(); app.close(); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("client address", () => {
  // A second service whose proxy list trusts this machine's loopback: a header counts, but only the right-most untrusted entry.
  let trusting: Server, tbase = "";
  beforeAll(async () => {
    const cfg = loadConfig({ SESSION_SECRET: "s", IP_SALT: "i", KILL_FILE: "/nonexistent/KILL", ZIFFR_TURNSTILE_SECRET: "x", TRUSTED_PROXIES: "127.0.0.1, ::1" });
    const client: ModelClient = { messages: { create: async () => { throw new Error("no model"); } } };
    const handler = makeHandler({ cfg, db: openDb(":memory:"), index: buildIndex([]), client, digest: "d", hash: "h", env: {} }, []);
    trusting = createServer((q, s) => void handler(q, s));
    await new Promise<void>((r) => trusting.listen(0, "127.0.0.1", r));
    tbase = `http://127.0.0.1:${(trusting.address() as AddressInfo).port}`;
  });
  afterAll(() => { trusting.close(); });
  const get = (b: string, xff?: string) => fetch(`${b}/session`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(xff ? { "x-forwarded-for": xff } : {}) }, body: "{}" });
  it("refuses with 400 a header from a trusted proxy that holds no valid address", async () => {
    expect((await get(tbase, "not-an-ip")).status).toBe(400);
    expect((await get(tbase, "203.0.113.9, garbage")).status).toBe(400);
    expect((await get(tbase, "203.0.113.9")).status).not.toBe(400);
  });
  it("ignores the header from an untrusted peer, so garbage there is not even read", async () => {
    expect((await get(base, "not-an-ip")).status).not.toBe(400);
  });
});

describe("HTTP layers", () => {
  it("health needs nothing; everything else needs an allowed origin", async () => {
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/suggested`)).status).toBe(403);
    expect((await fetch(`${base}/suggested`, { headers: { origin: ORIGIN } })).status).toBe(200);
    expect((await post("/session", { turnstile: "x" }, { origin: "https://evil.example" })).status).toBe(403);
  });
  it("issues a token after Turnstile and refuses chat without a valid one", async () => {
    const ok = await post("/session", { turnstile: "token" });
    expect(ok.status).toBe(200);
    const { token } = (await ok.json()) as { token: string };
    expect((await post("/chat", { messages: [{ role: "user", content: "hello there" }] })).status).toBe(401);
    expect((await post("/chat", { messages: [{ role: "user", content: "hello there" }] }, { authorization: "Bearer forged.123.abc" })).status).toBe(401);
    const r = await post("/chat", { messages: [{ role: "user", content: "%%%%%%%%" }] }, { authorization: `Bearer ${token}` });
    expect(r.status).toBe(400);
    expect(calls).toBe(0);
  });
  it("refuses an oversized body and a bad Turnstile answer", async () => {
    expect((await post("/session", { turnstile: "x".repeat(20_000) })).status).toBe(400);
    expect((await post("/session", { turnstile: 5 })).status).toBe(403);
  });
});

describe("POST /lead", () => {
  const tokenOf = async (): Promise<string> => ((await (await post("/session", { turnstile: "t" })).json()) as { token: string }).token;
  const lead = (body: unknown, token?: string, headers: Record<string, string> = {}) => post("/lead", body, { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers });
  it("stores one lead and says ok, with no model call", async () => {
    const t = await tokenOf();
    const r = await lead({ email: "Visitor@Example.com", note: "Please call me about the Team plan." }, t);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(calls).toBe(0);
  });
  it("answers with a code for a bad address, a bad or long note, a bad body", async () => {
    const t = await tokenOf();
    expect(await (await lead({ email: "not an address" }, t)).json()).toEqual({ ok: false, error: "invalid_email" });
    const long = await lead({ email: "a@example.com", note: "x y ".repeat(200) }, t);
    expect([long.status, await long.json()]).toEqual([400, { ok: false, error: "note_too_long" }]);
    expect(await (await lead({ email: "a@example.com", note: "hi̸there friend" }, t)).json()).toEqual({ ok: false, error: "bad_note" });
    expect(await (await lead({ email: "a@example.com", note: 5 }, t)).json()).toEqual({ ok: false, error: "bad_body" });
    expect((await lead("text", t)).status).toBe(400);
  });
  it("needs a valid token and an allowed origin", async () => {
    expect((await lead({ email: "a@example.com" })).status).toBe(401);
    expect((await lead({ email: "a@example.com" }, "forged.1.x")).status).toBe(401);
    const t = await tokenOf();
    expect((await lead({ email: "a@example.com" }, t, { origin: "https://evil.example" })).status).toBe(403);
  });
  it("allows one lead per session, then 429 rate_limited", async () => {
    const t = await tokenOf();
    expect((await lead({ email: "one@example.com" }, t)).status).toBe(200);
    const r = await lead({ email: "two@example.com" }, t);
    expect([r.status, await r.json()]).toEqual([429, { ok: false, error: "rate_limited" }]);
  });
});
