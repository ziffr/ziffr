// The License file's format and its verifier (spec 0087 D4; GLOSSARY: License, Installation ID). A License is a compact JWS
// (`base64url(header).base64url(payload).base64url(signature)`), Ed25519 only, read with node:crypto and no JWT library.
// Pure: no database, no clock of its own, no key list of its own (the caller passes them), so it can be tested on its own.
// The file is untrusted input: every size and shape is checked BEFORE a byte is decoded or the signature is looked at, and a
// refusal changes nothing (the caller stores nothing). A refusal never means "everything on": it only means "this file is no License".
import { createHash, createPublicKey, verify } from "node:crypto";

/** The longest upload, in characters, before anything is decoded. */
export const MAX_FILE_CHARS = 8 * 1024;
/** The longest header and payload, in decoded bytes. */
export const MAX_HEADER_BYTES = 200;
/** The longest payload, in decoded bytes. */
export const MAX_PAYLOAD_BYTES = 6 * 1024;
/** The most grants and the most Packs one License may carry. */
export const MAX_GRANTS = 50;
/** The most Packs one License may name. */
export const MAX_PACKS = 50;
/** A key or code: 1 to 60 characters of these. */
export const CODE_PATTERN = /^[a-z0-9_@.:-]{1,60}$/;
/** The biggest whole number a grant may hold, and the one value that means "no limit" (the only way a License says it). */
export const GRANT_NUMBER_MAX = 1_000_000_000;
/** The one value that means "no limit". */
export const GRANT_NO_LIMIT = -1;
/** After its end a License still counts this long (D2/D4), in seconds. */
export const GRACE_SECONDS = 14 * 86_400;
/** How far ahead of the newest time this Installation has seen a License's issue time may be, in seconds. */
export const ISSUED_AHEAD_SECONDS = 86_400;

/** Why a file was refused: a code that is safe to store and show (never any of the file's text). */
export const LICENSE_REFUSALS = {
  too_large: "The file is too large to be a License.",
  bad_shape: "This is not a License file.",
  bad_encoding: "This is not a License file (the text is not written the way a License is).",
  header_too_large: "This is not a License file (its header is too large).",
  payload_too_large: "This is not a License file (its body is too large).",
  bad_header: "This is not a License this Ziffr can read (its header is not one it accepts).",
  unknown_key: "This License was signed with a key this Ziffr does not know. Update Ziffr, or ask for a new License.",
  revoked_key: "This License was signed with a key that is no longer trusted. Ask for a new License.",
  key_expired: "This License was signed with a key that had run out when it was made.",
  bad_key: "This Ziffr cannot use the key this License names.",
  bad_signature: "This License is not genuine: it was changed, or not signed by Ziffr.",
  bad_claims: "This is not a License this Ziffr can read (a field is missing or wrong).",
  wrong_installation: "This License is for another Ziffr.",
  not_yet_valid: "This License is dated too far ahead. Check this computer's clock, or ask for a new License.",
  expired: "This License ended more than 14 days ago.",
  older_number: "This Installation already has a newer License.",
  number_reused: "This Installation already has a different License with the same number.",
  too_many: "This License lists too many entries.",
  bad_grant: "This License holds a value this Ziffr cannot read.",
  duplicate_grant: "This License names the same feature twice.",
  wrong_value: "This License holds a value of the wrong kind for a feature.",
  bad_release_date: "This License names a release date this Ziffr cannot accept.",
} as const;
/** A refusal code. */
export type LicenseRefusal = keyof typeof LICENSE_REFUSALS;

/** A public key the verifier trusts: its id, the raw 32 bytes (base64url) and when it stops being valid for new Licenses (unix seconds). */
export type LicensePublicKey = { kid: string; publicKey: string; notAfter: number };

/** One grant as the file holds it: a registry key, a boolean or whole number (-1 is no limit), and the Catalogue Entry it came from. */
export type LicenseGrant = { key: string; value: boolean | number; entry: string };
/** One Pack a License names. */
export type LicensePack = { pack: string; seller: string };

