// Admin sessions against the database (spec 0084 ticket B2b): limits, one address only, sign out everywhere, audit lines.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { db } from "./db";
import { adminSessionAllows, beginAdminSession, endAdminSession, signOutEverywhere } from "./admin-session";

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const f of cleanup.splice(0)) await f(); });

/** An Installation Admin whose person is linked to a real account. */
async function adminWithAccount() {
  const created = await db().auth.admin.createUser({ email: `${randomUUID().slice(0, 8)}@example.test`, email_confirm: true });
  const user = created.data.user!.id;
  const id = `t-${randomUUID()}`;
  expect((await db().from("profiles").insert({ id, name: "Admin", role: "", color: "#000", email: `${id.slice(2, 10)}@example.test`, auth_user_id: user })).error).toBeNull();
  expect((await db().from("installation_admins").insert({ person_id: id })).error).toBeNull();
  cleanup.push(async () => { await db().from("installation_admins").delete().eq("person_id", id); await db().from("profiles").delete().eq("id", id); await db().auth.admin.deleteUser(user); });
  return { personId: id, user };
}

const age = (session: string, patch: Record<string, string>) => db().from("admin_sessions").update(patch).eq("session_id", session);

describe("admin sessions", () => {
  it("counts at the Admin Address only after a sign-in there, and not at the app", async () => {
    const user = randomUUID(), copied = randomUUID(), made = randomUUID();
    expect(await adminSessionAllows(copied, user, "admin")).toBe(false); // an app token copied to the Admin Address
    expect(await adminSessionAllows(copied, user, "app")).toBe(true);
    expect(await beginAdminSession(made, user)).toBe(true);
    expect(await adminSessionAllows(made, user, "admin")).toBe(true);
    expect(await adminSessionAllows(made, user, "app")).toBe(false); // an admin token copied to the app
    expect(await adminSessionAllows(made, randomUUID(), "admin")).toBe(false); // another account
    expect(await adminSessionAllows("not-a-uuid", user, "admin")).toBe(false);
    expect(await adminSessionAllows(null, user, "admin")).toBe(false);
  });
  it("ends after 8 hours, or 30 minutes idle, for good", async () => {
    const user = randomUUID(), old = randomUUID(), idle = randomUUID(), fine = randomUUID();
    for (const s of [old, idle, fine]) await beginAdminSession(s, user);
    await age(old, { started_at: new Date(Date.now() - 8.1 * 3600e3).toISOString(), last_seen_at: new Date().toISOString() });
    await age(idle, { last_seen_at: new Date(Date.now() - 31 * 60e3).toISOString() });
    await age(fine, { started_at: new Date(Date.now() - 7 * 3600e3).toISOString(), last_seen_at: new Date(Date.now() - 20 * 60e3).toISOString() });
    expect(await adminSessionAllows(old, user, "admin")).toBe(false);
    expect(await adminSessionAllows(idle, user, "admin")).toBe(false);
    expect(await adminSessionAllows(fine, user, "admin")).toBe(true);
    // Ended stays ended, even if the clock were fine again.
    await age(idle, { last_seen_at: new Date().toISOString() });
    expect(await adminSessionAllows(idle, user, "admin")).toBe(false);
  });
  it("signs out everywhere with audit lines, and one session alone", async () => {
    const admin = await adminWithAccount();
    const user = admin.user;
    const a = randomUUID(), b = randomUUID();
    await beginAdminSession(a, user);
    await beginAdminSession(b, user);
    await endAdminSession(a, user);
    expect(await adminSessionAllows(a, user, "admin")).toBe(false);
    await signOutEverywhere({ personId: admin.personId });
    expect(await adminSessionAllows(b, user, "admin")).toBe(false);
    const kinds = (await db().from("installation_audit_events").select("kind, actor_id").eq("actor_id", admin.personId).in("kind", ["session.signed_out", "session.signed_out_everywhere"])).data ?? [];
    expect(kinds.map((k) => k.kind).sort()).toEqual(["session.signed_out", "session.signed_out_everywhere"]);
  });
  it("kills the sign-in service session when an Admin session expires or ends", async () => {
    const admin = await adminWithAccount();
    // Real sign-ins: the session id is the signed claim of the access token; a dead session cannot refresh.
    const password = `Pw-${randomUUID()}`;
    expect((await db().auth.admin.updateUserById(admin.user, { password })).error).toBeNull();
    const email = (await db().auth.admin.getUserById(admin.user)).data.user!.email!;
    const mk = async () => {
      const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      expect(error).toBeNull();
      const id = JSON.parse(Buffer.from(data.session!.access_token.split(".")[1], "base64url").toString()).session_id as string;
      await beginAdminSession(id, admin.user);
      return { id, client, refresh: data.session!.refresh_token };
    };
    const alive = async (s: Awaited<ReturnType<typeof mk>>) => !(await s.client.auth.refreshSession({ refresh_token: s.refresh })).error;
    const old = await mk(), ended = await mk();
    expect(await alive(ended)).toBe(true);
    await age(old.id, { started_at: new Date(Date.now() - 9 * 3600e3).toISOString() });
    expect(await adminSessionAllows(old.id, admin.user, "admin")).toBe(false);
    expect(await alive(old)).toBe(false);
    await endAdminSession(ended.id, admin.user);
    expect(await alive(ended)).toBe(false);
  });
  it("lets an Installation Admin without a verified second factor sign themselves out, and nobody else", async () => {
    const before = process.env.ZIFFR_ADMIN_MFA;
    process.env.ZIFFR_ADMIN_MFA = "required";
    try {
      const admin = await adminWithAccount();
      await expect(signOutEverywhere({ personId: admin.personId, assurance: null })).resolves.toBeUndefined();
      await expect(signOutEverywhere({ personId: randomUUID(), assurance: null })).rejects.toThrow();
    } finally {
      if (before === undefined) delete process.env.ZIFFR_ADMIN_MFA; else process.env.ZIFFR_ADMIN_MFA = before;
    }
  });
  it("refuses sign out everywhere to someone who is no Installation Admin", async () => {
    await expect(signOutEverywhere({ personId: randomUUID(), assurance: null })).rejects.toThrow();
  });
});
