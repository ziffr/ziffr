// The signed session token (HMAC, about 30 minutes) a visitor gets after Turnstile. It names a random session id and an
// expiry and nothing else; the service keeps all state in its own table (spec 0099, layer 1).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** How long a session token lives, in seconds. */
export const SESSION_TTL_S = 30 * 60;

const sign = (payload: string, secret: string): string => createHmac("sha256", secret).update(payload).digest("base64url");

/** Makes a token `<payload>.<mac>`; the payload is `<sessionId>.<expiryUnixSeconds>`. */
export function issueToken(secret: string, now = Date.now()): { token: string; sessionId: string; expiresAt: number } {
  const sessionId = randomBytes(12).toString("base64url");
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_S;
  const payload = `${sessionId}.${expiresAt}`;
  return { token: `${payload}.${sign(payload, secret)}`, sessionId, expiresAt };
}

/** Checks a token's shape, mac (constant time) and expiry; returns the session id, or null for anything else. */
export function verifyToken(token: unknown, secret: string, now = Date.now()): string | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [sessionId, exp, mac] = parts;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(sessionId) || !/^\d{1,12}$/.test(exp)) return null;
  const want = Buffer.from(sign(`${sessionId}.${exp}`, secret));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return Number(exp) * 1000 > now ? sessionId : null;
}
