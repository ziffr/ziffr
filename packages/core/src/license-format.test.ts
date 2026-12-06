// The License verifier (spec 0087 D4; GLOSSARY: License): every refusal has its own test, plus a valid file.
import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  buildNewerThanLicense, checkTimeAndNumber, effectiveNow, graceEndsAt, grantInput, licensePhase, verifyLicense, verifyLicenseStatic, GRACE_SECONDS, type InstallContext,
} from "./license-format";
import { signRaw, signTestLicense, TEST_KEYS, TEST_KID } from "./test-support/license-test-key";

const ID = "11111111-2222-4333-8444-555555555555";
const NOW = new Date("2027-06-01T00:00:00Z");
const nowS = Math.floor(NOW.getTime() / 1000);
const DAY = 86_400;
const kindOf = (k: string) => (k === "release_lists" ? "flag" : k === "workspaces" ? "number" : null);
const ctx = (over: Partial<InstallContext> = {}): InstallContext => ({ keys: TEST_KEYS, revokedKids: [], installationId: ID, kindOf, now: NOW, highWaterIat: 0, installed: null, ...over });
const file = (o: Partial<Parameters<typeof signTestLicense>[0]> = {}) => signTestLicense({ installationId: ID, iat: nowS - DAY, exp: nowS + 30 * DAY, ...o });
const code = (text: unknown, c = ctx()) => { const r = verifyLicense(text, c); return r.ok ? "ok" : r.code; };
const swap = (jws: string, part: 0 | 1 | 2, f: (s: string) => string) => jws.split(".").map((p, i) => (i === part ? f(p) : p)).join(".");
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

describe("a valid License", () => {
  it("verifies and keeps its grants; a trailing newline is fine", () => {
    const r = verifyLicense(`${file({ grants: [{ key: "release_lists", value: true, entry: "bundle-team@3" }, { key: "workspaces", value: -1, entry: "x@1" }, { key: "future_thing", value: 7, entry: "x@1" }] })}\n`, ctx());
    expect(r.ok && r.claims.grants.map((g) => g.key)).toEqual(["release_lists", "workspaces", "future_thing"]);
    expect(r.ok && r.same).toBe(false);
  });
  it("accepts an operator License for this Installation", () => {
    expect(code(file({ kind: "operator", grants: [{ key: "operator", value: true, entry: "operator@1" }] }))).toBe("ok");
  });
});

describe("shape, before any decoding", () => {
  it("refuses a file over 8 KB", () => expect(code("a".repeat(8193))).toBe("too_large"));
  it.each([["", "bad_shape"], ["a.b", "bad_shape"], ["a.b.c.d", "bad_shape"], ["a..c", "bad_shape"], ["a b.c.d", "bad_shape"], [42, "bad_shape"]])("refuses %j", (t, c) => expect(code(t)).toBe(c));
  it("refuses base64url that does not re-encode identically", () => {
    // "AB" decodes to one byte but re-encodes as "AA": spare bits set.
    expect(code(swap(file(), 2, () => "AB"))).toBe("bad_encoding");
  });
  it("refuses a header over 200 bytes and a payload over 6 KB", () => {
    expect(code(signRaw(JSON.stringify({ alg: "EdDSA", typ: "ziffr-license", kid: "x", pad: "y".repeat(250) }), "{}"))).toBe("header_too_large");
    expect(code(signRaw(JSON.stringify({ alg: "EdDSA", typ: "ziffr-license", kid: TEST_KID }), JSON.stringify({ pad: "y".repeat(7000) })))).toBe("too_large"); // 6 KB of payload is already past the 8 KB file cap
  });
});

