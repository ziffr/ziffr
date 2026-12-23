// The HTTP face of the Sales Agent (spec 0099 ticket 2): /health, /suggested, /session (Turnstile in, signed token out),
// /chat (token in, answer out), /lead (token in, one lead row out) and /contact (the pricing page's form, Turnstile in, one lead row out). Origin, body size, token and per-IP checks run before any model call. It runs behind the
// reverse proxy, which sets X-Forwarded-For; that header counts only from a proxy listed in TRUSTED_PROXIES. The service listens on
// 127.0.0.1 unless HOST says otherwise.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { cacheDropStale, cachePrefill, digestHash } from "./cache.ts";
import type { Chunk } from "./chunks.ts";
import { handleChat, type ChatContext } from "./chat.ts";
import { handleContact } from "./contact-route.ts";
import { handleLead } from "./lead-route.ts";
import { currentConsent } from "./consent.ts";
import { loadConfig, type Config } from "./config.ts";
import { titlesFromChunks } from "./docs-site.ts";
import { loadVideos } from "./ctas.ts";
import { openDb } from "./db.ts";
import { originAllowed } from "./guard.ts";
import { clientAddress, ipGroup, ipHash } from "./ip.ts";
import { chatEnabled, ipConversationAllowed, ipStatusAllowed, startSession } from "./limits.ts";
import { loadLanguageNote } from "./language.ts";
import { buildIndex } from "./search.ts";
import { issueToken, verifyToken } from "./session.ts";
import { verifyTurnstile } from "./turnstile.ts";

const MAX_BODY_BYTES = 8 * 1024;

/** Reads a JSON body of at most `MAX_BODY_BYTES`; null for anything bigger, not JSON, or not an object. */
async function readJson(req: IncomingMessage): Promise<unknown | null> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY_BYTES) return null;
    parts.push(c as Buffer);
  }
  try { const v: unknown = JSON.parse(Buffer.concat(parts).toString("utf8")); return typeof v === "object" && v !== null ? v : null; } catch { return null; }
}

