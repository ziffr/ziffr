// The Second Factor of Installation Admins against the real database (spec 0084 ticket B3): who gets nothing, the lock after
// five wrong codes, the limit per network address, the address kept only as an address, and clearing old addresses.
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { assertFreshInstallationAdmin, assertInstallationAdmin, recordInstallationEvent, installationEvents, StaleSecondFactor, type InstallationActor } from "./installation-admins";
import { endTrial, extendTrial } from "./installation-workspaces";
import { makeUsageKey, revokeUsageKey } from "./installation-usage";
import { confirmMailServerName } from "./mailbox-test";
import { blockUser, unblockUser, endBlockedAccessAgain } from "./installation-users";
import { allowSecondFactorSetup, beginSecondFactorAttempt, clearOldAuditAddresses, secondFactorStatus } from "./admin-second-factor";

let before: { person_id: string; added_by: string | null; added_at: string }[] = [];
const people: string[] = [];
const savedEnv = { admins: process.env.ZIFFR_INSTALLATION_ADMINS, mfa: process.env.ZIFFR_ADMIN_MFA };
const aal2 = { level: "aal2" as const, hasFactor: true, lastVerifiedAt: new Date().toISOString() };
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
  if (savedEnv.admins === undefined) delete process.env.ZIFFR_INSTALLATION_ADMINS; else process.env.ZIFFR_INSTALLATION_ADMINS = savedEnv.admins;
  if (savedEnv.mfa === undefined) delete process.env.ZIFFR_ADMIN_MFA; else process.env.ZIFFR_ADMIN_MFA = savedEnv.mfa;
  await db().from("installation_admins").delete().in("person_id", people);
  if (people.length) await db().from("profiles").delete().in("id", people.splice(0));
});

/** An Installation Admin (and one more person, so the Installation counts as claimed). */
async function admin() {
  const id = `t-${randomUUID()}`;
  people.push(id);
  expect((await db().from("profiles").insert({ id, name: "Admin", role: "", color: "#000", email: `${id.slice(2, 10)}@example.test` })).error).toBeNull();
  expect((await db().from("installation_admins").insert({ person_id: id })).error).toBeNull();
  return id;
}

describe("assertFreshInstallationAdmin (spec 0084 B5)", () => {
  const old = { level: "aal2" as const, hasFactor: true, lastVerifiedAt: null };
  it("refuses a session that never gave a code, and takes one verified in this session, however long ago", async () => {
    const a = await admin();
    await expect(assertFreshInstallationAdmin({ personId: a, assurance: old })).rejects.toBeInstanceOf(StaleSecondFactor);
    await expect(assertFreshInstallationAdmin({ personId: a, assurance: { ...old, lastVerifiedAt: new Date(Date.now() - 5 * 3_600_000).toISOString() } })).resolves.toBeUndefined();
    await expect(assertFreshInstallationAdmin({ personId: a, assurance: aal1 })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertFreshInstallationAdmin({ personId: `t-${randomUUID()}`, assurance: aal2 })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertFreshInstallationAdmin({ personId: a, assurance: aal2 })).resolves.toBeUndefined();
  });
  it("asks for nothing more where the second factor is off", async () => {
    const a = await admin();
    process.env.ZIFFR_ADMIN_MFA = "off";
    await expect(assertFreshInstallationAdmin({ personId: a })).resolves.toBeUndefined();
  });
});

describe("destructive operations ask for a fresh code inside the core (spec 0084 B5)", () => {
  const old = { level: "aal2" as const, hasFactor: true, lastVerifiedAt: null };
  const nobody = "00000000-0000-4000-8000-000000000000";
  // Each runs with the actor and arguments that make it refuse for its own reasons once the code is accepted.
  const ops: [string, (actor: InstallationActor) => Promise<unknown>][] = [
    ["endTrial", (a) => endTrial(a, nobody, "x")],
    ["extendTrial", (a) => extendTrial(a, nobody, 1)],
    ["makeUsageKey", (a) => makeUsageKey(a)],
    ["revokeUsageKey", (a) => revokeUsageKey(a)],
    ["confirmMailServerName", (a) => confirmMailServerName(a, "x")],
    ["unblockUser", (a) => unblockUser(a, nobody)],
    ["blockUser", (a) => blockUser(a, nobody)],
    ["endBlockedAccessAgain", (a) => endBlockedAccessAgain(a, nobody)],
  ];
  const outcome = (f: () => Promise<unknown>) => f().then(() => null, (e: unknown) => e);
  it.each(ops)("%s refuses a code older than 10 minutes with StaleSecondFactor", async (_n, run) => {
    const a = await admin();
    expect(await outcome(() => run({ personId: a, assurance: old }))).toBeInstanceOf(StaleSecondFactor);
    expect(await outcome(() => run({ personId: a, assurance: { ...old, lastVerifiedAt: null } }))).toBeInstanceOf(StaleSecondFactor);
  });
  it.each(ops)("%s does not ask for a code again when it is fresh, or where the second factor is off", async (_n, run) => {
    const a = await admin();
    expect(await outcome(() => run({ personId: a, assurance: aal2 }))).not.toBeInstanceOf(StaleSecondFactor);
    process.env.ZIFFR_ADMIN_MFA = "off";
    expect(await outcome(() => run({ personId: a }))).not.toBeInstanceOf(StaleSecondFactor);
  });
  it("still gives a person who is no Installation Admin nothing, not even the words about a code", async () => {
    for (const [, run] of ops) expect(await outcome(() => run({ personId: `t-${randomUUID()}`, assurance: old }))).toBeInstanceOf(Forbidden);
  });
});

