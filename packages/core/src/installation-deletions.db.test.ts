// The Deletions page's core (spec 0084 B16), against the real database: only an Installation Admin lists or cancels, a request
// is cleared with an audit line, and a request the job has started cannot be cancelled.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { cancelWaitingDeletion, waitingDeletions } from "./installation-deletions";
import { installationAdmin, workspace } from "./test/db-fixtures";
import { requestWorkspaceDeletionAsAdmin } from "./workspace-deletion-request";

// Email on for the mail test, with a fake transport: CI has no mail settings, so set them here and restore them after.
const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("waiting deletions", () => {
  it("lists a Workspace request and cancels it, with an audit line", async () => {
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    const w = await workspace("Deletions Ltd"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    await requestWorkspaceDeletionAsAdmin(admin.actor, w.id, "Deletions Ltd");
    const rows = await waitingDeletions(admin.actor);
    expect(rows.find((r) => r.id === w.id)).toMatchObject({ kind: "workspace", label: "Deletions Ltd", askedBy: "an Installation Admin", status: "waiting" });
    await expect(waitingDeletions(w.actor(owner) as never)).rejects.toThrow();
    await expect(cancelWaitingDeletion(w.actor(owner) as never, "workspace", w.id)).rejects.toThrow();
    await cancelWaitingDeletion(admin.actor, "workspace", w.id);
    expect((await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
    const { data } = await db().from("installation_audit_events").select("kind").eq("subject", w.id).eq("kind", "workspace.deletion_cancelled_admin");
    expect(data?.length).toBe(1);
    await expect(cancelWaitingDeletion(admin.actor, "workspace", w.id)).rejects.toThrow(/gone/);
  });

  it("emails the Owners of a Workspace when an Installation Admin cancels its deletion", async () => {
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    const w = await workspace("Owners Ltd"); cleanups.push(w.cleanup);
    const owner = await w.person("owner", { id: randomUUID(), email: `owner-${randomUUID().slice(0, 8)}@example.test` });
    await requestWorkspaceDeletionAsAdmin(admin.actor, w.id, "Owners Ltd");
    const notices = async () => (await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", owner).eq("kind", "notice")).data?.length ?? 0;
    const before = await notices(); // the request's own notice
    const res = await cancelWaitingDeletion(admin.actor, "workspace", w.id);
    expect(res.emailed).toBe(true);
    expect(await notices()).toBe(before + 1);
    expect((await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("cancels a person's request and refuses a started run", async () => {
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    const w = await workspace("Person Ltd"); cleanups.push(w.cleanup);
    const pid = await w.person("member", { id: randomUUID() });
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await db().from("account_deletions").insert({ person_id: pid, asked_at: new Date().toISOString(), codes_sent: 0, codes_since: new Date().toISOString(), code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), tries: 0, path: "later", confirmed_at: new Date().toISOString(), run_at: future, run_started_at: new Date().toISOString() }).throwOnError();
    cleanups.push(async () => { await db().from("account_deletions").delete().eq("person_id", pid); });
    expect((await waitingDeletions(admin.actor)).find((r) => r.id === pid)).toMatchObject({ kind: "person", askedBy: "themselves", status: "running" });
    await expect(cancelWaitingDeletion(admin.actor, "person", pid)).rejects.toThrow(/already started/);
    await db().from("account_deletions").update({ run_started_at: null }).eq("person_id", pid).throwOnError();
    await cancelWaitingDeletion(admin.actor, "person", pid);
    expect((await db().from("account_deletions").select("confirmed_at").eq("person_id", pid).single()).data?.confirmed_at).toBeNull();
    await expect(cancelWaitingDeletion(admin.actor, "nonsense", pid)).rejects.toThrow(/no such/);
  });

  const waiting = async (pid: string) => {
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await db().from("account_deletions").upsert({ person_id: pid, asked_at: new Date().toISOString(), codes_sent: 0, codes_since: new Date().toISOString(), code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), tries: 0, path: "later", confirmed_at: new Date().toISOString(), run_at: future, run_started_at: null }).throwOnError();
  };

  it("mails the person when their request is cancelled, and a failing mail does not undo it", async () => {
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    const w = await workspace("Mail Ltd"); cleanups.push(w.cleanup);
    const pid = await w.person("member", { id: randomUUID(), email: `mail-${randomUUID().slice(0, 8)}@example.test` });
    cleanups.push(async () => { await db().from("account_deletions").delete().eq("person_id", pid); });
    await waiting(pid);
    const sent: { to: string; text: string }[] = [];
    // The person needs an address and email needs settings (set above); without either nothing goes and `emailed` is false.
    const res = await cancelWaitingDeletion(admin.actor, "person", pid, async (m) => { sent.push({ to: m.to, text: m.text }); return { messageId: "x" }; });
    expect(res.emailed).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Installation Admin cancelled/);
    expect(sent[0].text).toMatch(/ask again/);

    await waiting(pid);
    const failed = await cancelWaitingDeletion(admin.actor, "person", pid, async () => { throw new Error("smtp down"); });
    expect(failed.emailed).toBe(false);
    expect((await db().from("account_deletions").select("confirmed_at").eq("person_id", pid).single()).data?.confirmed_at).toBeNull();
  });

  it("refuses a person id that is not a UUID plainly", async () => {
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    await expect(cancelWaitingDeletion(admin.actor, "person", "not-a-uuid")).rejects.toThrow(/no such request/);
  });
});
