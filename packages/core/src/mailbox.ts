// The Mailbox (spec 0083, ticket 1; GLOSSARY: Mailbox): the one ordinary mailbox Ziffr takes replies from, as Installation
// Settings: its address, IMAP host, port, user and password. Pure: reads the settings in effect, so the environment
// wins over the page as it does for the mail server. The password is sealed on the page like the SMTP one (see
// installation-settings.ts) and only ever leaves this module inside a Mailbox for the poller (a later ticket); no view,
// log or audit entry carries it. The host check reuses mail-hosts.ts, the same exception as the SMTP host.
import { createHash } from "node:crypto";
import { headerSafe, isAddress } from "./mail";
import { privateMailHost, privateMailHostsAllowed } from "./mail-hosts";
import type { Settings } from "./settings-in-effect";

/** The port taken when none is set: IMAP over TLS. TLS is the only way in, so there is no plain-text port. */
export const MAILBOX_PORT = 993;

/** What the poller needs to open the mailbox. Never sent to a browser. */
export type Mailbox = { address: string; host: string; port: number; user: string; password: string };

/** The refusal for a host inside the server's own network, in the words the page shows. */
export const MAILBOX_PRIVATE_HOST = "That mailbox host is inside this server's own network. To use one there, set ZIFFR_ALLOW_PRIVATE_MAIL_HOST=1 on the server.";

/** Why a host cannot be the mailbox's, or null: a host name or IPv4 address only, never a user, port or ?options, and
 * not inside the server's own network unless the server allows it (the SMTP host's exception). */
export function mailboxHostProblem(v: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/i.test(v) || /\.\./.test(v)) return "The mailbox host is a host name only, such as imap.example.com: no user, port, address or ?options.";
  if (privateMailHost(v) && !privateMailHostsAllowed()) return MAILBOX_PRIVATE_HOST;
  return null;
}

/** Why a port cannot be the mailbox's, or null. */
export const mailboxPortProblem = (v: string): string | null => (/^\d{1,5}$/.test(v) && Number(v) >= 1 && Number(v) <= 65535 ? null : "The mailbox port is a number from 1 to 65535. Empty: 993, which is IMAP over TLS.");

/** Why a user name or password cannot be the mailbox's, or null: one line, not too long. */
export const mailboxLoginProblem = (v: string, what: "user" | "password"): string | null => (/^[^\u0000-\u001f\u007f]{1,200}$/.test(v) ? null : `The mailbox ${what} is one line of at most 200 characters.`);

/** Why an address cannot be the mailbox's, or null: one plain address, and no plus sign before the @, because Ziffr adds
 * its own (`name+token@domain`) and a poller would read the wrong token from `name+x+token@domain`. */
export function mailboxAddressProblem(v: string): string | null {
  if (!isAddress(v) || headerSafe(v) !== v) return "The mailbox address is one plain email address, such as ziffr@company.com.";
  if (v.slice(0, v.lastIndexOf("@")).includes("+")) return "The mailbox name cannot contain a plus sign; Ziffr adds its own.";
  return null;
}

/** The mailbox these settings describe, or null unless the address, host, user and password are all set. */
export function mailboxFrom(settings: Settings): Mailbox | null {
  const address = (settings.ZIFFR_MAILBOX_ADDRESS ?? "").trim();
  const host = (settings.ZIFFR_MAILBOX_HOST ?? "").trim();
  const user = settings.ZIFFR_MAILBOX_USER ?? "";
  const password = settings.ZIFFR_MAILBOX_PASSWORD ?? "";
  const at = address.lastIndexOf("@");
  if (at < 1 || at === address.length - 1 || !host || !user || !password) return null;
  // Values set on the server are checked as the page checks them: one that fails means no mailbox, never a guess.
  const port = (settings.ZIFFR_MAILBOX_PORT ?? "").trim();
  if (mailboxAddressProblem(address) || mailboxHostProblem(host) || (port && mailboxPortProblem(port)) || mailboxLoginProblem(user, "user") || mailboxLoginProblem(password, "password")) return null;
  return { address, host, port: port ? Number(port) : MAILBOX_PORT, user, password };
}

/** A fingerprint of the mailbox's host and address, compared without case: the confirmed mail server name only counts for the mailbox it was found on. */
export const mailboxKey = (m: Pick<Mailbox, "host" | "address">): string => createHash("sha256").update(`ziffr-mailbox:${m.host.toLowerCase()}\n${m.address.toLowerCase()}`).digest("hex");

/** The mail server name confirmed for the mailbox in effect, or undefined where none is confirmed or it was found on another mailbox (also where the environment changed the host or address). */
export function confirmedMailServerName(settings: Settings, name: string, forKey: string): string | undefined {
  // A name the server's own environment sets is the operator's choice, not a page confirmation: it needs no mailbox key.
  if (process.env[name]) return process.env[name];
  const box = mailboxFrom(settings);
  return box && settings[name] && settings[forKey] === mailboxKey(box) ? settings[name] : undefined;
}

