// The service's settings, read from environment variables once (never from files in the repository). Secrets stay in the
// environment: the Anthropic key, the session secret, the Turnstile secret and the IP salt.

import { join } from "node:path";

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
}

/** Reads the config from an environment object; throws naming a missing required variable. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const need = (k: string): string => {
    const v = env[k];
    if (!v) throw new Error(`Missing environment variable ${k}`);
    return v;
  };
  return {
    port: Number(env.PORT ?? 8787),
    host: env.HOST || "127.0.0.1",
    trustedProxies: (env.TRUSTED_PROXIES ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "https://ziffr.net,https://www.ziffr.net").split(",").map((s) => s.trim()).filter(Boolean),
    sessionSecret: need("SESSION_SECRET"),
    ipSalt: need("IP_SALT"),
    turnstileSecret: need("TURNSTILE_SECRET"),
    turnstileVerifyUrl: env.TURNSTILE_VERIFY_URL ?? "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    dbPath: env.DB_PATH ?? "data/agent.sqlite",
    buildDir: env.BUILD_DIR ?? "build",
    dailyCapUsd: Number(env.DAILY_CAP_USD ?? 5),
    sessionTokenCap: Number(env.SESSION_TOKEN_CAP ?? 60_000),
    killFile: env.KILL_FILE ?? "data/KILL",
    bookingUrl: /^https:\/\/\S+$/.test(env.BOOKING_URL ?? "") ? env.BOOKING_URL : undefined,
    videosFile: env.VIDEOS_FILE ?? join(env.BUILD_DIR ?? "build", "videos.json"),
  };
}
