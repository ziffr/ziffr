// The service's settings, read from environment variables once (never from files in the repository). Secrets stay in the
// environment: the Anthropic key, the session secret, the Turnstile secret (ZIFFR_TURNSTILE_SECRET, the name the app uses) and the IP salt.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LANGUAGE_NOTE_FILE } from "./language.ts";

/** The video list: always content/videos.json (the committed file, lengths included); there is no build copy. */
export const DEFAULT_VIDEOS_FILE = fileURLToPath(new URL("../content/videos.json", import.meta.url));

/** Everything the service needs to run. */
export interface Config {
  port: number;
  /** Address to listen on; loopback unless HOST says otherwise (in the container the compose file sets it). */
  host: string;
  /** Exact addresses of reverse proxies whose X-Forwarded-For header is believed; empty trusts nobody. */
  trustedProxies: string[];
  /** Origins allowed to call the service, e.g. https://ziffr.net. */
  allowedOrigins: string[];
  sessionSecret: string;
  ipSalt: string;
  turnstileSecret: string;
  turnstileVerifyUrl: string;
  /** Hostnames Turnstile may report for a passed check (the site the widget ran on). */
  turnstileHostnames: string[];
  /** SQLite file for counters, usage, leads and the answer cache. */
  dbPath: string;
  /** Where the digest and chunks were built. */
  buildDir: string;
  /** Global daily spend cap in US dollars. */
  dailyCapUsd: number;
  /** Per-session cap on tokens (input + output + cache writes, cache reads at a tenth). */
  sessionTokenCap: number;
  /** File whose existence is the kill switch (the env KILL_SWITCH=1 works too). */
  killFile: string;
  /** Link to book a call, shown in hand-offs and as a next step; unset means no call is offered. Must be https. */
  bookingUrl: string | undefined;
  /** JSON file of videos the agent may offer (empty list: none). */
  videosFile: string;
  /** The owner-editable note for visitors who write another language (empty file: no note). */
  languageNoteFile: string;
  /** File whose existence is the on/off switch ("off" when present), checked on every request. Default: `OFF` next to the database. */
  switchFile: string;
}

/**
 * Reads one numeric setting: unset means the default; anything else must be a finite number above zero (a whole number when
 * `whole`), else this throws. A typo like "5usd" must stop the start: `Number()` would give NaN, and `spent >= NaN` is always false,
 * which would silently remove the spend cap.
 */
export function positiveNumber(env: Record<string, string | undefined>, key: string, fallback: number, whole = false): number {
  const raw = env[key];
  if (raw === undefined) return fallback;
  const n = raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(n) || n <= 0 || (whole && !Number.isInteger(n))) throw new Error(`${key} must be a ${whole ? "whole " : ""}number above zero (got "${raw.slice(0, 40)}")`);
  return n;
}

/** True for an address that only the machine itself can reach. */
export const isLoopback = (host: string): boolean => host === "localhost" || host === "::1" || /^127\./.test(host);

/** Reads the config from an environment object; throws naming a missing or wrong variable. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const need = (k: string): string => {
    const v = env[k];
    if (!v) throw new Error(`Missing environment variable ${k}`);
    return v;
  };
  const host = env.HOST || "127.0.0.1";
  const trustedProxies = (env.TRUSTED_PROXIES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // Listening beyond loopback without a trusted proxy would put every visitor in one counting bucket behind the proxy's address
  // (or, with a published port, let anyone claim an address): refuse, unless the owner says so on purpose.
  if (!isLoopback(host) && trustedProxies.length === 0 && env.ALLOW_NO_TRUSTED_PROXY !== "1") {
    throw new Error("HOST is not a loopback address but TRUSTED_PROXIES is empty: set TRUSTED_PROXIES to the reverse proxy's address (or ALLOW_NO_TRUSTED_PROXY=1 to accept that all visitors share the connection's address)");
  }
  return {
    port: positiveNumber(env, "PORT", 8787, true),
    host,
    trustedProxies,
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "https://ziffr.net,https://www.ziffr.net").split(",").map((s) => s.trim()).filter(Boolean),
    sessionSecret: need("SESSION_SECRET"),
    ipSalt: need("IP_SALT"),
    turnstileSecret: need("ZIFFR_TURNSTILE_SECRET"),
    // localhost passes only when DEV_TURNSTILE_HOSTNAMES=1 (local tests), never by default.
    turnstileHostnames: [...(env.TURNSTILE_HOSTNAMES ?? "ziffr.net,www.ziffr.net").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean), ...(env.DEV_TURNSTILE_HOSTNAMES === "1" ? ["localhost"] : [])],
    turnstileVerifyUrl: env.TURNSTILE_VERIFY_URL ?? "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    dbPath: env.DB_PATH ?? "data/agent.sqlite",
    buildDir: env.BUILD_DIR ?? "build",
    dailyCapUsd: positiveNumber(env, "DAILY_CAP_USD", 5),
    sessionTokenCap: positiveNumber(env, "SESSION_TOKEN_CAP", 60_000, true),
    killFile: env.KILL_FILE ?? "data/KILL",
    bookingUrl: /^https:\/\/\S+$/.test(env.BOOKING_URL ?? "") ? env.BOOKING_URL : undefined,
    videosFile: env.VIDEOS_FILE ?? DEFAULT_VIDEOS_FILE,
    languageNoteFile: env.LANGUAGE_NOTE_FILE ?? DEFAULT_LANGUAGE_NOTE_FILE,
    switchFile: env.SWITCH_FILE ?? join(dirname(env.DB_PATH ?? "data/agent.sqlite"), "OFF"),
  };
}
