import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ModelClient } from "../src/agent.ts";
import { loadConfig } from "../src/config.ts";
import { openDb } from "../src/db.ts";
import { IP_LIMITS } from "../src/limits.ts";
import { buildIndex } from "../src/search.ts";
import { makeHandler } from "../src/server.ts";

// The on/off switch: a file read on every request. A counting stub stands in for the model, a Turnstile stub counts its calls too.
const ORIGIN = "https://ziffr.net";
let app: Server, turnstile: Server, base = "", modelCalls = 0, turnstileCalls = 0, dir = "", sw = "";
const db = openDb(":memory:");

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "agent-switch-"));
  sw = join(dir, "OFF");
  turnstile = createServer((_q, s) => { turnstileCalls++; s.end(JSON.stringify({ success: true, hostname: "ziffr.net", action: "agent-chat" })); });
  await new Promise<void>((r) => turnstile.listen(0, r));
  const cfg = loadConfig({ SESSION_SECRET: "s", IP_SALT: "i", KILL_FILE: "/nonexistent/KILL", SWITCH_FILE: sw, ZIFFR_TURNSTILE_SECRET: "x", TURNSTILE_VERIFY_URL: `http://127.0.0.1:${(turnstile.address() as AddressInfo).port}/` });
  const client: ModelClient = { messages: { create: async () => { modelCalls++; throw new Error("stub"); } } };
  const handler = makeHandler({ cfg, db, index: buildIndex([]), client, digest: "d", hash: "h", env: {} }, []);
  app = createServer((q, s) => void handler(q, s));
  await new Promise<void>((r) => app.listen(0, r));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
afterAll(() => { app.close(); turnstile.close(); rmSync(dir, { recursive: true, force: true }); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const status = (origin: string | null = ORIGIN) => fetch(base + "/status", { headers: origin ? { origin } : {} });
const rows = () => (db.prepare("SELECT (SELECT COUNT(*) FROM sessions) s, (SELECT COUNT(*) FROM counters WHERE key NOT LIKE 'ip-status:%') c, (SELECT COUNT(*) FROM leads) l").get() as { s: number; c: number; l: number });

describe("the on/off switch file", () => {
  it("is on without the file, off with it, and on again, with no restart", async () => {
    expect(await (await status()).json()).toEqual({ enabled: true });
    writeFileSync(sw, "");
    expect(await (await status()).json()).toEqual({ enabled: false });
    rmSync(sw);
    expect(await (await status()).json()).toEqual({ enabled: true });
  });
  it("answers 503 {enabled:false} on session, chat and lead with no Turnstile call, model call or database write", async () => {
    writeFileSync(sw, "");
    const before = rows();
    for (const path of ["/session", "/chat", "/lead"]) {
      const r = await post(path, { turnstile: "t", messages: [{ role: "user", content: "hello there" }] }, { authorization: "Bearer a.1.b" });
      expect([path, r.status, await r.json()]).toEqual([path, 503, { enabled: false }]);
    }
    expect([modelCalls, turnstileCalls, rows()]).toEqual([0, 0, before]);
    rmSync(sw);
    expect((await post("/session", { turnstile: "t" })).status).toBe(200);
    expect(turnstileCalls).toBe(1);
  });
});

describe("GET /status", () => {
  it("is tiny, uncached, and has CORS only for the allowed origins", async () => {
    const r = await status();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const bad = await status("https://evil.example");
    expect(bad.status).toBe(403);
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
    expect((await status(null)).status).toBe(403);
  });
  it("is counted per address at 120 a minute, apart from the chat limit", async () => {
    expect(IP_LIMITS.statusPerMinute).toBe(120);
    // A frozen clock inside a minute: with the real one, the 60 s window can roll over mid-test and allow more than 120.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Math.floor(Date.now() / 60_000) * 60_000 + 1_000));
    const codes: number[] = [];
    try { for (let i = 0; i < 125; i++) codes.push((await status()).status); } finally { vi.useRealTimers(); }
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(1);
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(120);
  });
});
