// Recovery codes and the reset of a lost Second Factor against the real database (spec 0084 ticket B4): ten codes kept only as
// hashes, each usable once, new codes void the old, a code ends the factor, the same lock as wrong codes, and the reset by
// another Installation Admin with an audit line of both ids.
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { allowSecondFactorSetup } from "./admin-second-factor";
import { makeRecoveryCodes, recoveryCodesLeft, resetSecondFactorOf, useRecoveryCode } from "./admin-recovery-codes";
import { StaleSecondFactor } from "./installation-admins";

let before: { person_id: string; added_by: string | null; added_at: string }[] = [];
const people: string[] = [];
const authUsers: string[] = [];
const savedEnv = { admins: process.env.ZIFFR_INSTALLATION_ADMINS, mfa: process.env.ZIFFR_ADMIN_MFA };
const aal2 = () => ({ level: "aal2" as const, hasFactor: true, lastVerifiedAt: new Date().toISOString() });
const aal1 = { level: "aal1" as const, hasFactor: true, lastVerifiedAt: null };

beforeAll(async () => { before = ((await db().from("installation_admins").select("*")).data ?? []) as typeof before; });
afterAll(async () => {
  await db().from("installation_admins").delete().neq("person_id", "");
  if (before.length) await db().from("installation_admins").insert(before);
});
beforeEach(async () => {
  delete process.env.ZIFFR_INSTALLATION_ADMINS;
  process.env.ZIFFR_ADMIN_MFA = "required";
  await db().from("installation_admins").delete().neq("person_id", "");
});
afterEach(async () => {
  vi.restoreAllMocks();
  if (savedEnv.admins === undefined) delete process.env.ZIFFR_INSTALLATION_ADMINS; else process.env.ZIFFR_INSTALLATION_ADMINS = savedEnv.admins;
  if (savedEnv.mfa === undefined) delete process.env.ZIFFR_ADMIN_MFA; else process.env.ZIFFR_ADMIN_MFA = savedEnv.mfa;
  for (const u of authUsers.splice(0)) await db().auth.admin.deleteUser(u);
  await db().from("installation_admins").delete().in("person_id", people);
  if (people.length) await db().from("profiles").delete().in("id", people.splice(0));
});

async function admin() {
  const id = `t-${randomUUID()}`;
  people.push(id);
  expect((await db().from("profiles").insert({ id, name: "Admin", role: "", color: "#000", email: `${id.slice(2, 10)}@example.test` })).error).toBeNull();
  expect((await db().from("installation_admins").insert({ person_id: id })).error).toBeNull();
  return id;
}
const kinds = async (id: string, kind: string) => (await db().from("installation_audit_events").select("kind, subject, actor_id").eq("actor_id", id).eq("kind", kind)).data ?? [];

describe("makeRecoveryCodes", () => {
  it("gives ten codes once, keeps only hashes, and voids the earlier ones", async () => {
    const a = await admin();
    const first = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    expect(first).toHaveLength(10);
    const { data } = await db().from("second_factor_recovery_codes").select("code_hash").eq("person_id", a);
    expect(data).toHaveLength(10);
    for (const code of first) for (const row of data!) expect(row.code_hash).not.toContain(code.replace(/-/g, ""));
    const second = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    expect(await recoveryCodesLeft({ personId: a, assurance: aal1 })).toBe(10);
    expect(await useRecoveryCode({ personId: a, assurance: aal1 }, null, first[0])).toBe("wrong");
    expect(await useRecoveryCode({ personId: a, assurance: aal1 }, null, second[0])).toBe("ok");
  });
  it("refuses a non-admin, a session without a recent code, and one without a factor", async () => {
    const a = await admin();
    await expect(makeRecoveryCodes({ personId: `t-${randomUUID()}`, assurance: aal2() })).rejects.toBeInstanceOf(Forbidden);
    await expect(makeRecoveryCodes({ personId: a, assurance: aal1 })).rejects.toBeInstanceOf(Refused);
    await expect(makeRecoveryCodes({ personId: a, assurance: { level: "aal2", hasFactor: true, lastVerifiedAt: null } })).rejects.toBeInstanceOf(Refused);
    await expect(makeRecoveryCodes({ personId: a, assurance: { level: "aal1", hasFactor: false, lastVerifiedAt: null } })).rejects.toBeInstanceOf(Refused);
  });
});

