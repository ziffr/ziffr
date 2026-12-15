// An Installation Admin's request to delete a person's account (spec 0084 B11; GLOSSARY: Deleted person), against the real
// database: who may ask, who is refused, the seven days, the email, Keep my account, the job that decides again, the audit.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { confirmAccountDeletion, keepMyAccount, runAccountDeletion } from "./account-deletion";
import { db } from "./db";
import { ACCOUNT_DELETION_REQUESTS_PER_HOUR, requestUserAccountDeletion } from "./installation-account-deletion-request";
import { installationAdmin, workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name = "Shared") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
async function admin() { const a = await installationAdmin(); cleanups.push(a.cleanup); return a.actor; }
async function signsIn(personId: string) {
  const email = `zora-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
  return { email, userId: data.user.id };
}
const rowOf = async (personId: string) => (await db().from("account_deletions").select("*").eq("person_id", personId).maybeSingle()).data;
const auditOf = async (kind: string, subject: string) => (await db().from("installation_audit_events").select("actor_id, actor_name, subject").eq("kind", kind).eq("subject", subject)).data ?? [];
// The test stack has no mail server: a transport that keeps what would be sent stands in for it.
const sent: { to: string; text: string }[] = [];
const transport = async (m: { to: string; text: string }): Promise<{ messageId: string }> => { sent.push({ to: m.to, text: m.text }); return { messageId: "t" }; };
const mailTo = (to: string) => sent.filter((m) => m.to === to).map((m) => m.text).join("\n");

describe("an Installation Admin's request", () => {
  it("waits seven days, tells the person, and is audited by id", async () => {
    const a = await admin(); const w = await ws(); const owner = await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await expect(requestUserAccountDeletion(a, u.userId, "someone@else.test")).rejects.toThrow(/exactly/);
    expect(await rowOf(me)).toBeNull();
    const { runAt } = await requestUserAccountDeletion(a, u.userId, ` ${u.email.toUpperCase()} `, transport as never);
    const r = await rowOf(me);
    expect(r).toMatchObject({ path: "later", requested_by_admin: true });
    expect(new Date(runAt).getTime() - Date.now()).toBeGreaterThan(7 * 86_400_000 - 60_000);
    expect(new Date(r!.run_at as string).toISOString()).toBe(runAt);
    expect(await mailTo(u.email)).toMatch(/An Installation Admin of this Ziffr asked to delete your account/);
    const lines = await auditOf("user.deletion_requested", me);
    expect(lines).toHaveLength(1);
    expect(lines[0].actor_id).toBe(a.personId);
    await expect(requestUserAccountDeletion(a, u.userId, u.email)).rejects.toThrow(/already waiting/);
    void owner;
  });

  it("is never due early: the job leaves it alone before the day", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    expect(await runAccountDeletion(me)).toBe("busy");
    expect(await rowOf(me)).not.toBeNull();
  });

  it("is refused for a person who owns a Workspace, for yourself, for an Installation Admin and for a made-up id", async () => {
    const a = await admin(); const other = await admin(); const w = await ws(); const owner = await w.person("owner");
    const o = await signsIn(owner);
    await expect(requestUserAccountDeletion(a, o.userId, o.email)).rejects.toThrow(/owns/);
    expect(await rowOf(owner)).toBeNull();
    const target = await signsIn(other.personId);
    await expect(requestUserAccountDeletion(a, target.userId, target.email)).rejects.toThrow(/Installation Admin/);
    const self = await signsIn(a.personId);
    await expect(requestUserAccountDeletion(a, self.userId, self.email)).rejects.toThrow(/your own account/);
    await expect(requestUserAccountDeletion(a, "not-an-id", "x@y.test")).rejects.toThrow(/no such User/);
    await expect(requestUserAccountDeletion(a, randomUUID(), "x@y.test")).rejects.toThrow(/no such User/);
  });

  it("is for Installation Admins only", async () => {
    const w = await ws(); const me = await w.person("member"); const other = await w.person("owner");
    const u = await signsIn(me);
    await expect(requestUserAccountDeletion({ personId: other }, u.userId, u.email)).rejects.toThrow();
    expect(await rowOf(me)).toBeNull();
  });

  it("is taken back when the person cannot be told", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    const failing = async (): Promise<{ messageId: string }> => { throw new Error("down"); };
    await expect(requestUserAccountDeletion(a, u.userId, u.email, failing)).rejects.toThrow(/could not be told/);
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, requested_by_admin: false });
    expect(await auditOf("user.deletion_request_withdrawn", me)).toHaveLength(1);
  });

  it("is cancelled by Keep my account, which writes its own line", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    await keepMyAccount(w.actor(me));
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, run_at: null, requested_by_admin: false });
    expect(await auditOf("account_deletion.admin_request_kept", me)).toHaveLength(1);
    // The person may keep again without a line, and an Installation Admin may ask again.
    await keepMyAccount(w.actor(me));
    expect(await auditOf("account_deletion.admin_request_kept", me)).toHaveLength(1);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    expect(await rowOf(me)).toMatchObject({ path: "later", requested_by_admin: true });
  });

  it("cannot be kept once a run holds it, and a run that starts first wins", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    await db().from("account_deletions").update({ run_at: new Date(Date.now() - 1000).toISOString(), run_started_at: new Date().toISOString() }).eq("person_id", me).throwOnError();
    await expect(keepMyAccount(w.actor(me))).rejects.toThrow(/already being deleted/);
    expect(await rowOf(me)).toMatchObject({ requested_by_admin: true });
  });

  it("on the day the job decides again: an Owner by then is not erased and is told", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    await db().from("account_deletions").update({ run_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).throwOnError();
    expect(await runAccountDeletion(me)).toBe("refused");
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, refused: "owns_workspace" });
    expect((await db().from("profiles").select("id").eq("id", me).maybeSingle()).data).not.toBeNull();
  });

  it("Delete now erases at once, with a reason and the box, and is audited; without them nothing happens", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, undefined, { immediately: true })).rejects.toThrow(/why/i);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, undefined, { immediately: true, reason: "abuse case" })).rejects.toThrow(/Tick the box/);
    expect(await rowOf(me)).toBeNull();
    const r = await requestUserAccountDeletion(a, u.userId, u.email, undefined, { immediately: true, reason: "abuse case", workspacesChecked: true, confirmedWorkspaceIds: [] });
    expect(r.immediately).toBe(true);
    expect((await db().from("profiles").select("id").eq("id", me).maybeSingle()).data).toBeNull();
    expect(await auditOf("user.deletion_requested_now", me)).toHaveLength(1);
    expect(await auditOf("account_deletion.done", me)).toHaveLength(1);
  });

  it("on the day erases the person with the same job", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    await db().from("account_deletions").update({ run_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).throwOnError();
    expect(await runAccountDeletion(me)).toBe("erased");
    expect((await db().from("profiles").select("id").eq("id", me).maybeSingle()).data).toBeNull();
    expect(await auditOf("account_deletion.done", me)).toHaveLength(1);
  });

  it("does not let the person's own confirmation and the request both stand", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await db().from("account_deletions").insert({ person_id: me, code_hash: "1".repeat(64), code_expires_at: new Date(Date.now() + 600_000).toISOString() }).throwOnError();
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    // The code is useless now: the row holds a hash nobody knows and a code that has ended.
    await expect(confirmAccountDeletion(w.actor(me), "000000", transport as never)).rejects.toThrow();
    expect(await rowOf(me)).toMatchObject({ requested_by_admin: true });
  });

  it("is capped per Installation Admin", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner");
    for (let i = 0; i < ACCOUNT_DELETION_REQUESTS_PER_HOUR; i++) {
      const me = await w.person("member"); const u = await signsIn(me);
      await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    }
    const last = await w.person("member"); const u = await signsIn(last);
    await expect(requestUserAccountDeletion(a, u.userId, u.email)).rejects.toThrow(/At most/);
    expect(await rowOf(last)).toBeNull();
  });

  it("is refused for a blocked person, who could not press Keep my account", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await db().auth.admin.updateUserById(u.userId, { ban_duration: "24h" });
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never)).rejects.toThrow(/blocked/);
    expect(await rowOf(me)).toBeNull();
  });

  it("says the request may still stand when it cannot be taken back, and audits that", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    // The mail fails, and a run takes hold of the row at the same moment, so the roll-back finds nothing to roll back.
    const failing = async (): Promise<{ messageId: string }> => {
      await db().from("account_deletions").update({ run_started_at: new Date().toISOString() }).eq("person_id", me).throwOnError();
      throw new Error("down");
    };
    await expect(requestUserAccountDeletion(a, u.userId, u.email, failing)).rejects.toThrow(/may still stand/);
    expect(await rowOf(me)).toMatchObject({ requested_by_admin: true });
    expect(await auditOf("user.deletion_take_back_failed", me)).toHaveLength(1);
  });

  it("on the day does not erase a person who became an Installation Admin since", async () => {
    const a = await admin(); const w = await ws(); await w.person("owner"); const me = await w.person("member");
    const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never);
    await db().from("installation_admins").insert({ person_id: me }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", me); });
    await db().from("account_deletions").update({ run_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).throwOnError();
    expect(await runAccountDeletion(me)).toBe("refused");
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, refused: "only_admin" });
    expect((await db().from("profiles").select("id").eq("id", me).maybeSingle()).data).not.toBeNull();
  });
});
