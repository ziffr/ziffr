// The Unlock Code's format and check (GLOSSARY: Unlock Code, Unlock Number). Pure: no database, no clock.
// `ZU1.<key id>.<payload>.<signature>`: payload is base64url JSON {n: Unlock Number, k: kit id, e?: last day}, signature is
// Ed25519 over `ziffr-unlock-v1.<key id>.<payload>`. Typed by a person, so untrusted: shape and size come first.
import { createPublicKey, verify } from "node:crypto";
import type { UnlockPublicKey } from "./unlock-keys";

/** The longest code, without white space. */
export const MAX_CODE_CHARS = 600;
/** The longest text taken as typed, white space included, before it is looked at. */
const MAX_TYPED_CHARS = 1000;

const CODE = /^ZU1\.([a-z0-9-]{1,32})\.([A-Za-z0-9_-]{1,400})\.([A-Za-z0-9_-]{86})$/;
const UNLOCK_NUMBER = /^ZF(-[2-9A-HJKMNP-TV-Z]{4}){4}$/;
const KIT_ID = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9-]{0,59}$/;

/** What a genuine code says: the last day it holds, or null for no end. */
export type CodeCheck = { ok: true; code: string; endsOn: string | null } | { ok: false; reason: "shape" | "unknown_key" | "signature" | "other_number" | "other_kit" };

const no = (reason: Exclude<CodeCheck, { ok: true }>["reason"]): CodeCheck => ({ ok: false, reason });

const day = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().startsWith(v);

/** Decoded bytes, only if `text` is their one canonical base64url spelling. */
const bytes = (text: string) => {
  const out = Buffer.from(text, "base64url");
  return out.toString("base64url") === text ? out : null;
};

function publicKey(raw: string) {
  if (bytes(raw)?.length !== 32) return null;
  return createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: raw }, format: "jwk" });
}

/** Checks a typed code against one Unlock Number and kit. Says nothing about whether its last day has passed. */
export function checkUnlockCode(typed: unknown, expect: { number: string; kitId: string }, keys: readonly UnlockPublicKey[]): CodeCheck {
  if (typeof typed !== "string" || typed.length > MAX_TYPED_CHARS) return no("shape");
  const code = typed.replace(/\s+/g, "");
  const parts = code.length <= MAX_CODE_CHARS ? CODE.exec(code) : null;
  if (!parts) return no("shape");
  const [, kid, payload, signature] = parts;
  const entry = keys.find((k) => k.kid === kid);
  const key = entry ? publicKey(entry.publicKey) : null;
  if (!key) return no("unknown_key");
  const signed = bytes(signature);
  if (!signed || !verify(null, Buffer.from(`ziffr-unlock-v1.${kid}.${payload}`, "ascii"), key, signed)) return no("signature");

  const body = bytes(payload)?.toString("utf8");
  if (body === undefined) return no("shape");
  let claims: { n?: unknown; k?: unknown; e?: unknown };
  try { claims = JSON.parse(body) ?? {}; } catch { return no("shape"); }
  const { n, k, e } = claims;
  if (typeof n !== "string" || !UNLOCK_NUMBER.test(n) || typeof k !== "string" || !KIT_ID.test(k) || (e !== undefined && !day(e))) return no("shape");
  // Exactly these fields, spelled one way: nothing extra, nothing twice.
  if (JSON.stringify({ n, k, e }) !== body) return no("shape");
  if (n !== expect.number) return no("other_number");
  if (k !== expect.kitId) return no("other_kit");
  return { ok: true, code, endsOn: day(e) ? e : null };
}