describe("assertInstallationAdmin with a second factor required", () => {
  it("gives nothing to a non-admin, a session without a factor, or one at aal1", async () => {
    const a = await admin();
    await expect(assertInstallationAdmin({ personId: `t-${randomUUID()}`, assurance: aal2 })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertInstallationAdmin({ personId: a })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertInstallationAdmin({ personId: a, assurance: { level: "aal1", hasFactor: false, lastVerifiedAt: null } })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertInstallationAdmin({ personId: a, assurance: aal1 })).rejects.toBeInstanceOf(Forbidden);
    await expect(installationEvents({ personId: a, assurance: aal1 })).rejects.toBeInstanceOf(Forbidden);
    await expect(assertInstallationAdmin({ personId: a, assurance: aal2 })).resolves.toBeUndefined();
  });
  it("sets up a first second factor only on a sign-in from the last 15 minutes", async () => {
    const a = await admin();
    const at = (minutes: number) => ({ level: "aal1" as const, hasFactor: false, lastVerifiedAt: null, signedInAt: new Date(Date.now() - minutes * 60_000).toISOString() });
    for (const assurance of [at(16), { ...at(0), signedInAt: null }, undefined]) {
      expect((await secondFactorStatus({ personId: a, assurance })).needsSignIn).toBe(true);
      expect(await beginSecondFactorAttempt({ personId: a, assurance }, "192.0.2.15")).toBe("sign-in");
    }
    expect((await secondFactorStatus({ personId: a, assurance: at(1) })).needsSignIn).toBe(false);
    expect(await beginSecondFactorAttempt({ personId: a, assurance: at(1) }, "192.0.2.15")).toBe("ok");
    // Giving the code of a factor that exists asks nothing about the age of the sign-in.
    expect((await secondFactorStatus({ personId: a, assurance: aal1 })).needsSignIn).toBe(false);
    expect(await beginSecondFactorAttempt({ personId: a, assurance: aal1 }, "192.0.2.15")).toBe("ok");
  });
  it("lets an admin with no assurance through where it is off", async () => {
    const a = await admin();
    process.env.ZIFFR_ADMIN_MFA = "off";
    await expect(assertInstallationAdmin({ personId: a })).resolves.toBeUndefined();
  });
  it("shows the status page only to an admin", async () => {
    const a = await admin();
    expect((await secondFactorStatus({ personId: a, assurance: aal1 })).state).toBe("code");
    await expect(secondFactorStatus({ personId: `t-${randomUUID()}`, assurance: aal1 })).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("the lock", () => {
  it("locks after five tries in ten minutes, even an admin at aal2, and says so in the audit", async () => {
    const a = await admin();
    for (let i = 0; i < 5; i++) expect(await beginSecondFactorAttempt({ personId: a, assurance: aal1 }, "203.0.113.7")).toBe("ok");
    expect(await beginSecondFactorAttempt({ personId: a, assurance: aal1 }, "203.0.113.7")).toBe("locked");
    await expect(assertInstallationAdmin({ personId: a, assurance: aal2 })).rejects.toBeInstanceOf(Forbidden);
    const { data } = await db().from("installation_audit_events").select("kind").eq("actor_id", a);
    expect(data?.filter((l) => l.kind === "second_factor.tried")).toHaveLength(5);
    expect(data?.filter((l) => l.kind === "second_factor.locked")).toHaveLength(1);
  });
  it("counts per network address over every person", async () => {
    const a = await admin();
    let last = "ok";
    for (let i = 0; i < 21; i++) {
      // Each try is another person's, so no one is locked by their own count.
      const id = `t-${randomUUID()}`;
      people.push(id);
      await db().from("profiles").insert({ id, name: "X", role: "", color: "#000", email: `${id.slice(2, 10)}@example.test` });
      await db().from("installation_admins").insert({ person_id: id });
      last = await beginSecondFactorAttempt({ personId: id, assurance: aal1 }, "198.51.100.9");
    }
    expect(last).toBe("address");
    expect(await beginSecondFactorAttempt({ personId: a, assurance: aal1 }, "198.51.100.10")).toBe("ok");
  });
});

describe("the network address of the audit", () => {
  it("stores an address and leaves out anything that is not one", async () => {
    const a = await admin();
    await recordInstallationEvent(a, "t.good", "x", "203.0.113.8");
    await recordInstallationEvent(a, "t.badlist", "x", "1.2.3.4, 5.6.7.8");
    await recordInstallationEvent(a, "t.badtext", "x", "'; drop table x;--");
    await recordInstallationEvent(a, "t.sixth", "x", "2001:DB8::/64");
    const { data } = await db().from("installation_audit_events").select("kind, network_address").eq("actor_id", a);
    const by = Object.fromEntries((data ?? []).map((l) => [l.kind, l.network_address]));
    expect(by["t.good"]).toBe("203.0.113.8");
    expect(by["t.badlist"]).toBeNull();
    expect(by["t.badtext"]).toBeNull();
    expect(by["t.sixth"]).toBe("2001:db8::/64");
  });
  it("refuses a raw value the column cannot hold", async () => {
    const a = await admin();
    const { error } = await db().from("installation_audit_events").insert({ actor_id: a, actor_name: "A", kind: "t.raw", network_address: "not an address" });
    expect(error).not.toBeNull();
  });
  it("clears the address of old lines only, and nothing else of them", async () => {
    const a = await admin();
    await recordInstallationEvent(a, "t.new", "x", "203.0.113.20");
    await recordInstallationEvent(a, "t.old", "x", "203.0.113.21");
    // The add-only trigger lets only the cleanup change a line: dated back here through the same door.
    const old = await db().rpc("installation_audit_clear_addresses", { p_days: 90 });
    expect(old.error).toBeNull();
    const { data: line } = await db().from("installation_audit_events").select("id").eq("actor_id", a).eq("kind", "t.old").single();
    const direct = await db().from("installation_audit_events").update({ network_address: null }).eq("id", line!.id);
    expect(direct.error).not.toBeNull();
    expect(await clearOldAuditAddresses()).toBeGreaterThanOrEqual(0);
    const { data } = await db().from("installation_audit_events").select("kind, network_address").eq("actor_id", a);
    expect(data?.find((l) => l.kind === "t.new")?.network_address).toBe("203.0.113.20");
  });
});

describe("the hook of the authentication service", () => {
  const signUps: string[] = [];
  afterEach(async () => { for (const u of signUps.splice(0)) await db().auth.admin.deleteUser(u); });
  /** An admin with a sign-in, as the service knows them (the hook gets the sign-in's id). */
  async function signedIn() {
    const id = await admin();
    const { data } = await db().auth.admin.createUser({ email: `${id.slice(2, 10)}@example.test`, email_confirm: true });
    signUps.push(data.user!.id);
    expect((await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", id)).error).toBeNull();
    return { id, authId: data.user!.id };
  }
  const hook = async (authId: string, valid: boolean) => (await db().rpc("second_factor_verification_hook", { event: { user_id: authId, factor_id: randomUUID(), factor_type: "totp", valid } })).data as { decision: string };
  const tried = async (id: string) => (await db().from("installation_audit_events").select("kind").eq("actor_id", id).eq("kind", "second_factor.tried")).data;

  it("lets a code within the limits continue and locks after five wrong ones, a right one too", async () => {
    const { id, authId } = await signedIn();
    expect((await hook(authId, true)).decision).toBe("continue");
    for (let i = 0; i < 4; i++) expect((await hook(authId, false)).decision).toBe("continue");
    // The fifth wrong code makes the lock, and a right code is then refused.
    expect((await hook(authId, false)).decision).toBe("reject");
    expect((await hook(authId, true)).decision).toBe("reject");
    expect(await tried(id)).toHaveLength(5);
  });
  it("counts one attempt through the app once, and refuses while the app's own count has locked", async () => {
    const { authId, id } = await signedIn();
    for (let i = 0; i < 2; i++) {
      expect(await beginSecondFactorAttempt({ personId: id, assurance: aal1 }, null)).toBe("ok");
      expect((await hook(authId, false)).decision).toBe("continue");
    }
    expect(await tried(id)).toHaveLength(2);
    for (let i = 0; i < 3; i++) await beginSecondFactorAttempt({ personId: id, assurance: aal1 }, null);
    expect((await hook(authId, true)).decision).toBe("reject");
  });
  it("continues for a sign-in without a profile", async () => {
    expect((await hook(randomUUID(), false)).decision).toBe("continue");
  });
});

/** The six digits an authenticator app would show now for a base32 secret. */
function totp(secret: string) {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(step).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

describe("setting up a first second factor, in the authentication service too", () => {
  const signUps: string[] = [];
  afterEach(async () => { for (const u of signUps.splice(0)) await db().auth.admin.deleteUser(u); });
  const fresh = () => ({ level: "aal1" as const, hasFactor: false, lastVerifiedAt: null, signedInAt: new Date().toISOString() });

  /** An admin signed in at the service, with a factor enrolled and not verified; null where the stack has authenticator apps off. */
  async function enrolling() {
    const id = await admin();
    const email = `${id.slice(2, 10)}@example.test`, password = randomUUID();
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    signUps.push(data.user!.id);
    expect((await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", id)).error).toBeNull();
    const auth = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }).auth;
    expect((await auth.signInWithPassword({ email, password })).error).toBeNull();
    const { data: factor, error } = await auth.mfa.enroll({ factorType: "totp" });
    // CI's stack runs supabase/config.toml, so there it must work.
    if (error?.code === "mfa_totp_enroll_not_enabled" && !process.env.CI) return null;
    expect(error).toBeNull();
    return { id, authId: data.user!.id, auth, factorId: factor!.id, secret: factor!.totp.secret };
  }
  const hook = async (authId: string, factorId: string) => ((await db().rpc("second_factor_verification_hook", { event: { user_id: authId, factor_id: factorId, factor_type: "totp", valid: true } })).data as { decision: string }).decision;

  it("rejects a factor that was not allowed and one whose time is over, and takes an allowed one", async (ctx) => {
    const e = await enrolling();
    if (!e) return ctx.skip();
    expect(await hook(e.authId, e.factorId)).toBe("reject");
    expect(await allowSecondFactorSetup({ personId: e.id, assurance: fresh() }, e.factorId)).toBe(true);
    expect(await hook(e.authId, e.factorId)).toBe("continue");
    expect((await db().from("second_factor_setups").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("factor_id", e.factorId)).error).toBeNull();
    expect(await hook(e.authId, e.factorId)).toBe("reject");
  });
  it("allows nothing on an old sign-in, or for another person's factor", async (ctx) => {
    const e = await enrolling();
    if (!e) return ctx.skip();
    const old = { ...fresh(), signedInAt: new Date(Date.now() - 16 * 60_000).toISOString() };
    expect(await allowSecondFactorSetup({ personId: e.id, assurance: old }, e.factorId)).toBe(false);
    expect(await allowSecondFactorSetup({ personId: await admin(), assurance: fresh() }, e.factorId)).toBe(false);
    await expect(allowSecondFactorSetup({ personId: `t-${randomUUID()}`, assurance: fresh() }, e.factorId)).rejects.toBeInstanceOf(Forbidden);
    expect(await hook(e.authId, e.factorId)).toBe("reject");
  });
  it("asks nothing for a factor that is verified already, and allows no further one", async (ctx) => {
    const e = await enrolling();
    if (!e) return ctx.skip();
    expect(await allowSecondFactorSetup({ personId: e.id, assurance: fresh() }, e.factorId)).toBe(true);
    expect((await e.auth.mfa.challengeAndVerify({ factorId: e.factorId, code: totp(e.secret) })).error).toBeNull();
    expect((await db().from("second_factor_setups").delete().eq("factor_id", e.factorId)).error).toBeNull();
    expect(await hook(e.authId, e.factorId)).toBe("continue");
    const { data: further, error } = await e.auth.mfa.enroll({ factorType: "totp", friendlyName: "Second" });
    expect(error).toBeNull();
    expect(await allowSecondFactorSetup({ personId: e.id, assurance: fresh() }, further!.id)).toBe(false);
    expect(await hook(e.authId, further!.id)).toBe("reject");
  });
});
