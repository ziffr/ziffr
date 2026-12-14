// The handover reader of the contract (GLOSSARY: Ziffr Cloud; spec 0114a, ticket #3033) without a database: a round trip, a wrong key, any changed
// byte, expiry, the wrong Installation, a replay, a role the purpose does not allow, version 1 still accepted and an unknown version refused in words.
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyHandoverToken } from "./cloud-handover";

const KEY = Buffer.alloc(32, 7);
const AUD = "https://ziffr.example.test";
const NOW = 1_800_000_000;
// The fixture of docs/reference/cloud-api.md ("The handover", version 2), copied: the Cloud repository's reader tests copy the same text.
const V2 = { v: 2, purpose: "billing", organisation: { id: "0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10", name: "Acme Group" }, from: { id: "5d1f0a42-7c1e-4c1b-8f6a-3b9e2d4c6a11", name: "Sales" }, person: { id: "p_7Hk2", email: "anna@acme.test" }, role: "billing_owner", nonce: "AAAAAAAAAAAAAAAAAAAAAA", aud: AUD, iat: NOW, exp: NOW + 300 };
const make = (payload: object, key = KEY) => { const body = Buffer.from(JSON.stringify(payload)).toString("base64url"); return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`; };
const seen = () => { const s = new Set<string>(); return async (n: string) => (s.has(n) ? false : (s.add(n), true)); };
const check = (token: unknown, extra: { now?: number; aud?: string; key?: Buffer; takeNonce?: (n: string) => Promise<boolean> } = {}) =>
  verifyHandoverToken(token, { key: extra.key ?? KEY, aud: extra.aud ?? AUD, now: extra.now ?? NOW + 10, takeNonce: extra.takeNonce ?? seen() });

describe("verifyHandoverToken", () => {
  it("accepts a version 2 token and gives back exactly what it states", async () => {
    const r = await check(make(V2));
    expect(r).toEqual({ ok: true, payload: V2 });
  });

  it("refuses any changed byte, in the body or the mac", async () => {
    const token = make(V2);
    for (let i = 0; i < token.length; i++) {
      if (token[i] === ".") continue;
      const alt = token[i] === "A" ? "B" : "A";
      const r = await check(token.slice(0, i) + alt + token.slice(i + 1));
      expect(r.ok, `byte ${i}`).toBe(false);
    }
    expect((await check(token + "A")).ok).toBe(false);
    expect((await check(token.slice(0, -1))).ok).toBe(false);
    expect((await check(token.replace(".", ".."))).ok).toBe(false);
    expect((await check(42)).ok).toBe(false);
    expect((await check("x".repeat(5000))).ok).toBe(false);
  });

  it("refuses a wrong key, an expired token, one made for another Installation and a lifetime over five minutes", async () => {
    expect((await check(make(V2, Buffer.alloc(32, 8)))).ok).toBe(false);
    expect(await check(make(V2), { now: NOW + 301 })).toMatchObject({ ok: false, reason: expect.stringContaining("run out") });
    expect(await check(make(V2), { aud: "https://other.example.test" })).toMatchObject({ ok: false, reason: expect.stringContaining("another Installation") });
    expect((await check(make({ ...V2, exp: NOW + 301 }))).ok).toBe(false);
    expect((await check(make({ ...V2, iat: NOW + 3600, exp: NOW + 3700 }))).ok).toBe(false);
  });

  it("takes a nonce once: a replay is refused", async () => {
    const take = seen();
    expect((await check(make(V2), { takeNonce: take })).ok).toBe(true);
    expect(await check(make(V2), { takeNonce: take })).toMatchObject({ ok: false, reason: expect.stringContaining("used before") });
  });

  it("lets a Billing Owner who is not an Admin open invoices only, and needs the Organisation in version 2", async () => {
    for (const purpose of ["size", "cancel"]) expect((await check(make({ ...V2, purpose }))).ok).toBe(false);
    expect((await check(make({ ...V2, purpose: "size", role: "admin" }))).ok).toBe(true);
    expect((await check(make({ ...V2, organisation: { id: V2.organisation.id } }))).ok).toBe(false);
    expect((await check(make({ ...V2, organisation: undefined }))).ok).toBe(false);
    expect((await check(make({ ...V2, role: "owner" }))).ok).toBe(false);
    expect((await check(make({ ...V2, purpose: "refund" }))).ok).toBe(false);
  });

  it("still accepts version 1 and refuses an unknown version in words", async () => {
    const v1 = { v: 1, purpose: "size", workspace: { id: "w1", name: "Acme" }, person: V2.person, role: "owner", nonce: "BBBBBBBBBBBBBBBBBBBBBB", aud: AUD, iat: NOW, exp: NOW + 300 };
    expect((await check(make(v1))).ok).toBe(true);
    expect((await check(make({ ...v1, organisation: { id: V2.organisation.id } }))).ok).toBe(true);
    expect((await check(make({ ...v1, role: "admin" }))).ok).toBe(false);
    expect(await check(make({ ...V2, v: 3 }))).toEqual({ ok: false, reason: "This handover comes from a version this service does not know. Open the plan page again from Ziffr." });
    // An unsigned claim of a version teaches nothing: a wrong mac gets the general answer.
    expect(await check(make({ ...V2, v: 3 }, Buffer.alloc(32, 9)))).toEqual({ ok: false, reason: "This handover is not valid." });
  });
});
