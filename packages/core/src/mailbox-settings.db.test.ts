// The Mailbox settings against the real database (spec 0083, ticket 1; GLOSSARY: Mailbox): the password sealed and never
// returned, a host with options or inside the server's network refused, the environment over the page, and the reply
// address at the mailbox where one is set and as before where not.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { claimInstallation, prepareSetupCode } from "./installation-admins";
import { installationSettingsView, saveInstallationSettings } from "./installation-settings";
import { replyAddress } from "./mail";
import { mailboxFrom, mailboxReplyAddressIf } from "./mailbox";
import { mailHostResolver } from "./mail-hosts";
import { openSecret } from "./secrets";
import { forgetStoredSettings, settingContext, settingSources, settingsInEffect } from "./settings-in-effect";
import { workspace, SIGNED_IN } from "./test/db-fixtures";

const KEYS = ["ZIFFR_CLOUD_KEY", "ZIFFR_TURNSTILE_SITE_KEY", "ZIFFR_TURNSTILE_SECRET", "ZIFFR_TRIAL_MAX", "ZIFFR_DEMO", "ZIFFR_DEMO_DEFAULT", "ZIFFR_DEMO_ONLY", "ZIFFR_SMTP_URL", "ZIFFR_SMTP_URL_DEFAULT", "ZIFFR_MAIL_FROM", "ZIFFR_MAIL_FROM_DEFAULT", "ZIFFR_SITE_URL", "ZIFFR_INBOUND_DOMAIN", "ZIFFR_INBOUND_SECRET", "ZIFFR_SECRETS_KEY", "ZIFFR_INSTALLATION_ADMINS", "ZIFFR_TRIAL_DAYS", "ZIFFR_TRIAL_WEBHOOKS", "ZIFFR_ALLOW_PRIVATE_MAIL_HOST", "ZIFFR_MAILBOX_HOST", "ZIFFR_MAILBOX_PASSWORD", "ZIFFR_MAILBOX_ADDRESS", "ZIFFR_MAILBOX_USER", "ZIFFR_MAILBOX_PORT", "ZIFFR_TEAMS_APP_ID", "ZIFFR_TEAMS_APP_SECRET", "ZIFFR_TEAMS_TENANT_ID"];
const savedEnv: Record<string, string | undefined> = {};
let savedAdmins: Record<string, unknown>[] = [];
let savedSettings: Record<string, unknown>[] = [];
const cleanups: (() => Promise<void>)[] = [];
const realLookup = mailHostResolver.lookup;
/** Answers the tests give for names: *.example.test is a public address unless a test says otherwise, and any other
 * name is not found. No test asks the machine's own DNS. */
let answers: Record<string, string[]> = {};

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
  answers = {};
  mailHostResolver.lookup = async (host) => {
    const given = answers[host] ?? (host.endsWith(".example.test") ? ["93.184.216.34"] : []);
    if (!given.length) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
    return given.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
  };
  for (const k of KEYS) { savedEnv[k] = process.env[k]; delete process.env[k]; }
  process.env.ZIFFR_SITE_URL = "https://ziffr.example.test";
  // A fixed test key: 32 bytes, base64.
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  // The local Mailpit is on 127.0.0.1, which the page refuses without this.
  process.env.ZIFFR_ALLOW_PRIVATE_MAIL_HOST = "1";
  await db().from("installation_admins").delete().neq("person_id", "");
  await db().from("installation_settings").delete().neq("name", "");
  forgetStoredSettings();
});
afterEach(async () => {
  mailHostResolver.lookup = realLookup;
  vi.restoreAllMocks();
  for (const k of KEYS) if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k];
  for (const c of cleanups.splice(0)) await c();
  forgetStoredSettings();
});

/** A signed-in person with an address of their own, removed after the test. */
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

/** The Installation claimed by a new person, who is then its Installation Admin. */
async function admin() {
  let code = "";
  await prepareSetupCode({ fresh: true }, (c) => { code = c; });
  const a = await person();
  await claimInstallation(a, code);
  return a;
}

