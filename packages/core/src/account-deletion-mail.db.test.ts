// The emails around deleting your account (spec 0071 ticket 4; GLOSSARY: Deleted person), against the real database and
// the local Mailpit: the one on confirming, the reminder a day before (once), the refusal for an Owner, and the last one
// after the erasing, which is sent once, holds nothing personal, and leaves no address behind.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { confirmAccountDeletion, keepMyAccount, requestAccountDeletion, runAccountDeletion, runDueAccountDeletions } from "./account-deletion";
import { noticeId, sendLastEmails } from "./account-deletion-mail";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: Buffer.alloc(32, 9).toString("base64") };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
async function signsIn(personId: string) {
  const email = `zora-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
  return email;
}
type Mail = { Subject: string; Text: string };
async function mailsTo(to: string): Promise<Mail[]> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string }[] };
  return Promise.all(messages.map(async (m) => await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json() as Mail));
}
async function confirmedByCode(w: Awaited<ReturnType<typeof ws>>, me: string, email: string) {
  await requestAccountDeletion(w.actor(me));
  const code = /code is (\d{6})/.exec((await mailsTo(email)).find((m) => /code to delete/.test(m.Subject))!.Text)![1];
  return confirmAccountDeletion(w.actor(me), code);
}

describe("the emails", () => {
  it("confirming says the day and how to keep the account", async () => {
    const w = await ws("Shared"); await w.person("owner"); const me = await w.person("member"); const email = await signsIn(me);
    const { runAt } = await confirmedByCode(w, me, email);
    const mail = (await mailsTo(email)).find((m) => m.Subject === "Your Ziffr account will be deleted")!;
    expect(mail.Text).toContain(new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(runAt)));
    expect(mail.Text).toMatch(/Keep my account/);
    expect(mail.Text).toMatch(/Workspace Export/);
    expect(mail.Text).toContain("https://ziffr.example.test/settings/profile");
  });

  it("the reminder goes once, a day before, and not earlier", async () => {
    const w = await ws("Shared"); await w.person("owner"); const me = await w.person("member"); const email = await signsIn(me);
    await confirmedByCode(w, me, email);
    await runDueAccountDeletions();
    expect((await mailsTo(email)).filter((m) => /tomorrow/.test(m.Subject))).toHaveLength(0);
    await db().from("account_deletions").update({ run_at: new Date(Date.now() + 20 * 3_600_000).toISOString() }).eq("person_id", me).throwOnError();
    await runDueAccountDeletions();
    await runDueAccountDeletions();
    expect((await mailsTo(email)).filter((m) => /tomorrow/.test(m.Subject))).toHaveLength(1);
    // Keeping the account sends nothing more and nothing is deleted.
    expect((await db().from("profiles").select("id").eq("id", me).maybeSingle()).data).not.toBeNull();
  });

  it("confirming again after Keep my account clears the sent reminder, so the day-before reminder goes again", async () => {
    const w = await ws("Shared"); await w.person("owner"); const me = await w.person("member"); const email = await signsIn(me);
    await confirmedByCode(w, me, email);
    await db().from("account_deletions").update({ reminder_sent_at: new Date().toISOString() }).eq("person_id", me).throwOnError();
    await keepMyAccount(w.actor(me));
    // The 60-second gap between codes is not what is tested here.
    await db().from("account_deletions").update({ asked_at: new Date(Date.now() - 120_000).toISOString() }).eq("person_id", me).throwOnError();
    await confirmedByCode(w, me, email);
    const { data } = await db().from("account_deletions").select("reminder_sent_at").eq("person_id", me).single();
    expect(data?.reminder_sent_at).toBeNull();
  });

  it("an Owner is told to hand over or delete first, and nothing else", async () => {
    const w = await ws("Mine"); const me = await w.person("owner"); const email = await signsIn(me);
    await db().from("account_deletions").insert({ person_id: me, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "now", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    expect(await runAccountDeletion(me)).toBe("refused");
    const mail = (await mailsTo(email)).find((m) => m.Subject === "Your Ziffr account was not deleted")!;
    expect(mail.Text).toMatch(/Hand it over to another Owner, or delete it/);
    expect(mail.Text).not.toContain("Mine");
  });

  it("the last email goes once after the erasing, says nothing personal, and the address is not kept", async () => {
    const w = await ws("Shared"); await w.person("owner"); const me = await w.person("member"); const email = await signsIn(me);
    await db().from("account_deletions").insert({ person_id: me, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "later", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    // Sealed, not readable in the table, and not sendable before the person is erased.
    expect(await runAccountDeletion(me)).toBe("erased");
    // runAccountDeletion alone leaves the sending to the job; the job sends it once even when it runs twice.
    await runDueAccountDeletions();
    await runDueAccountDeletions();
    const last = (await mailsTo(email)).filter((m) => m.Subject === "Your Ziffr account has been deleted");
    expect(last).toHaveLength(1);
    expect(last[0].Text).toContain("We have deleted your account and your data.");
    expect(last[0].Text).toContain("Deleted person");
    expect(last[0].Text).not.toContain(email);
    expect(last[0].Text).not.toContain("Shared");
    const { data: left } = await db().from("account_deletion_notices").select("id");
    expect(left?.length ?? 0).toBe(0);
  });

  it("a last email that cannot be sent is kept sealed and tried again; after seven days the address is removed", async () => {
    const w = await ws("Shared"); await w.person("owner"); const me = await w.person("member"); const email = await signsIn(me);
    await db().from("account_deletions").insert({ person_id: me, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path: "later", confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
    expect(await runAccountDeletion(me)).toBe("erased");
    const id = noticeId(me);
    expect((await db().from("account_deletion_notices").select("sealed_address").eq("id", id)).data?.[0]?.sealed_address).not.toContain(email);
    const failing = async () => { throw new Error("down"); };
    expect(await sendLastEmails(failing)).toBe(0);
    expect((await db().from("account_deletion_notices").select("id").eq("id", id)).data).toHaveLength(1);
    await db().from("account_deletion_notices").update({ created_at: new Date(Date.now() - 8 * 86_400_000).toISOString() }).eq("id", id).throwOnError();
    await sendLastEmails(failing);
    expect((await db().from("account_deletion_notices").select("id").eq("id", id)).data).toHaveLength(0);
    expect((await mailsTo(email)).filter((m) => /has been deleted/.test(m.Subject))).toHaveLength(0);
  });
});
