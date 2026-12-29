// GitHub's public signing keys (GLOSSARY: Showcase Trust; spec 0102 decision 37): the ONE way out that a Showcase-only Installation
// allows, so a CI workflow's token can be checked. `fetchGithubKeys` is a GET of a fixed address with no request data, a timeout, a size
// cap and no redirect; the host is written here in code and is never a setting or an argument. The keys are kept an hour, and a day
// longer when GitHub cannot be reached; a failure to fetch is a refusal, never a pass. A new fetch for a key id nobody knows waits at
// least five minutes after the last one, so a flood of made-up ids cannot make this server call out. Only showcase-oidc.ts and github-connect-token.ts (spec 0144) import it
// (showcase-only-ways-out.test.ts lists it by name and checks both that and the fixed address).
import { createPublicKey, type KeyObject } from "node:crypto";

// The one address, written out in full so a search finds it. It is never built from anything else.
const JWKS_URL = "https://token.actions.githubusercontent.com/.well-known/jwks";
/** The most bytes of the key set read. */
export const JWKS_MAX_BYTES = 64 * 1024;
const FRESH_MS = 3_600_000;
const STALE_MS = 86_400_000;
const RETRY_MS = 300_000;
const TIMEOUT_MS = 5_000;
const MAX_KEYS = 20;

/** What the tests may replace: the fetch (a local double) and the clock. Nothing else about the call is open. */
export type JwksDeps = { fetch?: typeof fetch; now?: () => number };

let cache: { at: number; keys: Map<string, KeyObject> } | null = null;
let lastTry = 0;
let inflight: Promise<void> | null = null;

/** Forgets the keys held (tests). */
export function resetGithubKeysCache(): void {
  cache = null;
  lastTry = 0;
  inflight = null;
}

/** Reads a response body up to the cap; null when it is longer. */
async function readCapped(res: Response): Promise<string | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > JWKS_MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** The RSA keys of a key set, by key id: at most 20, each 2048 bits or more; anything else in the set is left out. */
function parseKeys(text: string): Map<string, KeyObject> {
  const set = JSON.parse(text) as { keys?: unknown };
  if (!Array.isArray(set.keys)) throw new Error("no keys");
  const out = new Map<string, KeyObject>();
  for (const k of set.keys.slice(0, MAX_KEYS)) {
    const j = k as Record<string, unknown>;
    if (j?.kty !== "RSA" || typeof j.kid !== "string" || j.kid.length > 128 || typeof j.n !== "string" || typeof j.e !== "string" || j.n.length > 1024 || j.e.length > 16) continue;
    if (j.alg !== undefined && j.alg !== "RS256") continue;
    try {
      const key = createPublicKey({ key: { kty: "RSA", n: j.n, e: j.e }, format: "jwk" });
      if ((key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048) out.set(j.kid, key);
    } catch { /* a key that does not parse is not one */ }
  }
  if (!out.size) throw new Error("no usable keys");
  return out;
}

/** Fetches GitHub's key set once. The only call out of the Showcase service; no data goes with it. */
async function fetchGithubKeys(deps: JwksDeps, now: number): Promise<void> {
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const res = await fetchImpl(JWKS_URL, { method: "GET", redirect: "error", headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status !== 200) throw new Error("GitHub did not answer");
  const text = await readCapped(res);
  if (text === null) throw new Error("too large");
  cache = { at: now, keys: parseKeys(text) };
}

/** The public key GitHub published under this key id, or null: unknown, or GitHub cannot be reached and what is held is over a day
 * old. Never throws. */
export async function githubKey(kid: string, deps: JwksDeps = {}): Promise<KeyObject | null> {
  const now = (deps.now ?? Date.now)();
  const held = cache?.keys.get(kid);
  if (held && cache && now - cache.at < FRESH_MS) return held;
  if (now - lastTry >= RETRY_MS) {
    lastTry = now;
    inflight = fetchGithubKeys(deps, now).catch(() => undefined).finally(() => { inflight = null; });
  }
  if (inflight) await inflight;
  if (!cache || now - cache.at >= STALE_MS) return null;
  return cache.keys.get(kid) ?? null;
}
