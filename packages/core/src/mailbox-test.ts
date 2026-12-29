// Receive a test email (spec 0083, ticket 3; GLOSSARY: Mailbox, Installation Settings, Installation Admin): the test on the
// mail settings that proves the way back. Ziffr sends a message to the Mailbox with a plus address of its own through the
// SMTP server, reads it from the Mailbox over IMAP, deletes it, and says in plain words what failed. It also reads the
// name the mail server wrote in Authentication-Results, to show for the sender check. It records and posts nothing in a
// Workspace: the plus address is no reply token, so the poller leaves the message alone, and the test deletes it itself.
// Limited a few a minute. Security: nothing here logs or returns a password, a user, an address typed into the settings, the
// server's own words or any message text; a failure is one of the fixed answers below.
import { randomBytes } from "node:crypto";
import PostalMime from "postal-mime";
import { authResults } from "./inbound-email";
import { MAILBOX_AUTHSERV_FOR_SETTING, MAILBOX_AUTHSERV_SETTING } from "./installation-catalogue";
import { assertFreshInstallationAdmin, assertInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { claimMailTest, noteMailTest, TEST_EMAIL_ERRORS, testEmailError } from "./installation-settings";
import { composed, mailEnabled, smtpTransportWith, type MailTransport } from "./mail";
import { checkedMailHost } from "./mail-hosts";
import { imapflowConnector, mailboxFailureWords, type MailboxConnector } from "./mailbox-client";
import { mailboxFrom, mailboxKey } from "./mailbox";
import { db } from "./db";
import { forgetStoredSettings, settingsInEffect, settingSources } from "./settings-in-effect";

/** Seconds the test waits for its message to arrive. */
export const RECEIVE_TEST_SECONDS = 60;

/** The fixed answers a failed Receive a test email gives, besides those of the mailbox connection and of sending. */
export const RECEIVE_TEST_ERRORS = {
  noMailbox: "Set up the mailbox first: its address, host, user and password.",
  noMail: "Set the mail server and a sender first: the test sends its message through them.",
  plus: "The mail server or the mailbox refused an address with a plus (name+anything@domain). Replies need such addresses to work: turn them on for the mailbox, or use a mailbox that takes them.",
  late: "The test email did not arrive in time. The mailbox may refuse addresses with a plus, may put such mail in another place, or is slow. Check the mailbox's own settings and try again.",
} as const;

/** What the test needs from outside, so tests put in their own. */
export type ReceiveTestDeps = {
  transport?: MailTransport;
  connect?: MailboxConnector;
  resolve?: (host: string) => Promise<{ address: string; servername?: string }>;
  /** Milliseconds to wait for the message, and between looks. */
  waitMs?: number;
  everyMs?: number;
};

/** What a good test says: the plus address it used, and the mail server's name from the message, or null where the message carried none. */
export type ReceiveTestResult = { address: string; serverName: string | null };

/** The mail server's name in the topmost Authentication-Results header of a message, or null. Only a plain host name (with a dot, so never a lone word like "evil") is taken. */
export function serverNameIn(headers: { key: string; value: string }[]): string | null {
  const h = headers.find((x) => x.key.toLowerCase() === "authentication-results");
  const id = h ? authResults(h.value)[0]?.split(" ")[0] : undefined;
  return id && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(id) && id.length <= 200 ? id : null;
}

/** Whether a name is the SMTP relay's own (the same host, or one a sub-domain of the other): the header may then have been written by the relay on the way, not by the mailbox's server, so the name proves nothing about the mailbox. */
export function isRelayName(name: string, smtpUrl: string | undefined): boolean {
  let relay: string;
  try { relay = new URL(smtpUrl ?? "").hostname.toLowerCase(); } catch { return false; }
  const n = name.toLowerCase();
  return !!relay && (n === relay || n.endsWith(`.${relay}`) || relay.endsWith(`.${n}`));
}

async function failWith(words: string): Promise<never> {
  await noteMailTest("receive", words);
  throw new Error(words);
}

/** Runs the test for an Installation Admin. Refuses past a few a minute. Throws one of the fixed answers; answers the plus address and the mail server's name on success. */
export async function receiveTestEmail(actor: InstallationActor, deps: ReceiveTestDeps = {}): Promise<ReceiveTestResult> {
  await assertInstallationAdmin(actor);
  const settings = await settingsInEffect();
  const box = mailboxFrom(settings);
  if (!box) throw new Error(RECEIVE_TEST_ERRORS.noMailbox);
  if (!settings.ZIFFR_SMTP_URL || !mailEnabled(settings)) throw new Error(RECEIVE_TEST_ERRORS.noMail);
  const { data: me } = await db().from("profiles").select("name").eq("id", actor.personId).maybeSingle();
  await claimMailTest(actor, String(me?.name ?? "Someone"), "setting.test_mailbox", "ZIFFR_MAILBOX_HOST");

  // The shape is no reply token (those are 32 characters), so the poller never looks at it.
  const at = box.address.lastIndexOf("@");
  const address = `${box.address.slice(0, at)}+test-${randomBytes(6).toString("hex")}@${box.address.slice(at + 1)}`;
  const wanted = address.toLowerCase();

  // Connect first: a mailbox that cannot be read is told before any mail is sent.
  let session;
  try {
    const target = await (deps.resolve ?? checkedMailHost)(box.host);
    session = await (deps.connect ?? imapflowConnector)({ ...target, port: box.port, user: box.user, password: box.password });
  } catch (e) {
    return failWith(mailboxFailureWords(e));
  }
  try {
    const top = session.info().top;
    try {
      await (deps.transport ?? smtpTransportWith(settings))(composed({
        to: address, subject: "Ziffr: test of the mailbox",
        text: "This is a test from Ziffr. It reads this message from the mailbox and deletes it. You do not need to do anything.",
      }));
    } catch (e) {
      const words = testEmailError(e);
      return failWith(words === TEST_EMAIL_ERRORS.recipient ? RECEIVE_TEST_ERRORS.plus : `Sending the test message failed. ${words}`);
    }
    const until = Date.now() + (deps.waitMs ?? RECEIVE_TEST_SECONDS * 1000);
    for (;;) {
      let found;
      try {
        found = (await session.after(top, 50)).find((m) => m.to.some((a) => a.toLowerCase() === wanted));
      } catch (e) {
        return failWith(mailboxFailureWords(e));
      }
      if (found) {
        let serverName: string | null = null;
        try {
          const raw = await session.source(found.uid, 256 * 1024);
          if (raw) serverName = serverNameIn((await PostalMime.parse(raw, { maxNestingDepth: 20 })).headers);
          await session.remove(found.uid);
        } catch (e) {
          return failWith(mailboxFailureWords(e));
        }
        // A name the SMTP relay could have written is no name of the mailbox's server: never offered.
        if (serverName && isRelayName(serverName, settings.ZIFFR_SMTP_URL)) serverName = null;
        const key = mailboxKey(box);
        await noteMailTest("receive", null, { serverName, mailboxKey: key });
        // The test can run a minute: if the mailbox was changed meanwhile, the name belongs to the old one and is dropped
        // (confirming also checks the key, so this only keeps a stale name from being shown).
        const now = mailboxFrom(await settingsInEffect());
        if (serverName && (!now || mailboxKey(now) !== key)) {
          await noteMailTest("receive", null, { serverName: null, mailboxKey: key });
          serverName = null;
        }
        return { address, serverName };
      }
      if (Date.now() >= until) return failWith(RECEIVE_TEST_ERRORS.late);
      await new Promise((r) => setTimeout(r, deps.everyMs ?? 3000));
    }
  } finally {
    await session.close();
  }
}

/** Confirms, as the name for the mailbox's sender check, the mail server name the latest successful Receive a test email found. For an Installation Admin only. `shown` is the name the page showed: it is only a guard against a newer test having found another name, never the value stored; what is stored is read here from the test's record, so a browser cannot choose a name. Refuses where the environment sets it, where no test found a name, and where the name shown is no longer the one found. */
export async function confirmMailServerName(actor: InstallationActor, shown: string): Promise<{ name: string }> {
  await assertFreshInstallationAdmin(actor);
  if ((await settingSources())[MAILBOX_AUTHSERV_SETTING] === "server") throw new Error("The mail server's name is set on the server; change it there.");
  const settings = await settingsInEffect();
  const box = mailboxFrom(settings);
  if (!box) throw new Error(RECEIVE_TEST_ERRORS.noMailbox);
  const { data, error } = await db().from("installation_mail_tests").select("server_name, mailbox_key").eq("test", "receive").maybeSingle();
  if (error) throw new Error("The test's result could not be read. Try again.");
  const found = (data?.server_name as string | null) ?? null;
  if (!found) throw new Error("No test has found the mail server's name yet. Choose Receive a test email first.");
  if (typeof shown !== "string" || shown !== found) throw new Error("The last test found another name. Look at it again and confirm that one.");
  // The name counts only for the mailbox it was found on (host and address), and never when it is the SMTP relay's own.
  if (data?.mailbox_key !== mailboxKey(box)) throw new Error("The mailbox was changed since the last test. Choose Receive a test email again.");
  if (isRelayName(found, settings.ZIFFR_SMTP_URL)) throw new Error("That name is the mail server's that sends Ziffr's mail, not the mailbox's. Choose Receive a test email again with a mailbox whose own server writes it.");
  // One statement, so the name never stands without the mailbox it belongs to.
  const row = { sealed: false, set_by: null, updated_by: actor.personId, updated_at: new Date().toISOString() };
  const { error: saveError } = await db().from("installation_settings").upsert([{ name: MAILBOX_AUTHSERV_SETTING, value: found, ...row }, { name: MAILBOX_AUTHSERV_FOR_SETTING, value: mailboxKey(box), ...row }]);
  if (saveError) throw new Error("The name could not be saved. Try again.");
  forgetStoredSettings();
  await recordInstallationEvent(actor.personId, "setting.set", MAILBOX_AUTHSERV_SETTING);
  return { name: found };
}
