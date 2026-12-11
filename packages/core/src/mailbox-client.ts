// The way into the Mailbox (spec 0083, ticket 2; GLOSSARY: Mailbox): a small interface the poller works against, so its
// rules are tried with a fake, and the one real client, over IMAP with TLS only and the certificate checked. The client
// is told the address that checkedMailHost found and the host's name for the certificate, so a name that changes its
// address after it was checked reaches nothing new. The password stays inside the connection: nothing here logs it, a
// message's words or a header, and a failure is turned into plain words (mailboxFailureWords) before it leaves.
import { ImapFlow } from "imapflow";
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** What the poller learns about a message without reading it: its place, size, flags, Message-ID, who it is from and the addresses it was sent to (To and Cc). */
export type MailboxMessage = { uid: number; size: number; flagged: boolean; messageId: string | null; from: string | null; to: string[] };

/** One open connection to the Mailbox's inbox. */
export interface MailboxSession {
  /** The numbering this mailbox uses (UIDVALIDITY: when it changes, every UID means something else) and the highest UID in it now. */
  info(): { uidValidity: number; top: number };
  /** The messages with a UID above `uid`, seen or not, oldest first, at most `limit`, summarised from their envelopes only. */
  after(uid: number, limit: number): Promise<MailboxMessage[]>;
  /** The messages at these UIDs (the ones that no longer exist are left out), summarised from their envelopes only. */
  messages(uids: number[]): Promise<MailboxMessage[]>;
  /** The whole message, or null when it is larger than `maxBytes`. */
  source(uid: number, maxBytes: number): Promise<Uint8Array | null>;
  /** Marks a message seen and flagged, so it is not taken again and the person can tell it waits. */
  hold(uid: number): Promise<void>;
  /** Deletes a message: marks it deleted and expunges just it. Without UIDPLUS it is only marked seen and deleted and left
   * in the mailbox, because a plain EXPUNGE would also remove other messages someone else had marked deleted. */
  remove(uid: number): Promise<void>;
  /** Ends the connection; never throws. */
  close(): Promise<void>;
}

/** Where to connect: the checked address, the name TLS checks the certificate against (absent for an address typed as one), the port and the login. */
export type MailboxTarget = { address: string; servername?: string; port: number; user: string; password: string };

/** Opens a session; the real one is imapflowConnector, tests put in a fake. */
export type MailboxConnector = (target: MailboxTarget) => Promise<MailboxSession>;

/** The most envelopes looked at in one run: a mailbox with a great deal of other mail in it is read a part at a time, from the place the last run reached. */
export const MAILBOX_SCAN_LIMIT = 200;

type Failing = { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string };

/** What went wrong with the mailbox, in plain words, from whatever the connection threw. Never carries the server's own
 * text, the user or the password. */
export function mailboxFailureWords(e: unknown): string {
  const f = (e ?? {}) as Failing;
  const code = String(f.code ?? "");
  if (f.authenticationFailed || code === "AUTHENTICATIONFAILED" || code === "AUTHORIZATIONFAILED") return "The mailbox did not accept the user or password.";
  if (code === "ENOTFOUND" || code === "EDNS" || code === "EAI_AGAIN") return "The mailbox host was not found.";
  if (code === "EPRIVATEHOST") return "The mailbox host is inside this server's own network.";
  if (code === "ECONNREFUSED") return "The mailbox host refused the connection; the port may be closed.";
  if (code === "ETIMEDOUT" || code === "ETIMEOUT" || code === "ESOCKETTIMEDOUT" || code === "ECONNRESET") return "The mailbox did not answer in time.";
  if (/^(ERR_TLS|CERT_|DEPTH_ZERO|UNABLE_TO_|SELF_SIGNED|HOSTNAME_MISMATCH|ERR_SSL)/.test(code) || /certificate|tls|ssl/i.test(String(f.message ?? ""))) return "The mailbox's certificate could not be trusted, or it does not speak TLS on that port.";
  return "The mailbox could not be read.";
}

const addressesOf = (list: { address?: string }[] | undefined) => (list ?? []).flatMap((a) => (a.address ? [a.address] : []));

/** The real connector: IMAP over TLS (never plain text, never STARTTLS), the certificate checked against the host's name. */
export const imapflowConnector: MailboxConnector = async (t) => {
  refuseWayOutInShowcaseOnly();
  const client = new ImapFlow({
    host: t.address,
    port: t.port,
    secure: true,
    servername: t.servername,
    tls: { rejectUnauthorized: true, servername: t.servername },
    auth: { user: t.user, pass: t.password },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });
  // An error event with no listener would end the process; the failure shows in the call that was waiting.
  client.on("error", () => {});
  await client.connect();
  let lock: { release(): void };
  try {
    lock = await client.getMailboxLock("INBOX");
  } catch (e) {
    await client.logout().catch(() => {});
    throw e;
  }
  const summarise = async (uids: number[]): Promise<MailboxMessage[]> => {
    const out: MailboxMessage[] = [];
    if (!uids.length) return out;
    for await (const m of client.fetch(uids, { uid: true, envelope: true, size: true, flags: true }, { uid: true })) {
      out.push({ uid: m.uid, size: Number(m.size ?? 0), flagged: m.flags?.has("\\Flagged") ?? false, messageId: m.envelope?.messageId ?? null, from: addressesOf(m.envelope?.from)[0]?.toLowerCase() ?? null, to: [...addressesOf(m.envelope?.to), ...addressesOf(m.envelope?.cc)] });
    }
    return out.sort((a, b) => a.uid - b.uid);
  };
  return {
    info() {
      const box = client.mailbox as { uidValidity?: bigint | number; uidNext?: number } | false;
      return { uidValidity: box ? Number(box.uidValidity ?? 0) : 0, top: box ? Math.max(0, Number(box.uidNext ?? 1) - 1) : 0 };
    },
    async after(uid, limit) {
      // `N:*` always answers with the last message even when it is below N, so what is not above `uid` is dropped here.
      const found = (await client.search({ uid: `${uid + 1}:*` }, { uid: true })) || [];
      return summarise(found.filter((u) => u > uid).sort((a, b) => a - b).slice(0, limit));
    },
    async messages(uids) {
      return summarise(uids.slice(0, MAILBOX_SCAN_LIMIT));
    },
    async source(uid, maxBytes) {
      const downloaded = await client.download(String(uid), undefined, { uid: true, maxBytes: maxBytes + 1 });
      // No `content` means the message is gone from the Mailbox; there is nothing to read.
      const content = downloaded.content;
      if (!content) return null;
      const parts: Buffer[] = [];
      let size = 0;
      for await (const chunk of content) {
        size += chunk.length;
        if (size > maxBytes) { content.destroy(); return null; }
        parts.push(chunk as Buffer);
      }
      return new Uint8Array(Buffer.concat(parts));
    },
    async hold(uid) {
      await client.messageFlagsAdd(String(uid), ["\\Seen", "\\Flagged"], { uid: true });
    },
    async remove(uid) {
      // imapflow's messageDelete falls back to a plain EXPUNGE without UIDPLUS, which removes every message flagged \Deleted.
      if (client.capabilities.has("UIDPLUS")) await client.messageDelete(String(uid), { uid: true });
      else await client.messageFlagsAdd(String(uid), ["\\Seen", "\\Deleted"], { uid: true });
    },
    async close() {
      lock.release();
      await client.logout().catch(() => {});
    },
  };
};
