// Receive a test email and the shared limit of both mail tests against the real database, with a fake mailbox and a fake
// mail server (spec 0083, ticket 3; GLOSSARY: Mailbox, Installation Settings). Each plain-word error, the rate limit,
// the record of the last success and failure, and that neither password nor message text leaves.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { claimInstallation, prepareSetupCode } from "./installation-admins";
import { installationHealth } from "./installation-health";
import { installationSettingsView, saveInstallationSettings, sendTestEmail, TEST_EMAIL_ERRORS, TEST_EMAILS_PER_MINUTE } from "./installation-settings";
import { mailHostResolver } from "./mail-hosts";
import type { MailboxConnector, MailboxMessage, MailboxSession } from "./mailbox-client";
import { confirmMailServerName, isRelayName, receiveTestEmail, RECEIVE_TEST_ERRORS, serverNameIn, type ReceiveTestDeps } from "./mailbox-test";
import { confirmedMailServerName } from "./mailbox";
import { forgetStoredSettings, settingsInEffect } from "./settings-in-effect";
import { workspace, SIGNED_IN } from "./test/db-fixtures";

const PASSWORD = "pa55word-that-is-secret"; // gitleaks:allow
const KEYS = ["ZIFFR_SMTP_URL", "ZIFFR_MAIL_FROM", "ZIFFR_SITE_URL", "ZIFFR_SECRETS_KEY", "ZIFFR_INSTALLATION_ADMINS", "ZIFFR_ALLOW_PRIVATE_MAIL_HOST", "ZIFFR_MAILBOX_ADDRESS", "ZIFFR_MAILBOX_HOST", "ZIFFR_MAILBOX_USER", "ZIFFR_MAILBOX_PASSWORD", "ZIFFR_MAILBOX_AUTHSERV_ID"];
const savedEnv: Record<string, string | undefined> = {};
let savedAdmins: Record<string, unknown>[] = [];
let savedSettings: Record<string, unknown>[] = [];
const cleanups: (() => Promise<void>)[] = [];
const realLookup = mailHostResolver.lookup;

beforeAll(async () => {
  savedAdmins = (await db().from("installation_admins").select("*")).data ?? [];
  savedSettings = (await db().from("installation_settings").select("*")).data ?? [];
});
afterAll(async () => {
  await db().from("installation_admins").delete().neq("person_id", "");
  if (savedAdmins.length) await db().from("installation_admins").insert(savedAdmins);
  await db().from("installation_settings").delete().neq("name", "");
  if (savedSettings.length) await db().from("installation_settings").insert(savedSettings);
  forgetStoredSettings();
});
beforeEach(async () => {
  mailHostResolver.lookup = async (host) => (host.endsWith(".example.test") ? [{ address: "93.184.216.34", family: 4 }] : Promise.reject(Object.assign(new Error("not found"), { code: "ENOTFOUND" })));
  for (const k of KEYS) { savedEnv[k] = process.env[k]; delete process.env[k]; }
  process.env.ZIFFR_SITE_URL = "https://ziffr.example.test";
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  await db().from("installation_admins").delete().neq("person_id", "");
  await db().from("installation_settings").delete().neq("name", "");
  await db().from("installation_mail_tests").delete().neq("test", "");
  forgetStoredSettings();
});
afterEach(async () => {
  mailHostResolver.lookup = realLookup;
  vi.restoreAllMocks();
  for (const k of KEYS) if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k];
  for (const c of cleanups.splice(0)) await c();
  forgetStoredSettings();
});

async function person() {
  const id = `t-${randomUUID()}`;
  const email = `admin-${id.slice(2, 10)}@example.test`;
  const { data } = await db().auth.admin.createUser({ email, email_confirm: true });
  const { error } = await db().from("profiles").insert({ id, name: `Admin ${id.slice(2, 6)}`, role: "", color: "#000", email, auth_user_id: data.user!.id });
  if (error) throw error;
  cleanups.push(async () => {
    await db().from("installation_admins").delete().eq("person_id", id);
    await db().from("profiles").delete().eq("id", id);
    await db().auth.admin.deleteUser(data.user!.id).catch(() => {});
  });
  return { personId: id, email, ...SIGNED_IN };
}

