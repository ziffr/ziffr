// The proof-of-work lever of the Access Word's front page (GLOSSARY: Access Word; spec 0101 decision 34, the Turnstile lever of ADR 0016
// kept in reserve): when an Installation Admin sets ZIFFR_SHOWCASE_WORK_BITS above 0, the form must come back with a small puzzle solved
// by the visitor's browser, which costs a phone a moment and a flood of guesses a great deal.
// SECURITY: stateless. The challenge is "expiry.random.mac" with the mac keyed from the service's own secret, so the server stores
// nothing and trusts only its own challenges. A solved challenge may be used again for ten minutes: it slows guessing, it does not
// replace the per-address limit (wrong tries are still counted, and a word has about 100 random bits). A wrong shape fails; nothing throws.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";

/** Seconds a challenge may be solved in. */
const LIFETIME_S = 600;
/** The hardest the lever may be set (a phone solves 2^bits hashes on average); more is refused as a setting. */
export const WORK_BITS_MAX = 22;

const key = () => createHmac("sha256", "ziffr-showcase-work").update(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").digest();
const macOf = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

/** The difficulty now: 0 (off, the default) to 22 leading zero bits. Read from the Installation settings on every use. */
export async function workBits(): Promise<number> {
  const { data } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_WORK_BITS").maybeSingle();
  const n = Number(String(data?.value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= WORK_BITS_MAX ? n : 0;
}

/** A fresh challenge for a page to hand to the visitor's browser. */
export function newWorkChallenge(now = Date.now()): string {
  const body = `${Math.floor(now / 1000) + LIFETIME_S}.${randomBytes(12).toString("base64url")}`;
  return `${body}.${macOf(body)}`;
}

/** Leading zero bits of a SHA-256 digest. */
function zeroBits(d: Buffer): number {
  let n = 0;
  for (const b of d) {
    if (b === 0) { n += 8; continue; }
    n += Math.clz32(b) - 24;
    break;
  }
  return n;
}

/** Whether `nonce` solves `challenge` at `bits`: the challenge is ours and not over, and sha256("challenge:nonce") starts with enough zero bits. */
export function checkWork(challenge: unknown, nonce: unknown, bits: number, now = Date.now()): boolean {
  if (typeof challenge !== "string" || typeof nonce !== "string" || challenge.length > 120 || nonce.length > 40 || !/^[A-Za-z0-9_-]+$/.test(nonce)) return false;
  const parts = challenge.split(".");
  if (parts.length !== 3 || !/^\d{1,12}$/.test(parts[0])) return false;
  const body = `${parts[0]}.${parts[1]}`;
  const want = Buffer.from(macOf(body));
  const got = Buffer.from(parts[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
  if (Number(parts[0]) * 1000 < now) return false;
  return zeroBits(createHash("sha256").update(`${challenge}:${nonce}`).digest()) >= bits;
}