// An obviously fake value that no description can contain; not a real credential.
const PASSWORD = "aaaa-bbbb-qqqq-zzzz"; // gitleaks:allow
const VALUES = { ZIFFR_MAILBOX_ADDRESS: "Ziffr@Company.example.test", ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "ziffr@company.example.test", ZIFFR_MAILBOX_PASSWORD: PASSWORD };

describe("the Mailbox settings", () => {
  it("seals the password, bound to its name, and no read returns it", async () => {
    const a = await admin();
    await saveInstallationSettings(a, "mailbox", VALUES);
    const { data: rows } = await db().from("installation_settings").select("name, value, sealed");
    const row = rows!.find((r) => r.name === "ZIFFR_MAILBOX_PASSWORD")!;
    expect(row.sealed).toBe(true);
    expect(row.value).not.toContain(PASSWORD);
    expect(openSecret(row.value, settingContext("ZIFFR_MAILBOX_PASSWORD"))).toBe(PASSWORD);
    expect(openSecret(row.value, settingContext("ZIFFR_MAIL_FROM"))).toBeNull();
    const view = await installationSettingsView(a);
    expect(JSON.stringify(view)).not.toContain(PASSWORD);
    expect(JSON.stringify(view)).not.toContain(PASSWORD.slice(-4));
    const shown = view.sections.find((s) => s.id === "mailbox")!;
    expect(shown.working).toBe(true);
    expect(shown.settings.find((s) => s.name === "ZIFFR_MAILBOX_PASSWORD")).toMatchObject({ value: null, hint: null, source: "page" });
    expect(shown.settings.find((s) => s.name === "ZIFFR_MAILBOX_HOST")!.value).toBe("imap.example.test");
    // The Installation's audit names the setting, never its value.
    const events = (await db().from("installation_audit_events").select("kind, subject")).data ?? [];
    expect(JSON.stringify(events)).toContain("ZIFFR_MAILBOX_PASSWORD");
    expect(JSON.stringify(events)).not.toContain(PASSWORD);
  });

  it("refuses the password without ZIFFR_SECRETS_KEY, and anyone who is not an Installation Admin", async () => {
    const a = await admin();
    delete process.env.ZIFFR_SECRETS_KEY;
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_PASSWORD: PASSWORD })).rejects.toThrow(/ZIFFR_SECRETS_KEY/);
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
    const w = await workspace();
    cleanups.push(w.cleanup);
    await expect(saveInstallationSettings(w.actor(await w.person("owner")), "mailbox", VALUES)).rejects.toThrow(/Only Installation Admins/);
  });

  it("refuses options, a port, a user or an address in the host", async () => {
    const a = await admin();
    for (const host of ["imap.example.test:993", "imap.example.test?debug=1", "imap.example.test/x", "user@imap.example.test", "imap.example.test#a", "imap example.test", "[::1]", "imap..example.test", "imaps://imap.example.test"]) {
      await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: host }), host).rejects.toThrow(/host name only/);
    }
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_PORT: "0" })).rejects.toThrow(/port/);
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_ADDRESS: "Ziffr <z@example.test>" })).rejects.toThrow(/one plain email address/);
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_ADDRESS: "ziffr+x@company.example.test" })).rejects.toThrow(/cannot contain a plus sign/);
    expect((await db().from("installation_settings").select("name")).data).toEqual([]);
  });

  it("treats a server value that fails the page's checks as no mailbox, and never falls back to port 993", async () => {
    const good = { ZIFFR_MAILBOX_ADDRESS: "z@company.example.test", ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "z", ZIFFR_MAILBOX_PASSWORD: PASSWORD };
    expect(mailboxFrom(good)).not.toBeNull();
    for (const bad of [{ ZIFFR_MAILBOX_ADDRESS: "z+x@company.example.test" }, { ZIFFR_MAILBOX_ADDRESS: "z@company.example.test\nBcc: a@b.test" }, { ZIFFR_MAILBOX_HOST: "imap.example.test?debug=1" }, { ZIFFR_MAILBOX_PORT: "99999" }, { ZIFFR_MAILBOX_PORT: "abc" }, { ZIFFR_MAILBOX_USER: "z\nx" }]) {
      expect(mailboxFrom({ ...good, ...bad }), JSON.stringify(bad)).toBeNull();
    }
  });

  it("refuses a host inside the server's network without the exception, as the mail server is", async () => {
    const a = await admin();
    delete process.env.ZIFFR_ALLOW_PRIVATE_MAIL_HOST;
    answers["inside.example.test"] = ["10.0.0.8"];
    answers["split.example.test"] = ["93.184.216.34", "fd00::25"];
    answers["gone.example.test"] = [];
    for (const host of ["localhost", "10.0.0.5", "127.0.0.1", "mail", "inside.example.test", "split.example.test"]) {
      await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: host }), host).rejects.toThrow(/ZIFFR_ALLOW_PRIVATE_MAIL_HOST/);
    }
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: "gone.example.test" })).rejects.toThrow(/could not be found/);
    expect((await db().from("installation_settings").select("name")).data).toEqual([]);
    process.env.ZIFFR_ALLOW_PRIVATE_MAIL_HOST = "1";
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: "inside.example.test" });
  });

  it("lets the environment win over the page, and the page not change it", async () => {
    const a = await admin();
    await saveInstallationSettings(a, "mailbox", VALUES);
    process.env.ZIFFR_MAILBOX_HOST = "imap.server.example.test";
    process.env.ZIFFR_MAILBOX_PASSWORD = "from-the-server";
    forgetStoredSettings();
    const effect = await settingsInEffect();
    expect(effect.ZIFFR_MAILBOX_HOST).toBe("imap.server.example.test");
    expect(effect.ZIFFR_MAILBOX_PASSWORD).toBe("from-the-server");
    expect(effect.ZIFFR_MAILBOX_USER).toBe(VALUES.ZIFFR_MAILBOX_USER);
    expect(await settingSources()).toMatchObject({ ZIFFR_MAILBOX_HOST: "server", ZIFFR_MAILBOX_USER: "page" });
    await expect(saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_HOST: "imap.other.example.test" })).rejects.toThrow(/set on the server/);
    expect(JSON.stringify(await installationSettingsView(a))).not.toContain("from-the-server");
  });

  it("is set only when address, host, user and password all are, with port 993 unless told", async () => {
    const a = await admin();
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_ADDRESS: "z@company.example.test", ZIFFR_MAILBOX_HOST: "imap.example.test" });
    expect(mailboxFrom(await settingsInEffect())).toBeNull();
    expect((await installationSettingsView(a)).sections.find((s) => s.id === "mailbox")!.working).toBe(false);
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_USER: "z", ZIFFR_MAILBOX_PASSWORD: PASSWORD });
    expect(mailboxFrom(await settingsInEffect())).toMatchObject({ host: "imap.example.test", port: 993, user: "z" });
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_PORT: "1993" });
    expect(mailboxFrom(await settingsInEffect())!.port).toBe(1993);
  });
});

describe("the reply address", () => {
  it("is reply+token at the replies domain with no mailbox set; at the mailbox once one is set and read", async () => {
    const a = await admin();
    await saveInstallationSettings(a, "replies", { ZIFFR_INBOUND_DOMAIN: "in.example.test" });
    // No Mailbox set: reply+token at the replies domain.
    expect(replyAddress("tok123", await settingsInEffect())).toBe("reply+tok123@in.example.test");
    await saveInstallationSettings(a, "mailbox", VALUES);
    // The Mailbox is set and read: the address is the Mailbox's.
    expect(replyAddress("tok123", await settingsInEffect())).toBe("ziffr+tok123@company.example.test");
    expect(mailboxReplyAddressIf(true, "tok123", await settingsInEffect())).toBe("ziffr+tok123@company.example.test");
    expect(mailboxReplyAddressIf(false, "tok123", await settingsInEffect())).toBeNull();
    await saveInstallationSettings(a, "mailbox", { ZIFFR_MAILBOX_PASSWORD: null });
    expect(mailboxReplyAddressIf(true, "tok123", await settingsInEffect())).toBeNull();
  });
});