/** A License's claims after every check. Unknown claim fields are dropped, not kept. */
export type LicenseClaims = {
  v: 1; iss: "ziffr"; sub: { kind: "installation" | "operator"; id: string };
  iat: number; exp: number; jti: string; serial: number; catalogue: number | null;
  /** The last Ziffr release date a perpetual License covers (YYYY-MM-DD, UTC), or null for a License without one (D11). */
  rel: string | null;
  grants: LicenseGrant[]; packs: LicensePack[];
};

/** What the checks that do not depend on the clock need to know. */
export type StaticContext = {
  keys: readonly LicensePublicKey[];
  revokedKids: readonly string[];
  /** This Installation's ID. */
  installationId: string;
  /** "flag" or "number" for a key the registry defines, null for one it does not (kept, shown as from a newer Ziffr). */
  kindOf: (key: string) => "flag" | "number" | null;
};
/** What an installation also needs: the clock and what is already installed. */
export type InstallContext = StaticContext & {
  now: Date;
  /** The newest verified `iat` this Installation has seen, unix seconds (0 for none). */
  highWaterIat: number;
  /** The License held now, by its number and id, or null. */
  installed: { serial: number; jti: string } | null;
};

const BASE64URL_PART = /^[A-Za-z0-9_-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
/** A real calendar date written YYYY-MM-DD, nothing before or after (so 2026-02-30 and 2026-1-1 are not). */
const isoDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};
const code = (v: unknown): v is string => typeof v === "string" && CODE_PATTERN.test(v);

/** The time rule: the newer of the clock and the newest License time seen, so a clock set back never gives the past back. */
export function effectiveNow(now: Date, highWaterIat: number): Date {
  return new Date(Math.max(now.getTime(), Math.max(0, highWaterIat) * 1000));
}

/** A License's end in grace: end plus 14 days, as the resolver's end date (grace lives here, never in the resolver). */
export function graceEndsAt(claims: Pick<LicenseClaims, "exp">): Date {
  return new Date((claims.exp + GRACE_SECONDS) * 1000);
}

/** Decodes one base64url part that must re-encode to the same text (no stray bits, no padding, no alternative spellings). */
function decodePart(part: string): Buffer | null {
  const bytes = Buffer.from(part, "base64url");
  return bytes.toString("base64url") === part ? bytes : null;
}

/** Ed25519 public key from its raw 32 bytes (base64url), or null when it is not one. */
function importKey(rawBase64url: string) {
  const raw = decodePart(rawBase64url);
  if (!raw || raw.length !== 32) return null;
  // The fixed SPKI prefix of an Ed25519 key (RFC 8410) followed by the raw key.
  const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]);
  try {
    const k = createPublicKey({ key: der, format: "der", type: "spki" });
    return k.asymmetricKeyType === "ed25519" ? k : null;
  } catch {
    return null;
  }
}

/** The result of the checks that do not depend on the clock. */
export type StaticResult = { ok: true; claims: LicenseClaims; kid: string } | { ok: false; code: LicenseRefusal };
const no = (c: LicenseRefusal): { ok: false; code: LicenseRefusal } => ({ ok: false, code: c });