/** Builds the request handler for a context (separate from `listen` so tests can call it). */
export function makeHandler(cx: ChatContext, suggested: string[]): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const { cfg } = cx;
  return async (req, res) => {
    const send = (status: number, obj: unknown): void => {
      const origin = req.headers.origin;
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...(originAllowed(origin, cfg.allowedOrigins) ? { "access-control-allow-origin": origin as string, vary: "Origin" } : {}) });
      res.end(JSON.stringify(obj));
    };
    if (req.url === "/health") return send(200, { ok: true });
    if (req.method === "OPTIONS") {
      res.writeHead(originAllowed(req.headers.origin, cfg.allowedOrigins) ? 204 : 403, { "access-control-allow-origin": req.headers.origin ?? "", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST" });
      return void res.end();
    }
    if (!originAllowed(req.headers.origin, cfg.allowedOrigins)) return send(403, { error: "origin" });
    if (req.method === "GET" && req.url === "/suggested") return send(200, { questions: suggested });
    // The on/off switch (a file, read on every request, nothing cached): when off, the routes that cost money or write data answer 503 at once,
    // before any address work, Turnstile call, database write or model call. /status and /health stay up so the website can ask.
    const on = chatEnabled(cfg.switchFile);
    if (!on && req.method === "POST" && (req.url === "/session" || req.url === "/chat" || req.url === "/lead")) return send(503, { enabled: false });
    // The header is only believed from a configured proxy (see clientAddress); an address that cannot be read is refused, not pooled.
    const ip = clientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"], cfg.trustedProxies);
    if (!ip) return send(400, { error: "bad_address" });
    const group = ipGroup(ip);
    const hash = ipHash(group, cfg.ipSalt);
    // The website asks this once per page view before it shows the chat button: tiny, public, no token, counted generously per address.
    if (req.method === "GET" && req.url === "/status") return ipStatusAllowed(cx.db, group, Date.now()) ? send(200, { enabled: on }) : send(429, { error: "ip_rate" });
    // The pricing page's contact form: no session, not tied to the chat's on/off switch.
    if (req.method === "POST" && req.url === "/contact") {
      const body = await readJson(req);
      if (!body) return send(400, { ok: false, error: "bad_body" });
      const r = await handleContact(cx.db, { ip, ipHash: hash }, body, cfg, Date.now(), { resolver: cx.resolver });
      return send(r.status, r.body);
    }
    if (req.method === "POST" && req.url === "/session") {
      const body = (await readJson(req)) as { turnstile?: unknown } | null;
      if (!body) return send(400, { error: "bad_body" });
      if (!ipConversationAllowed(cx.db, group, Date.now())) return send(429, { error: "ip_conversations" });
      if (!(await verifyTurnstile(body.turnstile, ip, cfg))) return send(403, { error: "turnstile" });
      const t = issueToken(cfg.sessionSecret);
      startSession(cx.db, t.sessionId, hash, Date.now());
      return send(200, { token: t.token, expiresAt: t.expiresAt });
    }
    if (req.method === "POST" && req.url === "/chat") {
      const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      const session = verifyToken(m?.[1], cfg.sessionSecret);
      if (!session) return send(401, { error: "token" });
      const body = await readJson(req);
      if (!body) return send(400, { error: "bad_body" });
      const r = await handleChat(cx, { session, ipGroup: group, ipHash: hash }, body);
      return send(r.status, { text: r.text, sources: r.sources, refused: r.refused, reason: r.reason, ctas: r.ctas });
    }
    if (req.method === "POST" && req.url === "/lead") {
      const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      const session = verifyToken(m?.[1], cfg.sessionSecret);
      if (!session) return send(401, { error: "token" });
      const body = await readJson(req);
      if (!body) return send(400, { ok: false, error: "bad_body" });
      const r = await handleLead(cx.db, { session, ipGroup: group, ipHash: hash }, body, Date.now(), { resolver: cx.resolver, consent: cx.consent });
      return send(r.status, r.body);
    }
    return send(404, { error: "not_found" });
  };
}

/** Starts the service from the environment (used by `pnpm start`). */
function main(): void {
  const cfg: Config = loadConfig(process.env);
  const digest = readFileSync(join(cfg.buildDir, "digest.md"), "utf8");
  const chunks = JSON.parse(readFileSync(join(cfg.buildDir, "chunks.json"), "utf8")) as Chunk[];
  const db = openDb(cfg.dbPath);
  const hash = digestHash(digest);
  cacheDropStale(db, hash);
  const suggested = JSON.parse(readFileSync(join(cfg.buildDir, "suggested.json"), "utf8")) as string[];
  // The answer cache is read-only at run time: answers made offline (`pnpm build:answers`) for known questions only.
  const known = [...suggested, ...(JSON.parse(readFileSync(join(cfg.buildDir, "cache-questions.json"), "utf8")) as string[])];
  try { console.log(`Answer cache: ${cachePrefill(db, JSON.parse(readFileSync(join(cfg.buildDir, "answers.json"), "utf8")), known, hash, Date.now())} answers`); } catch { console.log("Answer cache: none (no build/answers.json)"); }
  const client = new Anthropic({ maxRetries: 1, timeout: 30_000 });
  const cx: ChatContext = { cfg, db, index: buildIndex(chunks), client, digest, hash, env: process.env, titles: titlesFromChunks(chunks), videos: loadVideos(cfg.videosFile), languageNote: loadLanguageNote(cfg.languageNoteFile) };
  currentConsent(); // fail at start, not at the first visitor, when the consent file is broken
  const handler = makeHandler(cx, suggested);
  createServer((req, res) => { handler(req, res).catch((e) => { console.error("request failed", e instanceof Error ? e.message : "unknown"); if (!res.headersSent) res.writeHead(500); res.end(); }); }).listen(cfg.port, cfg.host, () => console.log(`Sales Agent on ${cfg.host}:${cfg.port}`));
}

if (process.argv[1]?.endsWith("server.ts")) main();