/** An Installation Admin with the mail server and the mailbox set up. */
async function ready(withMailbox = true) {
  let code = "";
  await prepareSetupCode({ fresh: true }, (c) => { code = c; });
  const a = await person();
  await claimInstallation(a, code);
  await saveInstallationSettings(a, "mail", { ZIFFR_SMTP_URL: "smtp://user:x@smtp.example.test:587", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>" });
  if (withMailbox) await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_ADDRESS: "ziffr@example.test", ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "ziffr", ZIFFR_MAILBOX_PASSWORD: PASSWORD });
  return a;
}

/** A mailbox in memory: whatever the fake mail server sends to it arrives, with the header a server writes. */
function fakeMailbox(opts: { arrives?: boolean; header?: string } = {}) {
  const messages: (MailboxMessage & { raw: string })[] = [];
  const removed: number[] = [];
  const session: MailboxSession = {
    info: () => ({ uidValidity: 1, top: 40 }),
    after: async (uid) => messages.filter((m) => m.uid > uid),
    messages: async () => [],
    source: async (uid) => new TextEncoder().encode(messages.find((m) => m.uid === uid)!.raw),
    hold: async () => {},
    remove: async (uid) => { removed.push(uid); },
    close: async () => {},
  };
  const connect = vi.fn<MailboxConnector>(async () => session);
  const sent: string[] = [];
  const transport = vi.fn(async (m: { to: string }) => {
    sent.push(m.to);
    if (opts.arrives !== false) messages.push({ uid: 41, size: 100, flagged: false, messageId: "<t@x>", from: "ziffr@example.test", to: [m.to], raw: [...(opts.header ? [opts.header] : []), "From: ziffr@example.test", `To: ${m.to}`, "Subject: Ziffr: test of the mailbox", "", "SECRET BODY WORDS"].join("\r\n") });
    return { messageId: "x" };
  });
  return { connect, transport, sent, removed };
}
const fast = (box: ReturnType<typeof fakeMailbox>, over: ReceiveTestDeps = {}): ReceiveTestDeps => ({ connect: box.connect, transport: box.transport, resolve: async () => ({ address: "93.184.216.34", servername: "imap.example.test" }), waitMs: 20, everyMs: 5, ...over });
/** The words of a failed test; the minute's limit is cleared first so one test can try each failure. */
// The audit is add-only, so the minute's limit cannot be reset: each failure is had by another Installation Admin.
const failure = async (a: Awaited<ReturnType<typeof ready>>, deps: ReceiveTestDeps) => {
  const b = await person();
  await db().from("installation_admins").insert({ person_id: b.personId, added_by: a.personId });
  return ((await receiveTestEmail(b, deps).catch((e: Error) => e)) as Error).message;
};
const recorded = async () => (await db().from("installation_mail_tests").select("*").eq("test", "receive").maybeSingle()).data;