/** A hash of the text, to remember a verified file by (never the text itself). */
export function licenseHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Everything about a file that does not depend on the clock: shape, header, key, signature and claims. */
export function verifyLicenseStatic(text: unknown, ctx: StaticContext): StaticResult {
  // 1. Shape, before any decoding.
  if (typeof text !== "string") return no("bad_shape");
  if (text.length > MAX_FILE_CHARS) return no("too_large");
  const trimmed = text.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts.every((p) => p.length > 0 && BASE64URL_PART.test(p))) return no("bad_shape");
  const [h64, p64, s64] = parts;
  // The longest text a header or payload of the allowed size can have, so an oversize part is refused before it is decoded.
  if (h64.length > Math.ceil((MAX_HEADER_BYTES * 4) / 3) + 1) return no("header_too_large");
  if (p64.length > Math.ceil((MAX_PAYLOAD_BYTES * 4) / 3) + 1) return no("payload_too_large");
  const hBytes = decodePart(h64);
  const pBytes = decodePart(p64);
  const sBytes = decodePart(s64);
  if (!hBytes || !pBytes || !sBytes) return no("bad_encoding");
  if (hBytes.length > MAX_HEADER_BYTES) return no("header_too_large");
  if (pBytes.length > MAX_PAYLOAD_BYTES) return no("payload_too_large");

  // 2. Header: exactly alg, typ, kid; EdDSA only (this refuses none, HS256, RS256 and crit alike).
  let header: unknown;
  try { header = JSON.parse(hBytes.toString("utf8")); } catch { return no("bad_header"); }
  if (!isRecord(header)) return no("bad_header");
  const hk = Object.keys(header).sort();
  if (hk.length !== 3 || hk[0] !== "alg" || hk[1] !== "kid" || hk[2] !== "typ") return no("bad_header");
  if (header.alg !== "EdDSA" || header.typ !== "ziffr-license" || !code(header.kid)) return no("bad_header");
  const kid = header.kid;

  // 3. Key: known, not revoked, an Ed25519 key, and the signature over the exact bytes.
  if (ctx.revokedKids.includes(kid)) return no("revoked_key");
  const entry = ctx.keys.find((k) => k.kid === kid);
  if (!entry) return no("unknown_key");
  const key = importKey(entry.publicKey);
  if (!key) return no("bad_key");
  let genuine = false;
  try { genuine = sBytes.length === 64 && verify(null, Buffer.from(`${h64}.${p64}`, "ascii"), key, sBytes); } catch { genuine = false; }
  if (!genuine) return no("bad_signature");

  // 4. Claims (only now that the file is known to be Ziffr's).
  let raw: unknown;
  try { raw = JSON.parse(pBytes.toString("utf8")); } catch { return no("bad_claims"); }
  if (!isRecord(raw)) return no("bad_claims");
  if (!own(raw, "v") || raw.v !== 1 || !own(raw, "iss") || raw.iss !== "ziffr") return no("bad_claims");
  const sub = own(raw, "sub") ? raw.sub : null;
  if (!isRecord(sub) || !own(sub, "kind") || !own(sub, "id") || (sub.kind !== "installation" && sub.kind !== "operator") || typeof sub.id !== "string") return no("bad_claims");
  if (sub.id !== ctx.installationId) return no("wrong_installation");
  const { jti, serial, iat, exp } = raw as Record<string, unknown>;
  if (!own(raw, "jti") || typeof jti !== "string" || !UUID.test(jti)) return no("bad_claims");
  if (!own(raw, "serial") || !whole(serial, 0, Number.MAX_SAFE_INTEGER)) return no("bad_claims");
  if (!own(raw, "iat") || !own(raw, "exp") || !whole(iat, 0, 4_102_444_800) || !whole(exp, 0, 4_102_444_800)) return no("bad_claims");
  if (exp <= iat) return no("bad_claims");
  if (iat > entry.notAfter) return no("key_expired");
  const catalogue = own(raw, "catalogue") && raw.catalogue !== undefined ? raw.catalogue : null;
  if (catalogue !== null && !whole(catalogue, 0, GRANT_NUMBER_MAX)) return no("bad_claims");

  // `rel` (D11): only a perpetual installation License carries it; an operator License never does (hosted is never perpetual).
  let rel: string | null = null;
  if (own(raw, "rel") && raw.rel !== undefined) {
    if (sub.kind === "operator" || !isoDate(raw.rel) || raw.rel < new Date(iat * 1000).toISOString().slice(0, 10)) return no("bad_release_date");
    rel = raw.rel;
  }

  const grantsRaw = own(raw, "grants") ? raw.grants : [];
  const packsRaw = own(raw, "packs") ? raw.packs : [];
  if (!Array.isArray(grantsRaw) || !Array.isArray(packsRaw)) return no("bad_claims");
  if (grantsRaw.length > MAX_GRANTS || packsRaw.length > MAX_PACKS) return no("too_many");
  const seen = new Set<string>();
  const grants: LicenseGrant[] = [];
  for (const g of grantsRaw) {
    if (!isRecord(g) || !own(g, "key") || !own(g, "value") || !own(g, "entry") || !code(g.key) || !code(g.entry)) return no("bad_grant");
    if (seen.has(g.key)) return no("duplicate_grant");
    seen.add(g.key);
    const value = g.value;
    // null is refused: -1 is the one way to say no limit.
    if (typeof value !== "boolean" && !whole(value, GRANT_NO_LIMIT, GRANT_NUMBER_MAX)) return no("wrong_value");
    const kind = ctx.kindOf(g.key);
    if ((kind === "flag" && typeof value !== "boolean") || (kind === "number" && typeof value !== "number")) return no("wrong_value");
    grants.push({ key: g.key, value, entry: g.entry });
  }
  const packs: LicensePack[] = [];
  for (const p of packsRaw) {
    if (!isRecord(p) || !own(p, "pack") || !own(p, "seller") || !code(p.pack) || !code(p.seller)) return no("bad_grant");
    packs.push({ pack: p.pack, seller: p.seller });
  }
  return { ok: true, kid, claims: { v: 1, iss: "ziffr", sub: { kind: sub.kind, id: sub.id }, iat, exp, jti, serial, catalogue, rel, grants, packs } };
}