/** Whether a mailbox is set up with these settings. */
export const mailboxConfigured = (settings: Settings): boolean => mailboxFrom(settings) !== null;

/** The reply address of a token at the mailbox: `<mailbox name>+<token>@<mailbox domain>`, or null where no mailbox is set. */
export function mailboxReplyAddress(token: string, settings: Settings): string | null {
  const m = mailboxFrom(settings);
  if (!m) return null;
  const at = m.address.lastIndexOf("@");
  return `${m.address.slice(0, at).toLowerCase()}+${token}@${m.address.slice(at + 1).toLowerCase()}`;
}

/** Whether replies are read from the Mailbox: the poller (mailbox-poller.ts, the job `replies`) does it, so a reply address at the mailbox is safe to give out. */
export const MAILBOX_IS_READ = true;

/** The shape of a reply's token: 32 characters of base64url, as deliveries.reply_token. */
const TOKEN = /^([A-Za-z0-9_-]{32})(?:\.([0-9a-f]{10}))?$/i;

/** What a reply address holds after its plus: the token, and, where the mail made an offer, the offer's mark. */
export function replyPart(part: string): { token: string; tag: string | null } | null {
  const m = TOKEN.exec(part);
  return m ? { token: m[1], tag: m[2]?.toLowerCase() ?? null } : null;
}

/** The offer mark of the address among these that holds the token, or null. */
export function offerTagIn(addresses: readonly string[], token: string): string | null {
  for (const a of addresses) {
    const local = a.trim().slice(0, a.trim().lastIndexOf("@"));
    const held = replyPart(local.slice(local.lastIndexOf("+") + 1));
    if (held?.token === token && held.tag) return held.tag;
  }
  return null;
}

/** The reply tokens that addresses hold for this mailbox: the text after the LAST plus of the local part, only where the
 * rest of the local part is the mailbox name and the domain is the mailbox's (both compared without case, as mail
 * servers do). Anything else, such as `name+x+token@domain` read from the wrong plus, holds no token. The token itself
 * keeps its case. */
export function mailboxTokens(addresses: readonly string[], mailboxAddress: string): string[] {
  const at = mailboxAddress.lastIndexOf("@");
  const name = mailboxAddress.slice(0, at).toLowerCase();
  const domain = mailboxAddress.slice(at + 1).toLowerCase();
  const found = addresses.flatMap((raw) => {
    const a = raw.trim();
    const i = a.lastIndexOf("@");
    if (i < 1 || a.indexOf("@") !== i || a.slice(i + 1).toLowerCase() !== domain) return [];
    const local = a.slice(0, i);
    const plus = local.lastIndexOf("+");
    if (plus < 1 || local.slice(0, plus).toLowerCase() !== name) return [];
    const held = replyPart(local.slice(plus + 1));
    return held ? [held.token] : [];
  });
  return [...new Set(found)];
}

/** The reply address of a token: at the mailbox only when it is read and set, else null (the caller uses the replies domain). Pure, with the flag as an argument so both ways are testable. */
export const mailboxReplyAddressIf = (read: boolean, token: string, settings: Settings): string | null => (read ? mailboxReplyAddress(token, settings) : null);

/** Hours a message kept for a later try is looked at; a copy-looking message (see `pendingVerdict`) is left alone after this. */
const MAILBOX_WAIT_HOURS = { limited: 24, retry: 72, copy: 24 } as const;

/** What a run does with a message kept for a later try, by its kind and age: "delete" only for a reply that stayed over the
 * hourly limit for a day, "drop" to forget the row and leave the message untouched for good, "wait" to leave the row and not
 * look at the message yet, "try" to hand it to receiveEmail again. A "copy" is a message whose Message-ID someone else's
 * reply already used (not told as a copy by the poller's own key): it is never deleted, only left alone. */
export function pendingVerdict(kind: string, ageHours: number): "delete" | "drop" | "wait" | "try" {
  if (kind === "copy") return ageHours >= MAILBOX_WAIT_HOURS.copy ? "drop" : "wait";
  if (kind === "limited") return ageHours >= MAILBOX_WAIT_HOURS.limited ? "delete" : "try";
  return ageHours >= MAILBOX_WAIT_HOURS.retry ? "drop" : "try";
}

/** What the sweep does with a held reply's row: "settle" (its own held reply is gone before its link could run out, so the
 * person confirmed it: delete the message, tell nobody), "expire" (14 days old: delete and tell the person, unless the held
 * reply is gone and cannot be told from a confirmed one, then "quiet"), or "wait". Unsure means nothing is said. */
export function heldVerdict(o: { ageMs: number; replyId: number | null; replyGone: boolean; days: number; linkHours: number }): "settle" | "expire" | "quiet" | "wait" {
  const old = o.ageMs >= o.days * 86_400_000;
  const early = o.ageMs < (o.linkHours - 1) * 3_600_000;
  if (!old && o.replyId != null && o.replyGone && early) return "settle";
  if (!old) return "wait";
  return o.replyId != null && o.replyGone && !early ? "quiet" : "expire";
}