describe("header", () => {
  it.each([
    ["HS256", { alg: "HS256" }], ["RS256", { alg: "RS256" }], ["none", { alg: "none" }], ["crit", { crit: ["x"] }], ["an extra key", { extra: 1 }], ["a wrong typ", { typ: "JWT" }],
  ])("refuses %s", (_n, header) => expect(code(file({ header }))).toBe("bad_header"));
  it("refuses a header that is not an object", () => expect(code(signRaw("[1,2,3]", "{}"))).toBe("bad_header"));
  it("refuses a header missing a key", () => expect(code(signRaw(JSON.stringify({ alg: "EdDSA", kid: TEST_KID }), "{}"))).toBe("bad_header"));
});

describe("key and signature", () => {
  it("refuses an unknown kid", () => expect(code(file({ kid: "nope" }))).toBe("unknown_key"));
  it("refuses a revoked kid", () => expect(code(file(), ctx({ revokedKids: [TEST_KID] }))).toBe("revoked_key"));
  it("refuses a License issued after its key's notAfter", () => expect(code(file(), ctx({ keys: [{ ...TEST_KEYS[0], notAfter: nowS - 5 * DAY }] }))).toBe("key_expired"));
  it("refuses a key that is not Ed25519", () => {
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64url");
    expect(code(file(), ctx({ keys: [{ kid: TEST_KID, publicKey: rsa, notAfter: 4e9 }] }))).toMatch(/bad_key|bad_signature/);
    expect(code(file(), ctx({ keys: [{ kid: TEST_KID, publicKey: "short", notAfter: 4e9 }] }))).toBe("bad_key");
  });
  it("refuses a file signed by another key", () => {
    const other = generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).subarray(16).toString("base64url");
    expect(code(file({ privateSeed: other }))).toBe("bad_signature");
  });
  it("refuses a tampered payload, header and signature", () => {
    const f = file();
    expect(code(swap(f, 1, (p) => b64({ ...JSON.parse(Buffer.from(p, "base64url").toString()), serial: 99 })))).toBe("bad_signature");
    expect(code(swap(f, 0, () => b64({ alg: "EdDSA", typ: "ziffr-license", kid: TEST_KID })))).toBe("ok");
    expect(code(swap(f, 0, () => b64({ kid: TEST_KID, alg: "EdDSA", typ: "ziffr-license" })))).toBe("bad_signature");
    expect(code(swap(f, 2, (s) => `${s.slice(0, -4)}AAAA`))).toBe("bad_signature");
    expect(code(swap(f, 2, () => Buffer.alloc(10).toString("base64url")))).toBe("bad_signature");
  });
  it("verifies by the exact bytes (a signature over other text is refused)", () => {
    const f = file().split(".");
    const sig = sign(null, Buffer.from("other"), generateKeyPairSync("ed25519").privateKey).toString("base64url");
    expect(code(`${f[0]}.${f[1]}.${sig}`)).toBe("bad_signature");
  });
});