describe("Receive a test email", () => {
  it("sends to a plus address, reads it back, deletes it and shows the mail server's name", async () => {
    const a = await ready();
    const box = fakeMailbox({ header: "Authentication-Results: mx.provider.test; dmarc=pass header.from=example.test" });
    const r = await receiveTestEmail(a, fast(box));
    expect(r.serverName).toBe("mx.provider.test");
    expect(r.address).toMatch(/^ziffr\+test-[0-9a-f]{12}@example\.test$/);
    expect(box.sent).toEqual([r.address]);
    expect(box.removed).toEqual([41]);
    expect(await recorded()).toMatchObject({ failure: null, server_name: "mx.provider.test" });
  });

  it("says so when the message carries no mail server name", async () => {
    const a = await ready();
    expect((await receiveTestEmail(a, fast(fakeMailbox()))).serverName).toBeNull();
  });

  it("answers each failure in plain words, keeps the last failure and the last success, and never a password or message words", async () => {
    const a = await ready();
    const connectWith = (e: object): MailboxConnector => async () => { throw Object.assign(new Error(`login ${PASSWORD} refused by 10.0.0.9`), e); };
    const box = () => fakeMailbox();
    expect(await failure(a, fast(box(), { connect: connectWith({ authenticationFailed: true }) }))).toMatch(/did not accept the user or password/);
    expect(await failure(a, fast(box(), { connect: connectWith({ code: "ECONNREFUSED" }) }))).toMatch(/port may be closed/);
    expect(await failure(a, fast(box(), { resolve: async () => { throw Object.assign(new Error("x"), { code: "ENOTFOUND" }); } }))).toMatch(/host was not found/);
    expect(await failure(a, fast(box(), { connect: connectWith({ code: "ERR_TLS_CERT_ALTNAME_INVALID" }) }))).toMatch(/certificate/);
    const sendFails = (e: object) => async () => { throw Object.assign(new Error(`535 ${PASSWORD}`), e); };
    expect(await failure(a, fast(box(), { transport: sendFails({ code: "EENVELOPE", responseCode: 550, command: "RCPT TO" }) }))).toBe(RECEIVE_TEST_ERRORS.plus);
    expect(await failure(a, fast(box(), { transport: sendFails({ code: "EAUTH", responseCode: 535 }) }))).toBe(`Sending the test message failed. ${TEST_EMAIL_ERRORS.login}`);
    expect(await failure(a, fast(box(), { transport: sendFails({ code: "ECONNREFUSED" }) }))).toBe(`Sending the test message failed. ${TEST_EMAIL_ERRORS.port}`);
    expect(await failure(a, fast(fakeMailbox({ arrives: false })))).toBe(RECEIVE_TEST_ERRORS.late);
    const before = await recorded();
    expect(before?.failure).toBe(RECEIVE_TEST_ERRORS.late);
    expect(JSON.stringify(before)).not.toContain(PASSWORD);
    // A later success keeps the failure on record.
    await receiveTestEmail(a, fast(fakeMailbox()));
    const after = await recorded();
    expect(after?.ok_at).not.toBeNull();
    expect(after?.failed_at).toBe(before?.failed_at);
  });

  it("is refused without a mailbox, without a mail server, and for anyone who is not an Installation Admin", async () => {
    const a = await ready(false);
    expect(await failure(a, fast(fakeMailbox()))).toBe(RECEIVE_TEST_ERRORS.noMailbox);
    const w = await workspace(); cleanups.push(w.cleanup);
    await expect(receiveTestEmail(w.actor(await w.person("owner")), fast(fakeMailbox()))).rejects.toThrow(/Only Installation Admins/);
  });

  it("shows the last success and the last failure in Installation Health", async () => {
    const a = await ready();
    await failure(a, fast(fakeMailbox({ arrives: false })));
    await receiveTestEmail(a, fast(fakeMailbox()));
    await sendTestEmail(a, async () => ({ messageId: "x" }));
    const jobs = (await installationHealth(a)).jobs;
    expect(jobs.find((j) => j.id === "test-receive")).toMatchObject({ recorded: expect.stringContaining("Last failure") });
    expect(jobs.find((j) => j.id === "test-receive")?.at).not.toBeNull();
    expect(jobs.find((j) => j.id === "test-send")?.at).not.toBeNull();
  });

  it("allows a few a minute in all, for both tests together per kind, and posts nothing to a Workspace", async () => {
    const a = await ready();
    const { count: before } = await db().from("deliveries").select("id", { count: "exact", head: true });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => receiveTestEmail(a, fast(fakeMailbox()))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(TEST_EMAILS_PER_MINUTE);
    const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(String(refused.reason.message)).toMatch(/At most 3 tests a minute/);
    const { count } = await db().from("deliveries").select("id", { count: "exact", head: true });
    expect(count).toBe(before);
  });
});