/** The checks that depend on the clock and on what is installed; null when the License passes them. */
export function checkTimeAndNumber(claims: LicenseClaims, ctx: Pick<InstallContext, "now" | "highWaterIat" | "installed">): LicenseRefusal | null {
  const eff = effectiveNow(ctx.now, ctx.highWaterIat).getTime();
  if (claims.iat * 1000 > eff + ISSUED_AHEAD_SECONDS * 1000) return "not_yet_valid";
  if (graceEndsAt(claims).getTime() <= eff) return "expired";
  const have = ctx.installed;
  if (have) {
    if (claims.serial < have.serial) return "older_number";
    if (claims.serial === have.serial && claims.jti !== have.jti) return "number_reused";
  }
  return null;
}

/** The whole verdict on an uploaded file. `same` is true when it is the License already held (nothing to do, not a refusal). */
export type LicenseVerdict = { ok: true; claims: LicenseClaims; kid: string; same: boolean } | { ok: false; code: LicenseRefusal; claims?: LicenseClaims };

/** Verifies an uploaded file against the key list, this Installation's ID, the clock and what is installed. Changes nothing. */
export function verifyLicense(text: unknown, ctx: InstallContext): LicenseVerdict {
  const s = verifyLicenseStatic(text, ctx);
  if (!s.ok) return s;
  const refusal = checkTimeAndNumber(s.claims, ctx);
  // The claims of a refused file are given only once its signature held, so the audit may name its id and number.
  if (refusal) return { ok: false, code: refusal, claims: s.claims };
  const same = ctx.installed !== null && ctx.installed.serial === s.claims.serial && ctx.installed.jti === s.claims.jti;
  return { ok: true, claims: s.claims, kid: s.kid, same };
}

/** Whether this build is newer than the License covers (D11): the License has a `rel` and the build's release date (YYYY-MM-DD, UTC)
 * is after it. A build with no stamped date (development, tests) counts as covered. */
export function buildNewerThanLicense(claims: Pick<LicenseClaims, "rel">, buildReleaseDate: string | null): boolean {
  return claims.rel !== null && buildReleaseDate !== null && buildReleaseDate > claims.rel;
}

/** What the resolver is given for one key: the value and its end (end plus grace), and the time to judge it by. null when the
 * License does not name the key (or names one the registry does not know), and for every key when this build is newer than the
 * License covers (D11): it then grants nothing beyond the free defaults, and nothing that exists is removed. */
export function grantInput(claims: LicenseClaims, key: string, now: Date, highWaterIat: number, buildReleaseDate: string | null = null): { license: { value: boolean | number; endsAt: string } | null; now: Date } {
  const eff = effectiveNow(now, Math.max(highWaterIat, claims.iat));
  const g = buildNewerThanLicense(claims, buildReleaseDate) ? undefined : claims.grants.find((x) => x.key === key);
  return { license: g ? { value: g.value, endsAt: graceEndsAt(claims).toISOString() } : null, now: eff };
}

/** Where a License is: live, in its 14 days of grace, or ended. */
export function licensePhase(claims: LicenseClaims, now: Date, highWaterIat: number): "live" | "grace" | "ended" {
  const eff = effectiveNow(now, Math.max(highWaterIat, claims.iat)).getTime();
  if (eff < claims.exp * 1000) return "live";
  return eff < graceEndsAt(claims).getTime() ? "grace" : "ended";
}