describe("claims", () => {
  const base = { v: 1, iss: "ziffr", sub: { kind: "installation", id: ID }, iat: nowS - DAY, exp: nowS + 30 * DAY, jti: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", serial: 1, catalogue: 1, grants: [], packs: [] };
  const claims = (c: Record<string, unknown>) => signRaw(JSON.stringify({ alg: "EdDSA", typ: "ziffr-license", kid: TEST_KID }), JSON.stringify({ ...base, ...c }));
  it.each([
    ["v 2", { v: 2 }, "bad_claims"], ["no v", { v: undefined }, "bad_claims"], ["another iss", { iss: "evil" }, "bad_claims"],
    ["another sub kind", { sub: { kind: "workspace", id: ID } }, "bad_claims"], ["sub id not text", { sub: { kind: "operator", id: 5 } }, "bad_claims"],
    ["another Installation", { sub: { kind: "installation", id: "99999999-2222-4333-8444-555555555555" } }, "wrong_installation"],
    ["jti not a UUID", { jti: "abc" }, "bad_claims"], ["serial not whole", { serial: 1.5 }, "bad_claims"], ["serial negative", { serial: -1 }, "bad_claims"],
    ["exp before iat", { exp: nowS - 2 * DAY }, "bad_claims"], ["iat as text", { iat: "1" }, "bad_claims"],
    ["catalogue wrong", { catalogue: "x" }, "bad_claims"], ["grants not a list", { grants: {} }, "bad_claims"],
  ])("refuses %s", (_n, c, want) => expect(code(claims(c))).toBe(want));
  it("refuses a License dated more than a day ahead, and takes one dated within a day", () => {
    expect(code(claims({ iat: nowS + 2 * DAY, exp: nowS + 40 * DAY }))).toBe("not_yet_valid");
    expect(code(claims({ iat: nowS + DAY - 60, exp: nowS + 40 * DAY }))).toBe("ok");
  });
  it("measures 'ahead' from the newer of now and the high-water mark", () => {
    expect(code(claims({ iat: nowS + 2 * DAY, exp: nowS + 40 * DAY }), ctx({ highWaterIat: nowS + 3 * DAY }))).toBe("ok");
  });
  it("does not merge or inherit: a __proto__ key does nothing", () => {
    const text = signRaw(JSON.stringify({ alg: "EdDSA", typ: "ziffr-license", kid: TEST_KID }), JSON.stringify(base).replace("{", '{"__proto__":{"v":2,"grants":[{"key":"x"}]},'));
    expect(code(text)).toBe("ok");
    expect(({} as Record<string, unknown>).v).toBeUndefined();
  });
  it("refuses more than 50 grants or packs", () => {
    const many = (n: number) => Array.from({ length: n }, (_v, i) => ({ key: `k${i}`, value: true, entry: "e@1" }));
    expect(code(claims({ grants: many(51) }))).toBe("too_many");
    expect(code(claims({ grants: many(50) }))).toBe("ok");
    expect(code(claims({ packs: Array.from({ length: 51 }, (_v, i) => ({ pack: `p${i}`, seller: "s" })) }))).toBe("too_many");
  });
  it.each([["a key with a capital", "Bad"], ["a key with a space", "a b"], ["an empty key", ""], ["a 61 character key", "a".repeat(61)]])("refuses %s", (_n, key) => {
    expect(code(claims({ grants: [{ key, value: true, entry: "e@1" }] }))).toBe("bad_grant");
  });
  it("refuses a code outside the allowed characters in entry, pack or seller", () => {
    expect(code(claims({ grants: [{ key: "a", value: true, entry: "E@1" }] }))).toBe("bad_grant");
    expect(code(claims({ packs: [{ pack: "ok", seller: "Bad Seller" }] }))).toBe("bad_grant");
    expect(code(claims({ packs: [{ pack: "ok" }] }))).toBe("bad_grant");
  });
  it("refuses a duplicate grant key", () => {
    expect(code(claims({ grants: [{ key: "a", value: true, entry: "e@1" }, { key: "a", value: false, entry: "e@1" }] }))).toBe("duplicate_grant");
  });
  it.each([["null", null], ["text", "yes"], ["below -1", -2], ["above 1e9", 1_000_000_001], ["a fraction", 1.5], ["NaN as text", "NaN"]])("refuses a grant value that is %s", (_n, value) => {
    expect(code(claims({ grants: [{ key: "future_thing", value, entry: "e@1" }] }))).toBe("wrong_value");
  });
  it("refuses a value of the wrong kind for a known key, and keeps unknown keys", () => {
    expect(code(claims({ grants: [{ key: "release_lists", value: 3, entry: "e@1" }] }))).toBe("wrong_value");
    expect(code(claims({ grants: [{ key: "workspaces", value: true, entry: "e@1" }] }))).toBe("wrong_value");
    expect(code(claims({ grants: [{ key: "workspaces", value: 0, entry: "e@1" }, { key: "from_newer", value: false, entry: "e@1" }] }))).toBe("ok");
  });
  it("accepts -1 and 1e9 as numbers, the only 'no limit' being -1", () => {
    expect(code(claims({ grants: [{ key: "workspaces", value: -1, entry: "e@1" }, { key: "x", value: 1_000_000_000, entry: "e@1" }] }))).toBe("ok");
  });
  it("is static-checkable without a clock", () => expect(verifyLicenseStatic(file(), ctx()).ok).toBe(true));
});

describe("time and number", () => {
  it("is valid before its end, in grace after it, and refused once grace ended", () => {
    const f = file({ iat: nowS - 60 * DAY, exp: nowS - 5 * DAY });
    expect(code(f)).toBe("ok");
    expect(code(file({ iat: nowS - 60 * DAY, exp: nowS - 15 * DAY }))).toBe("expired");
    expect(code(file({ iat: nowS - 60 * DAY, exp: nowS + 5 * DAY }))).toBe("ok");
  });
  it("tells live, grace and ended", () => {
    const c = (exp: number) => { const r = verifyLicenseStatic(file({ iat: nowS - 90 * DAY, exp }), ctx()); if (!r.ok) throw new Error(r.code); return r.claims; };
    expect(licensePhase(c(nowS + DAY), NOW, 0)).toBe("live");
    expect(licensePhase(c(nowS - DAY), NOW, 0)).toBe("grace");
    expect(licensePhase(c(nowS - GRACE_SECONDS - 1), NOW, 0)).toBe("ended");
  });
  it("refuses a lower number, and treats the same number by its jti", () => {
    const f = file({ serial: 4, jti: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" });
    expect(code(f, ctx({ installed: { serial: 5, jti: "x" } }))).toBe("older_number");
    expect(code(f, ctx({ installed: { serial: 4, jti: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" } }))).toBe("ok");
    const same = verifyLicense(f, ctx({ installed: { serial: 4, jti: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" } }));
    expect(same.ok && same.same).toBe(true);
    expect(code(f, ctx({ installed: { serial: 4, jti: "bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee" } }))).toBe("number_reused");
    expect(code(f, ctx({ installed: { serial: 3, jti: "x" } }))).toBe("ok");
  });
  it("returns the signed claims with a time or number refusal, for the audit", () => {
    const r = verifyLicense(file({ serial: 1 }), ctx({ installed: { serial: 2, jti: "x" } }));
    expect(!r.ok && r.claims?.serial).toBe(1);
  });
});

describe("grace and rollback in the loader's inputs", () => {
  const claims = () => { const r = verifyLicenseStatic(file({ iat: nowS - 40 * DAY, exp: nowS - 10 * DAY, grants: [{ key: "release_lists", value: true, entry: "e@1" }, { key: "workspaces", value: -1, entry: "e@1" }] }), ctx()); if (!r.ok) throw new Error(r.code); return r.claims; };
  it("ends at exp + 14 days, and passes -1 as -1", () => {
    const g = grantInput(claims(), "workspaces", NOW, 0);
    expect(g.license).toEqual({ value: -1, endsAt: graceEndsAt(claims()).toISOString() });
    expect(graceEndsAt(claims()).getTime()).toBe((nowS - 10 * DAY + GRACE_SECONDS) * 1000);
    expect(grantInput(claims(), "unknown", NOW, 0).license).toBeNull();
  });
  it("never lets the clock go back past the newest License time seen", () => {
    expect(effectiveNow(new Date(0), nowS).getTime()).toBe(nowS * 1000);
    // A newer License was seen after this one's end plus grace: setting the clock back never gives the old one back.
    const old = verifyLicenseStatic(file({ iat: nowS - 100 * DAY, exp: nowS - 50 * DAY }), ctx({ now: new Date((nowS - 100 * DAY) * 1000) }));
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    const rolledBack = new Date((nowS - 80 * DAY) * 1000);
    expect(licensePhase(old.claims, rolledBack, nowS - 20 * DAY)).toBe("ended");
    expect(grantInput(old.claims, "release_lists", rolledBack, nowS - 20 * DAY).now.getTime()).toBe((nowS - 20 * DAY) * 1000);
    expect(checkTimeAndNumber(old.claims, { now: rolledBack, highWaterIat: nowS - 20 * DAY, installed: null })).toBe("expired");
  });
});

describe("the perpetual License claim `rel` (D11)", () => {
  const PERPETUAL = 4_102_444_800; // 2100-01-01, as the signer issues
  const withRel = (rel: unknown, o: Partial<Parameters<typeof signTestLicense>[0]> = {}) => file({ exp: PERPETUAL, claims: { rel }, ...o });
  const parsed = (f: string) => { const r = verifyLicenseStatic(f, ctx()); if (!r.ok) throw new Error(r.code); return r.claims; };

  it("reads a perpetual License with exp in 2100 and keeps rel", () => {
    expect(code(withRel("2028-01-01"))).toBe("ok");
    expect(parsed(withRel("2028-01-01")).rel).toBe("2028-01-01");
    expect(parsed(withRel("2028-01-01")).exp).toBe(PERPETUAL);
  });
  it("leaves a License without rel unchanged (rel is null, grants apply on any build)", () => {
    const c = parsed(file());
    expect(c.rel).toBeNull();
    expect(buildNewerThanLicense(c, "2099-12-31")).toBe(false);
    expect(grantInput(c, "release_lists", NOW, 0, "2099-12-31").license).not.toBeNull();
  });
  it.each([["month 13 and day 40", "2026-13-40"], ["no zero padding", "2026-1-1"], ["a day that does not exist", "2027-02-30"], ["a number", 20280101], ["empty", ""], ["null", null],
    ["text with a time", "2028-01-01T00:00:00Z"], ["very long", `2028-01-01${"0".repeat(5000)}`], ["an object", {}], ["before the day it was issued", "2027-05-30"]])("refuses rel that is %s", (_n, rel) => {
    expect(code(withRel(rel))).toBe("bad_release_date");
  });
  it("accepts rel on the day it was issued", () => expect(code(withRel("2027-05-31"))).toBe("ok"));
  it("refuses an operator License that carries rel, even a valid one", () => {
    expect(code(file({ kind: "operator", exp: PERPETUAL, claims: { rel: "2028-01-01" }, grants: [{ key: "operator", value: true, entry: "operator@1" }] }))).toBe("bad_release_date");
  });
  it("still drops other unknown claims", () => expect(code(file({ claims: { future_claim: "x" } }))).toBe("ok"));
  it("never starts grace for a perpetual License", () => {
    expect(licensePhase(parsed(withRel("2028-01-01")), new Date("2090-01-01T00:00:00Z"), 0)).toBe("live");
  });
  it("covers a build released before or on rel, and not one after it", () => {
    const c = parsed(withRel("2028-01-01"));
    const grant = (d: string | null) => grantInput(c, "release_lists", NOW, 0, d).license;
    expect(grant("2027-12-31")).not.toBeNull();
    expect(grant("2028-01-01")).not.toBeNull();
    expect(grant("2028-01-02")).toBeNull();
    expect(grant(null)).not.toBeNull(); // a build that is not stamped counts as covered
    expect(buildNewerThanLicense(c, "2028-01-02")).toBe(true);
    expect(buildNewerThanLicense(c, "2028-01-01")).toBe(false);
  });
  it("for a newer build grants nothing for any key, and the License stays verified", () => {
    const c = parsed(withRel("2028-01-01", { grants: [{ key: "release_lists", value: true, entry: "e@1" }, { key: "workspaces", value: -1, entry: "e@1" }] }));
    for (const k of ["release_lists", "workspaces", "unknown"]) expect(grantInput(c, k, NOW, 0, "2030-01-01").license).toBeNull();
    expect(code(withRel("2028-01-01"))).toBe("ok");
  });
  it("leaves a revoked key refused as before", () => expect(code(withRel("2028-01-01"), ctx({ revokedKids: [TEST_KID] }))).toBe("revoked_key"));
});
