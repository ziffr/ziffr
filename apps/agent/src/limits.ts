// The counters and caps (spec 0099, layers 2, 5 and 6): per-IP requests and conversations, the per-session token cap, the
// global daily spend cap with its kill switch, and the usage log. Time is passed in, so tests need no clock.
import { existsSync, lstatSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { cappedTokens } from "./pricing.ts";

/** The limits that are about one visitor address group. */
export const IP_LIMITS = { requestsPerMinute: 12, conversationsPerDay: 20, statusPerMinute: 120 } as const;

// Expired rows are deleted at most once a second per database handle: the delete is cheap with the expires_at index, but a flood
// of requests should not each pay for it.
const lastCleanup = new WeakMap<DatabaseSync, number>();

/** Adds one to a fixed-window counter and says whether it is still within `limit` (the call that goes over is refused). */
export function hit(db: DatabaseSync, key: string, limit: number, windowS: number, nowMs: number): boolean {
  const windowStart = Math.floor(nowMs / 1000 / windowS);
  const k = `${key}:${windowStart}`;
  const nowS = Math.floor(nowMs / 1000);
  if (lastCleanup.get(db) !== nowS) {
    db.prepare("DELETE FROM counters WHERE expires_at < ?").run(nowS);
    lastCleanup.set(db, nowS);
  }
  db.prepare("INSERT INTO counters (key, n, expires_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = n + 1").run(k, (windowStart + 2) * windowS);
  const row = db.prepare("SELECT n FROM counters WHERE key = ?").get(k) as { n: number };
  return row.n <= limit;
}

/** Counts one request from an address group: false when it is over the per-minute limit. */
export function ipRequestAllowed(db: DatabaseSync, group: string, nowMs: number): boolean {
  return hit(db, `ip-req:${group}`, IP_LIMITS.requestsPerMinute, 60, nowMs);
}

/** Counts one GET /status from an address group: generous (120 a minute), separate from the chat limit. False when over it. */
export function ipStatusAllowed(db: DatabaseSync, group: string, nowMs: number): boolean {
  return hit(db, `ip-status:${group}`, IP_LIMITS.statusPerMinute, 60, nowMs);
}

/** Counts one new conversation (session) from an address group: false when over the daily limit. */
export function ipConversationAllowed(db: DatabaseSync, group: string, nowMs: number): boolean {
  return hit(db, `ip-conv:${group}`, IP_LIMITS.conversationsPerDay, 86_400, nowMs);
}

/** The UTC day of a time, as `YYYY-MM-DD`. */
export const dayOf = (nowMs: number): string => new Date(nowMs).toISOString().slice(0, 10);

/** True when the kill switch is on: environment KILL_SWITCH=1 or the flag file exists. */
export function killSwitchOn(env: Record<string, string | undefined>, killFile: string): boolean {
  return env.KILL_SWITCH === "1" || existsSync(killFile);
}

/** True when the on/off switch is ON (no `OFF` file). Read from disk on every call, never cached: flipping it needs no restart. */
export function chatEnabled(switchFile: string): boolean {
  // Only "no such file" means ON. A present file, a dangling symlink, a symlink loop or an unreadable directory all mean OFF
  // (fail closed): existsSync would say "missing" for the last three and leave the chat on by mistake.
  try { lstatSync(switchFile); return false; } catch (e) { return (e as NodeJS.ErrnoException).code === "ENOENT"; }
}

/** Dollars spent today. */
export function spentToday(db: DatabaseSync, nowMs: number): number {
  const row = db.prepare("SELECT cost_usd FROM daily WHERE day = ?").get(dayOf(nowMs)) as { cost_usd: number } | undefined;
  return row?.cost_usd ?? 0;
}

/** True when today's spend has reached the cap: the agent then answers nothing and shows the hand-off. */
export function dailyCapReached(db: DatabaseSync, capUsd: number, nowMs: number): boolean {
  return spentToday(db, nowMs) >= capUsd;
}

/** The events the daily mail reports besides the spend figure. */
export type AlertKind = "spend50" | "spend80" | "daily_cap" | "kill_switch";

/** Notes an event for the next daily mail: once per kind and day (the first time), never mailed twice. */
export function recordAlert(db: DatabaseSync, kind: AlertKind, nowMs: number): void {
  db.prepare("INSERT OR IGNORE INTO alerts (kind, day, ts) VALUES (?,?,?)").run(kind, dayOf(nowMs), nowMs);
}

/** One call's numbers for the usage log. */
export interface UsageRow {
  session: string; ipHash: string; inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number; costUsd: number; turn: number; cut: string | null;
}

/** Writes the usage row, adds to the session and the day, and returns the alert levels (50 or 80) this call crossed. */
export function recordUsage(db: DatabaseSync, u: UsageRow, capUsd: number, nowMs: number): Array<50 | 80> {
  db.prepare("INSERT INTO usage (ts, session, ip_hash, input_tokens, output_tokens, cache_read, cache_write, cost_usd, turn, cut) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(nowMs, u.session, u.ipHash, u.inputTokens, u.outputTokens, u.cacheRead, u.cacheWrite, u.costUsd, u.turn, u.cut);
  db.prepare("UPDATE sessions SET tokens = tokens + ?, cut = COALESCE(?, cut) WHERE id = ?")
    .run(cappedTokens({ input_tokens: u.inputTokens, output_tokens: u.outputTokens, cache_read_input_tokens: u.cacheRead, cache_creation_input_tokens: u.cacheWrite }), u.cut, u.session);
  const day = dayOf(nowMs);
  db.prepare("INSERT INTO daily (day, cost_usd, calls) VALUES (?, ?, 1) ON CONFLICT(day) DO UPDATE SET cost_usd = cost_usd + excluded.cost_usd, calls = calls + 1").run(day, u.costUsd);
  const row = db.prepare("SELECT cost_usd, alerted50, alerted80 FROM daily WHERE day = ?").get(day) as { cost_usd: number; alerted50: number; alerted80: number };
  const crossed: Array<50 | 80> = [];
  if (!row.alerted50 && row.cost_usd >= capUsd * 0.5) crossed.push(50);
  if (!row.alerted80 && row.cost_usd >= capUsd * 0.8) crossed.push(80);
  if (crossed.includes(50)) db.prepare("UPDATE daily SET alerted50 = 1 WHERE day = ?").run(day);
  if (crossed.includes(80)) db.prepare("UPDATE daily SET alerted80 = 1 WHERE day = ?").run(day);
  for (const level of crossed) recordAlert(db, level === 50 ? "spend50" : "spend80", nowMs);
  if (row.cost_usd >= capUsd) recordAlert(db, "daily_cap", nowMs);
  return crossed;
}

/** Starts a session row (called once when the token is issued). */
export function startSession(db: DatabaseSync, id: string, ipHash: string, nowMs: number): void {
  db.prepare("INSERT INTO sessions (id, ip_hash, created_at) VALUES (?,?,?)").run(id, ipHash, nowMs);
}

/** The session's tokens so far and turns, or null for an unknown session. */
export function sessionState(db: DatabaseSync, id: string): { tokens: number; turns: number } | null {
  return (db.prepare("SELECT tokens, turns FROM sessions WHERE id = ?").get(id) as { tokens: number; turns: number } | undefined) ?? null;
}