describe("the minute's limit across both tests", () => {
  it("counts a send and a receive test together, so a few a minute in all", async () => {
    const a = await ready();
    await receiveTestEmail(a, fast(fakeMailbox()));
    await receiveTestEmail(a, fast(fakeMailbox()));
    await sendTestEmail(a, async () => ({ messageId: "x" }));
    await expect(sendTestEmail(a, async () => ({ messageId: "x" }))).rejects.toThrow(/At most 3 tests a minute/);
    await expect(receiveTestEmail(a, fast(fakeMailbox()))).rejects.toThrow(/At most 3 tests a minute/);
  });
});

describe("serverNameIn", () => {
  it("takes the first name of the topmost Authentication-Results, and only a plain host name", () => {
    expect(serverNameIn([{ key: "Authentication-Results", value: "mx.a.test 1; dkim=pass" }, { key: "authentication-results", value: "mx.b.test; spf=pass" }])).toBe("mx.a.test");
    expect(serverNameIn([{ key: "Authentication-Results", value: "evil name!; dkim=pass" }])).toBeNull();
    expect(serverNameIn([])).toBeNull();
  });
});

describe("Confirm this name", () => {
  const found = "mx.provider.test";
  const tested = async (a: Awaited<ReturnType<typeof ready>>) => receiveTestEmail(a, fast(fakeMailbox({ header: `Authentication-Results: ${found}; dmarc=pass header.from=example.test` })));

  it("stores only the name the latest successful test found, and the mailbox path then reads it", async () => {
    const a = await ready();
    await tested(a);
    await expect(confirmMailServerName(a, "evil.example.test")).rejects.toThrow(/another name/);
    expect((await settingsInEffect()).ZIFFR_MAILBOX_AUTHSERV_ID).toBeUndefined();
    expect(await confirmMailServerName(a, found)).toEqual({ name: found });
    expect((await settingsInEffect()).ZIFFR_MAILBOX_AUTHSERV_ID).toBe(found);
    expect((await installationSettingsView(a)).mailServerName).toEqual({ found, confirmed: found, source: "page" });
  });

  it("refuses before any test found a name, and a name typed through the settings save", async () => {
    const a = await ready();
    await expect(confirmMailServerName(a, found)).rejects.toThrow(/No test/);
    await receiveTestEmail(a, fast(fakeMailbox()));
    await expect(confirmMailServerName(a, found)).rejects.toThrow(/No test/);
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_AUTHSERV_ID: "evil.example.test" })).rejects.toThrow(/not a setting/);
  });

  it("is for an Installation Admin only", async () => {
    const a = await ready();
    await tested(a);
    const other = await person();
    await expect(confirmMailServerName(other, found)).rejects.toThrow();
    expect((await settingsInEffect()).ZIFFR_MAILBOX_AUTHSERV_ID).toBeUndefined();
  });

  it("is refused where the server's environment sets the name", async () => {
    const a = await ready();
    await tested(a);
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "set.on.server.test"; forgetStoredSettings();
    await expect(confirmMailServerName(a, found)).rejects.toThrow(/set on the server/);
  });

  it("is cleared when the mailbox host or address changes, and the old test's name can no longer be confirmed", async () => {
    // One Installation Admin: only the first claims the Installation. The mailbox is put back between the cases.
    const a = await ready();
    const original = { ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_ADDRESS: "ziffr@example.test" };
    for (const change of [{ ZIFFR_MAILBOX_HOST: "imap2.example.test" }, { ZIFFR_MAILBOX_ADDRESS: "other@example.test" }] as Record<string, string>[]) {
      await saveInstallationSettings(a, "mailbox", original);
      await tested(a);
      await confirmMailServerName(a, found);
      await saveInstallationSettings(a, "mailbox", change);
      expect((await settingsInEffect()).ZIFFR_MAILBOX_AUTHSERV_ID).toBeUndefined();
      await expect(confirmMailServerName(a, found)).rejects.toThrow(/No test/);
    }
  });

  it("keeps the confirmation when other mailbox settings change", async () => {
    const a = await ready();
    await tested(a);
    await confirmMailServerName(a, found);
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_USER: "ziffr2" });
    expect((await settingsInEffect()).ZIFFR_MAILBOX_AUTHSERV_ID).toBe(found);
  });

  it("drops the name of a test that finished after the mailbox was changed, so it cannot be confirmed for the new one", async () => {
    const a = await ready();
    const box = fakeMailbox({ header: `Authentication-Results: ${found}; dmarc=pass header.from=example.test` });
    // The host is changed while the test is under way (here: while its message is sent).
    const slow = fast(box, { transport: async (m) => { const r = await box.transport(m); await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: "imap-new.example.test" }); return r; } });
    expect((await receiveTestEmail(a, slow)).serverName).toBeNull();
    await expect(confirmMailServerName(a, found)).rejects.toThrow(/No test/);
  });

  it("refuses a name found on another mailbox than the one in effect", async () => {
    const a = await ready();
    await tested(a);
    // The test's record says it ran against the old host; the host changes without clearing it (as when the environment sets it).
    process.env.ZIFFR_MAILBOX_HOST = "imap-env.example.test"; forgetStoredSettings();
    try {
      await expect(confirmMailServerName(a, found)).rejects.toThrow(/mailbox was changed/);
    } finally { delete process.env.ZIFFR_MAILBOX_HOST; forgetStoredSettings(); }
  });

  it("ignores a page-confirmed name once the environment changed the mailbox, and uses it again when it matches", async () => {
    const a = await ready();
    await tested(a);
    await confirmMailServerName(a, found);
    expect(confirmedMailServerName(await settingsInEffect(), "ZIFFR_MAILBOX_AUTHSERV_ID", "ZIFFR_MAILBOX_AUTHSERV_FOR")).toBe(found);
    process.env.ZIFFR_MAILBOX_ADDRESS = "other@example.test"; forgetStoredSettings();
    try {
      expect(confirmedMailServerName(await settingsInEffect(), "ZIFFR_MAILBOX_AUTHSERV_ID", "ZIFFR_MAILBOX_AUTHSERV_FOR")).toBeUndefined();
    } finally { delete process.env.ZIFFR_MAILBOX_ADDRESS; forgetStoredSettings(); }
    expect(confirmedMailServerName(await settingsInEffect(), "ZIFFR_MAILBOX_AUTHSERV_ID", "ZIFFR_MAILBOX_AUTHSERV_FOR")).toBe(found);
  });

  it("clears the name and the mailbox it belonged to together, before a new mailbox is saved", async () => {
    const a = await ready();
    await tested(a);
    await confirmMailServerName(a, found);
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: "imap2.example.test" });
    const s = await settingsInEffect();
    expect(s.ZIFFR_MAILBOX_AUTHSERV_ID).toBeUndefined();
    expect(s.ZIFFR_MAILBOX_AUTHSERV_FOR).toBeUndefined();
    expect(await recorded()).toMatchObject({ server_name: null, mailbox_key: null });
  });

  it("never offers or confirms the SMTP relay's own name", async () => {
    const a = await ready();
    const box = fakeMailbox({ header: "Authentication-Results: smtp.example.test; dmarc=pass header.from=example.test" });
    expect((await receiveTestEmail(a, fast(box))).serverName).toBeNull();
    await expect(confirmMailServerName(a, "smtp.example.test")).rejects.toThrow(/No test/);
    expect(isRelayName("smtp.example.test", "smtp://u:x@smtp.example.test:587")).toBe(true);
    expect(isRelayName("example.test", "smtp://u:x@smtp.example.test:587")).toBe(true);
    expect(isRelayName("mx.provider.test", "smtp://u:x@smtp.example.test:587")).toBe(false);
  });
});