describe("useRecoveryCode", () => {
  // A fresh address per run: the limit of 20 tries an hour per address would otherwise trip on repeated runs.
  const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
  it("works once and voids the others, and writes audit lines without the code", async () => {
    const a = await admin();
    const codes = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    const actor = { personId: a, assurance: aal1 };
    expect(await useRecoveryCode(actor, ip, codes[3].toLowerCase())).toBe("ok");
    expect(await useRecoveryCode(actor, ip, codes[3])).toBe("wrong");
    expect(await useRecoveryCode(actor, ip, codes[4])).toBe("wrong");
    expect(await recoveryCodesLeft(actor)).toBe(0);
    expect(await kinds(a, "second_factor.recovered")).toHaveLength(1);
    expect(await kinds(a, "second_factor.verified")).toHaveLength(1);
    const { data } = await db().from("installation_audit_events").select("subject, actor_name, kind").eq("actor_id", a);
    expect(JSON.stringify(data)).not.toContain(codes[3].replace(/-/g, ""));
  });
  it("counts a wrong code as an attempt and locks after five, even for a right one", async () => {
    const a = await admin();
    const codes = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    const actor = { personId: a, assurance: aal1 };
    for (let i = 0; i < 5; i++) expect(await useRecoveryCode(actor, null, "ABCD-EFGH-JKMN")).toBe("wrong");
    expect(await kinds(a, "second_factor.tried")).toHaveLength(5);
    expect(await useRecoveryCode(actor, null, codes[0])).toBe("locked");
    expect(await recoveryCodesLeft(actor)).toBe(10);
  });
  it("reads a code of the wrong shape as wrong without counting it", async () => {
    const a = await admin();
    expect(await useRecoveryCode({ personId: a, assurance: aal1 }, null, "123456")).toBe("wrong");
    expect(await kinds(a, "second_factor.tried")).toHaveLength(0);
  });
  it("gives nothing to someone who is not an Installation Admin", async () => {
    await admin();
    await expect(useRecoveryCode({ personId: `t-${randomUUID()}`, assurance: aal1 }, null, "ABCD-EFGH-JKMN")).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("resetSecondFactorOf", () => {
  it("needs the asker's fresh code, another person, and an Installation Admin to reset", async () => {
    const a = await admin(), b = await admin();
    await expect(resetSecondFactorOf({ personId: a, assurance: { level: "aal2", hasFactor: true, lastVerifiedAt: null } }, b)).rejects.toBeInstanceOf(StaleSecondFactor);
    await expect(resetSecondFactorOf({ personId: `t-${randomUUID()}`, assurance: aal2() }, b)).rejects.toBeInstanceOf(Forbidden);
    await expect(resetSecondFactorOf({ personId: a, assurance: aal2() }, a)).rejects.toBeInstanceOf(Refused);
    const outsider = `t-${randomUUID()}`;
    people.push(outsider);
    await db().from("profiles").insert({ id: outsider, name: "Outsider", role: "", color: "#000" }).throwOnError();
    await expect(resetSecondFactorOf({ personId: a, assurance: aal2() }, outsider)).rejects.toBeInstanceOf(Refused);
  });
  it("removes the person's codes and writes one line holding both ids", async () => {
    const a = await admin(), b = await admin();
    await makeRecoveryCodes({ personId: b, assurance: aal2() });
    await resetSecondFactorOf({ personId: a, assurance: aal2() }, b);
    expect(await recoveryCodesLeft({ personId: b, assurance: aal1 })).toBe(0);
    const lines = await kinds(a, "second_factor.reset");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actor_id: a, subject: b });
  });
});

describe("a step that fails halfway", () => {
  /** An admin whose sign-in account exists, with the authentication service's factor listing made to fail. */
  async function withBrokenAuth() {
    const id = await admin();
    const { data } = await db().auth.admin.createUser({ email: `${id.slice(2, 10)}@example.test`, password: randomUUID(), email_confirm: true });
    authUsers.push(data.user!.id);
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", id).throwOnError();
    vi.spyOn(db().auth.admin.mfa, "listFactors").mockResolvedValue({ data: null, error: new Error("down") } as never);
    return id;
  }
  it("gives the recovery code back when the factors could not be ended", async () => {
    const a = await withBrokenAuth();
    const codes = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    const actor = { personId: a, assurance: aal1 };
    await expect(useRecoveryCode(actor, `203.0.113.${Math.floor(Math.random() * 250) + 1}`, codes[0])).rejects.toThrow();
    expect(await recoveryCodesLeft(actor)).toBe(10);
    expect(await kinds(a, "second_factor.recovered")).toHaveLength(0);
  });
  it("keeps the recovery code spent and writes an audit line when the step failed after a change", async () => {
    const a = await withBrokenAuth();
    vi.restoreAllMocks();
    const codes = await makeRecoveryCodes({ personId: a, assurance: aal2() });
    const actor = { personId: a, assurance: aal1 };
    vi.spyOn(db().auth.admin.mfa, "listFactors").mockResolvedValue({ data: { factors: [{ id: "f1" }, { id: "f2" }] }, error: null } as never);
    const del = vi.spyOn(db().auth.admin.mfa, "deleteFactor");
    del.mockResolvedValueOnce({ data: {}, error: null } as never).mockResolvedValueOnce({ data: null, error: new Error("down") } as never);
    await expect(useRecoveryCode(actor, `203.0.113.${Math.floor(Math.random() * 250) + 1}`, codes[0])).rejects.toThrow(/did not finish/);
    expect(await recoveryCodesLeft(actor)).toBe(9);
    expect(await kinds(a, "second_factor.recovery_failed")).toHaveLength(1);
    expect(await kinds(a, "second_factor.recovered")).toHaveLength(0);
  });
  it("writes no reset when the audit line cannot be written", async () => {
    const a = await admin(), b = await admin();
    await makeRecoveryCodes({ personId: b, assurance: aal2() });
    const real = db().from.bind(db());
    vi.spyOn(db(), "from").mockImplementation(((table: string) => (table === "installation_audit_events" ? { insert: async () => ({ error: { code: "x" } }) } : real(table))) as never);
    await expect(resetSecondFactorOf({ personId: a, assurance: aal2() }, b)).rejects.toBeDefined();
    vi.restoreAllMocks();
    expect(await recoveryCodesLeft({ personId: b, assurance: aal1 })).toBe(10);
  });
  it("says the reset did not finish, in the audit too, when ending the factors fails", async () => {
    const a = await admin(), b = await withBrokenAuth();
    await expect(resetSecondFactorOf({ personId: a, assurance: aal2() }, b)).rejects.toThrow(/did not finish/);
    expect(await kinds(a, "second_factor.reset_failed")).toHaveLength(1);
  });
});

/** The six digits an authenticator app would show now for a base32 secret. */
function totp(secret: string) {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(step).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

describe("ending the authenticator app at the authentication service", () => {
  /** An admin with a verified authenticator app and codes; null where the stack has authenticator apps off. */
  async function withFactor() {
    const id = await admin();
    const email = `${id.slice(2, 10)}@example.test`, password = randomUUID();
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    authUsers.push(data.user!.id);
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", id).throwOnError();
    const auth = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }).auth;
    expect((await auth.signInWithPassword({ email, password })).error).toBeNull();
    const { data: factor, error } = await auth.mfa.enroll({ factorType: "totp" });
    if (error?.code === "mfa_totp_enroll_not_enabled" && !process.env.CI) return null;
    expect(error).toBeNull();
    expect(await allowSecondFactorSetup({ personId: id, assurance: { level: "aal1", hasFactor: false, lastVerifiedAt: null, signedInAt: new Date().toISOString() } }, factor!.id)).toBe(true);
    expect((await auth.mfa.challengeAndVerify({ factorId: factor!.id, code: totp(factor!.totp.secret) })).error).toBeNull();
    return { id, authId: data.user!.id };
  }
  const factorsOf = async (authId: string) => ((await db().auth.admin.mfa.listFactors({ userId: authId })).data?.factors ?? []).length;

  it("a recovery code removes the factor", async (ctx) => {
    const e = await withFactor();
    if (!e) return ctx.skip();
    const codes = await makeRecoveryCodes({ personId: e.id, assurance: aal2() });
    expect(await factorsOf(e.authId)).toBe(1);
    expect(await useRecoveryCode({ personId: e.id, assurance: aal1 }, null, codes[0])).toBe("ok");
    expect(await factorsOf(e.authId)).toBe(0);
  });
  it("a reset by another admin removes the factor", async (ctx) => {
    const e = await withFactor();
    if (!e) return ctx.skip();
    const other = await admin();
    await resetSecondFactorOf({ personId: other, assurance: aal2() }, e.id);
    expect(await factorsOf(e.authId)).toBe(0);
  });
});

describe("ending every session", () => {
  /** An admin with an account signed in twice (two sessions); needs no authenticator app. */
  async function twoSessions() {
    const id = await admin();
    const email = `${id.slice(2, 10)}@example.test`, password = randomUUID();
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    authUsers.push(data.user!.id);
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", id).throwOnError();
    const client = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }).auth;
    const one = client(), two = client();
    const a = await one.signInWithPassword({ email, password }), b = await two.signInWithPassword({ email, password });
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    return { id, other: b.data.session!.refresh_token, mine: a.data.session!.refresh_token, fresh: client() };
  }
  it("a reset by another admin ends the person's other sessions", async () => {
    const e = await twoSessions(), other = await admin();
    expect((await e.fresh.refreshSession({ refresh_token: e.other })).error).toBeNull(); // a live session before the reset
    const live = (await e.fresh.getSession()).data.session!.refresh_token;
    await resetSecondFactorOf({ personId: other, assurance: aal2() }, e.id);
    expect((await e.fresh.refreshSession({ refresh_token: live })).error).not.toBeNull();
    expect((await e.fresh.refreshSession({ refresh_token: e.mine })).error).not.toBeNull();
  });
  it("a recovery code ends all sessions of the person", async () => {
    const e = await twoSessions();
    const codes = await makeRecoveryCodes({ personId: e.id, assurance: aal2() });
    expect(await useRecoveryCode({ personId: e.id, assurance: aal1 }, null, codes[0])).toBe("ok");
    expect((await e.fresh.refreshSession({ refresh_token: e.other })).error).not.toBeNull();
    expect((await e.fresh.refreshSession({ refresh_token: e.mine })).error).not.toBeNull();
  });
});
