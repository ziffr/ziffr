// Sending email (spec 0004, ticket #71; GLOSSARY: Delivery, Connection). The Email Connection has always worded each
// Delivery; this sends it, as plain text and as HTML with buttons for its links (composed), through SMTP
// (ZIFFR_SMTP_URL, from ZIFFR_MAIL_FROM, as the settings in effect have them: the environment, else the Installation
// Settings page). Only to a member or Contact of the
// Delivery's workspace, at the address that workspace keeps, never in the demo, and nothing at all without settings.
// Addresses are looked up when sending and never stored with the Delivery.
import { randomBytes, randomUUID } from "node:crypto";
import nodemailer, { type SendMailOptions, type Transporter } from "nodemailer";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { archivedMetricHolds, failForGood, FORM_LINK, hashed, mayAskToResume, RESUME_NOT_SENT, RESUME_REF, withFormLink, withResumeLink } from "./internal/delivery-send";
import { withActionLink } from "./internal/action-link-mail";
import { withApprovalNote } from "./internal/approval-note";
import { STOPPED_REASON } from "./prompt-route";
import { checkedMailHost } from "./mail-hosts";
import { MAILBOX_IS_READ, mailboxConfigured, mailboxReplyAddressIf } from "./mailbox";
import { effectiveLimit } from "./limits";
import { Refused } from "./actor";
import { assertMayLeave, heldBack, isPracticeWorkspace, neverRouted, PRACTICE_HELD } from "./practice";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { settingsInEffect, settingsInEffectFresh, type Settings } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { signDigestToken } from "./usage-digest-token";
import { emailHtml, emailLogo, LOGO_CID, WORDMARK_CID, ziffrEmailHtml, LAYOUT_MARK, type EmailContent } from "./branded-email";
import { EMAIL_WORDMARK_PNG } from "./email-wordmark.generated";
import { appendedLink, buttonTo, plainWords, mailName, unlinked, type MailAction } from "./mail-links";
import { workspaceLook } from "./workspace-look";
import { claimTrialSend, keepInOutbox } from "./trials";
import { sendingHeldBack } from "./user-block";
import { refuseWayOutInShowcaseOnly, showcaseOnly } from "./showcase-switch";

/** Whether this person has a Channel Test by email waiting for its reply (spec 0129): only then does a Test Message get a reply address of its own. */
async function channelTestWaits(workspaceId: string, personId: string): Promise<boolean> {
  const { data } = await db().from("channel_tests").select("id").eq("workspace_id", workspaceId).eq("person_id", personId).eq("channel", "email").in("state", ["waiting", "wrong_sender"]).gt("expires_at", new Date().toISOString()).maybeSingle();
  return Boolean(data);
}

/** How often a message is tried before it counts as failed, unless ZIFFR_LIMIT_SEND_ATTEMPTS says otherwise (the default). */
export const MAX_ATTEMPTS = sendingLimitDefault("sendAttempts");

/** What a send did: sent, failed (and will be retried, or not after MAX_ATTEMPTS), or nothing to do. */
export type SendResult = "sent" | "failed" | "skipped" | "waiting";

/** Emails one workspace may send in 24 hours, unless ZIFFR_LIMIT_EMAILS_PER_WORKSPACE_PER_DAY says otherwise (the default); the rest wait in the queue. */
export const MAIL_PER_WORKSPACE_PER_DAY = sendingLimitDefault("mailPerWorkspace");
/** Emails one inbox may get in an hour, from all workspaces together (counted by mailboxKey); the rest wait. */
export const MAIL_PER_RECIPIENT_PER_HOUR = 20;
/** Emails one person may cause in 24 hours (as the sender of Prompts, questions, notices), from all their workspaces, unless ZIFFR_LIMIT_EMAILS_PER_PERSON_PER_DAY says otherwise (the default). */
export const MAIL_PER_SENDER_PER_DAY = sendingLimitDefault("mailPerPerson");

/** Stands in a Prompt's stored text for the recipient's personal form link, which is added only when it is sent. */
export { FORM_LINK };

/** The kinds of Delivery a person can stop by email with one click: asking for values and reminding. */
export const OPT_OUT_KINDS = ["prompt", "reminder"];

/** An email ready to go out: always the plain text, and with the Workspace's Theme also the same words as HTML (branded-email.ts)
 * and its logo as a picture to attach (shown as cid:ziffr-logo). `replyTo` is the Delivery's own reply address, when replies come back.
 * `action` is the address Ziffr itself added to the words: the HTML's button, never taken from the words (mail-links.ts). */
export type OutgoingMail = { to: string; subject: string; text: string; html?: string; logo?: { content: Buffer; contentType: string }; fromName?: string; replyTo?: string; unsubscribe?: string; action?: MailAction;
  /** A sender of its own instead of ZIFFR_MAIL_FROM, from the Installation's settings only (Tips, spec 0091; Deck Mails). */
  from?: string;
  /** The Amazon SES configuration set to send it under, from the Installation's settings only (Deck Mails). */
  sesConfigurationSet?: string;
  /** Files that go with it: a Deck Mail's PowerPoint file (deck-mails.ts) and nothing else. */
  files?: { filename: string; content: Buffer; contentType: string }[];
  /** Set only for a code or link the person has just asked for to get in or to prove who they are (a sign-in email, the
   * code to delete an account): it goes even to an address under a Mail Block, so nobody is locked out silently. */
  evenIfBlocked?: true };

/** Who really stands behind a message that goes to someone outside the Workspace, for its footer: the person, how to
 * reach them, and what they did ("invited you to", "shared a dashboard with you from"). */
export type SentBy = { name: string; email?: string | null; did: string };

/** The line that says so, in Ziffr's own words (also added to the plain text): the Workspace's brand never replaces it. */
export const sentByLine = (by: SentBy, workspace: string) => `Sent by Ziffr for ${mailName(by.name)}${by.email ? ` (${unlinked(headerSafe(by.email))})` : ""}, who ${by.did} ${mailName(workspace)}.`;

/** The HTML part, logo and sender name of an email in a Workspace's Theme (GLOSSARY: Theme), for the words in `text`. The
 * From name is always "<Workspace> via <Installation's sender name>", so the brand never passes for Ziffr itself. */
export async function brandedParts(workspaceId: string, content: Pick<EmailContent, "text" | "stop" | "action" | "preferences">, by?: SentBy): Promise<Pick<OutgoingMail, "html" | "logo" | "fromName">> {
  // A Theme that cannot be read never holds a message back: it goes out in Ziffr's own look.
  try {
    const look = await workspaceLook(workspaceId);
    const logo = emailLogo(look) ?? undefined;
    return { html: emailHtml(look, { ...content, ...(by ? { sentBy: sentByLine(by, look.name) } : {}) }, { logo: Boolean(logo) }), ...(logo ? { logo } : {}), fromName: mailName(look.name) };
  } catch {
    return { html: inZiffrsLook(content) };
  }
}

/** The HTML of an email that carries no Workspace's brand. */
const inZiffrsLook = (content: Pick<EmailContent, "text" | "stop" | "action" | "preferences">) => ziffrEmailHtml({ ...content, sentBy: "Sent by Ziffr." });

// The mail's own page when it is Ziffr's layout, else its words drawn in Ziffr's look: an HTML part a caller built
// some other way is never sent.
const inLayout = (mail: Pick<OutgoingMail, "text" | "html" | "action">): string =>
  mail.html?.includes(LAYOUT_MARK) ? mail.html : inZiffrsLook({ text: mail.text, action: mail.action });

/** An email as it leaves, whoever worded it: the plain text with each address Ziffr added (its action and its stop
 * link) on a line of its own in angle brackets, and always an HTML part beside it, in Ziffr's own look when the caller
 * brought none. Every send goes through this. */
export function composed(mail: OutgoingMail): OutgoingMail {
  const added = [mail.action?.url, mail.unsubscribe].filter((u): u is string => Boolean(u));
  return { ...mail, text: plainWords(mail.text, added), html: inLayout(mail) };
}

/** Sends one email and returns the provider's Message-ID; tests pass their own. */
export type MailTransport = (mail: OutgoingMail) => Promise<{ messageId: string; providerId?: string }>;

// An address as a person types it, with nothing that could start another header or name a second recipient.
const ADDRESS = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/;

/** Whether this is one plain email address, safe to put in a header. */
export const isAddress = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && ADDRESS.test(s) && !/\.\.|\.$|@\./.test(s);

/** A header value, or a name people chose put into a message, on one line: line breaks (Unicode ones too) and other
 * control characters become spaces, at most 200 characters. */
export const headerSafe = (s: string) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);

/** What a person who waits on a blocked address is told (GLOSSARY: Mail Block), only in the Workspace whose own mail
 * caused the block. It gives no reason. */
export const MAIL_NOT_ARRIVING = "Mail to this address does not arrive, so Ziffr does not send to it.";

/** Refused because of a Mail Block. */
export class MailBlocked extends Refused {
  readonly code = "EBLOCKED";
  constructor() {
    super(`${MAIL_NOT_ARRIVING} An Installation Admin can lift this.`);
  }
}

/** The mailbox an address reaches, for counting mail to one person: lower case, no "+tag", and for Gmail no dots
 * (Gmail ignores both), so the same inbox is not counted as many. */
export function mailboxKey(address: string): string {
  const [local, raw = ""] = String(address).toLowerCase().trim().split("@");
  // One spelling per domain: no trailing dot, international names in their ASCII (punycode) form.
  let domain = raw.replace(/\.+$/, "");
  try { domain = new URL(`http://${domain}`).hostname; } catch { /* kept as typed; isAddress refuses most such */ }
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  const base = local.split("+")[0];
  return `${gmail ? base.replace(/\./g, "") : base}@${gmail ? "gmail.com" : domain}`;
}

/** Whether these settings send email: the SMTP server, a sender that is one plain address, and ZIFFR_SITE_URL, since
 * an email whose links lead nowhere is worse than none. Pass the settings in effect (or use mailOn). */
export function mailEnabled(env: Settings): boolean {
  // A Showcase-only Installation has no mail transport: every Delivery stays in the Outbox (spec 0101 decision 30).
  if (showcaseOnly()) return false;
  return Boolean(env.ZIFFR_SMTP_URL) && isAddress(fromAddress(env)) && /^https?:\/\/[^\s/]+/.test(env.ZIFFR_SITE_URL ?? "");
}

// ZIFFR_MAIL_FROM may be "Ziffr <ziffr@example.com>" or just the address.
function fromAddress(env: Record<string, string | undefined>, raw = env.ZIFFR_MAIL_FROM ?? ""): string {
  return raw.match(/<([^>]+)>\s*$/)?.[1] ?? raw.trim();
}

/** Whether this Ziffr sends email now, by the settings in effect. */
export const mailOn = async (): Promise<boolean> => mailEnabled(await settingsInEffect());

/** The SMTP connection a mail server address names, built field by field: host, port, TLS from `smtps:`, and the
 * user and password decoded. Nothing else in the address becomes an option, so a query such as `?logger=true` or
 * `?tls.rejectUnauthorized=false` does nothing, wherever the address comes from. Null for anything that is not an
 * smtp: or smtps: address with a host. */
export function smtpOptions(address: string): { host: string; port: number; secure: boolean; auth?: { user: string; pass: string } } | null {
  let url: URL;
  try { url = new URL(address); } catch { return null; }
  if ((url.protocol !== "smtp:" && url.protocol !== "smtps:") || !url.hostname) return null;
  const secure = url.protocol === "smtps:";
  const port = url.port ? Number(url.port) : secure ? 465 : 587;
  let user = "";
  let pass = "";
  try { user = decodeURIComponent(url.username); pass = decodeURIComponent(url.password); } catch { return null; }
  // A literal IPv6 host keeps its brackets in URL.hostname; the socket wants it without.
  const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
  return { host, port, secure, ...(user ? { auth: { user, pass } } : {}) };
}

let transporter: { key: string; t: Transporter } | null = null;

/** Sends through the SMTP server of these settings; the transport is made again only when the server changes. A
 * server that is not the environment's own (`ZIFFR_SMTP_URL` or its default) is resolved and checked at every send,
 * and the connection goes to the address that was checked, with TLS checking the name. */
export function smtpTransportWith(settings: Settings): MailTransport {
  return async (mail) => {
    refuseWayOutInShowcaseOnly();
    // A made-up person's address (spec 0063) is never handed to a mail server, whoever asks.
    if (neverRouted(mail.to)) throw Object.assign(new Error("That address cannot be mailed."), { code: "ENOROUTE" });
    const url = settings.ZIFFR_SMTP_URL!;
    const options = smtpOptions(url);
    if (!options) throw Object.assign(new Error("The mail server address is not an smtp: or smtps: address."), { code: "EBADADDRESS" });
    let connect: Parameters<typeof nodemailer.createTransport>[0] = options;
    // Decided by where the address came from, never by a second lookup that could fail open: only the one the
    // environment sets (or its default, Docker's Mailpit) is used as it is; every other one is checked.
    const fromEnvironment = [process.env.ZIFFR_SMTP_URL, process.env.ZIFFR_SMTP_URL_DEFAULT].some((v) => typeof v === "string" && v.trim() !== "" && v === url);
    if (!fromEnvironment) {
      const pinned = await checkedMailHost(options.host);
      connect = { ...options, host: pinned.address, ...(pinned.servername ? { tls: { servername: pinned.servername } } : {}) };
    }
    const key = `${url}\n${(connect as { host: string }).host}`;
    if (transporter?.key !== key) {
      transporter?.t.close();
      transporter = { key, t: nodemailer.createTransport(connect) };
    }
    // Every email Ziffr hands to a mail server passes here, so a Mail Block holds for all of them. Asked after the
    // host check, so a refused server is refused as such even when the list of blocks cannot be read.
    if (!mail.evenIfBlocked && (await mailBlocked(mail.to))) throw new MailBlocked();
    const info = await transporter.t.sendMail(smtpMessage(mail, settings));
    // Amazon SES answers "250 Ok <its id>", the id its later report of a bounce names.
    const providerId = String(info.response ?? "").match(/^250 Ok ([0-9A-Za-z-]{20,100})\s*$/i)?.[1];
    return { messageId: String(info.messageId ?? ""), ...(providerId ? { providerId } : {}) };
  };
}

/** The message handed to the SMTP library: sender, parts and headers. */
export function smtpMessage(mail: OutgoingMail, settings: Settings): SendMailOptions {
  const sender = mail.from ?? String(settings.ZIFFR_MAIL_FROM);
  const name = sender.match(/^\s*([^<]+?)\s*</)?.[1];
  const address = fromAddress(settings, sender);
  // The last step before the wire: whatever built this message, it leaves in Ziffr's layout.
  const html = inLayout(mail);
  const attachments = [...pictures({ ...mail, html }), ...(mail.files ?? []).map((f) => ({ ...f, contentDisposition: "attachment" as const }))];
  return {
    // "<Workspace> via Ziffr": the Workspace's name is a label, Ziffr's own sender name stays in it.
    from: mail.fromName ? { name: headerSafe(`${mail.fromName.replace(/["<>@]/g, "")} via ${name ?? "Ziffr"}`), address } : name ? { name: headerSafe(name), address } : address,
    to: mail.to, subject: mail.subject, text: mail.text, ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
    html,
    ...(attachments.length ? { attachments } : {}),
    // Automated mail: no out-of-office replies to it (RFC 3834). One-click unsubscribe where it applies (RFC 8058).
    headers: {
      "Auto-Submitted": "auto-generated",
      ...(mail.sesConfigurationSet ? { "X-SES-CONFIGURATION-SET": mail.sesConfigurationSet } : {}),
      ...(mail.unsubscribe ? { "List-Unsubscribe": `<${mail.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {}),
    },
  };
}

// The pictures the HTML shows, attached inline: the Workspace's logo, and Ziffr's wordmark where the layout names it.
// Words people wrote cannot name one: their quotes are escaped in the HTML.
function pictures(mail: OutgoingMail) {
  const { html, logo } = mail;
  if (!html) return [];
  const inline = (filename: string, cid: string, content: Buffer, contentType: string) => ({ filename, cid, content, contentType, contentDisposition: "inline" as const });
  return [
    ...(logo ? [inline(logo.contentType === "image/png" ? "logo.png" : "logo.jpg", LOGO_CID, logo.content, logo.contentType)] : []),
    ...(["light", "dark"] as const).filter((ground) => html.includes(`src="cid:${WORDMARK_CID[ground]}"`))
      .map((ground) => inline(`${WORDMARK_CID[ground]}.png`, WORDMARK_CID[ground], Buffer.from(EMAIL_WORDMARK_PNG[ground], "base64"), "image/png")),
  ];
}

/** The SMTP transport of the settings in effect when it sends. */
export const smtpTransport: MailTransport = async (mail) => smtpTransportWith(await settingsInEffectFresh())(mail);

/** Sends one email that is not a Delivery (an invitation, whose invitee is nobody's member yet). Every caller says
 * which Workspace it is sent for, null only for a sign-in email, which is nobody's: a Practice Workspace sends none. The
 * address must be one plain address and the subject is put on one line; returns the provider's Message-ID. */
export async function sendMail(mail: OutgoingMail, workspaceId: string | null, transport: MailTransport = smtpTransport): Promise<string> {
  // A Practice Workspace sends none of these, whatever the address: only its Deliveries to its own person may go.
  if (workspaceId !== null) await assertMayLeave(workspaceId, "email", { destination: mail.to });
  if (neverRouted(mail.to)) throw new Error("That address cannot be mailed.");
  const settings = await settingsInEffectFresh();
  if (!mailEnabled(settings)) throw new Error("Email is not set up.");
  if (!isAddress(mail.to)) throw new Error("Not one plain email address.");
  const blocked = !mail.evenIfBlocked && (await mailBlocked(mail.to));
  // Mail of no Workspace is always refused: it tells nothing about another Workspace, and a send that looked done would lose it.
  if (blocked && (workspaceId === null || (await blockedByOwnMail(workspaceId, mail.to)))) throw new MailBlocked();
  const message = composed({ to: mail.to, subject: headerSafe(mail.subject), text: String(mail.text), ...(mail.html ? { html: mail.html } : {}), ...(mail.logo ? { logo: mail.logo } : {}), ...(mail.fromName ? { fromName: mail.fromName } : {}), ...(mail.from ? { from: mail.from } : {}), ...(mail.sesConfigurationSet ? { sesConfigurationSet: mail.sesConfigurationSet } : {}), ...(mail.replyTo ? { replyTo: mail.replyTo } : {}), ...(mail.unsubscribe ? { unsubscribe: mail.unsubscribe } : {}), ...(mail.action ? { action: mail.action } : {}), ...(mail.files ? { files: mail.files } : {}), ...(mail.evenIfBlocked ? { evenIfBlocked: true } : {}) });
  const sent = blocked ? droppedMail() : await transport(message);
  if (workspaceId !== null) await noteSent(workspaceId, sent.providerId, settings);
  return sent.messageId;
}

/** What a send to a blocked address gives where the sender must not be told (GLOSSARY: Mail Block): what an ordinary
 * send gives, with nothing handed over, as Amazon's own suppression list does. Any difference would say something about
 * another Workspace's mail. The log names no address. */
function droppedMail(): { messageId: string; providerId?: string } {
  console.warn("A mail was not handed over: its address is under a Mail Block.");
  return { messageId: `<${randomUUID()}@ziffr>` };
}

/** Remembers which Workspace one mail was sent for, by the provider's id alone, so that a later report of a bounce can
 * say whose mail caused the block. Kept only where those reports are received; a failure never undoes the send. */
async function noteSent(workspaceId: string, providerId: string | undefined, settings: Settings): Promise<void> {
  if (!providerId || !settings.ZIFFR_SES_SNS_TOPIC_ARN) return;
  const { error } = await db().from("mail_sent_marks").upsert({ provider_id: providerId, workspace_id: workspaceId }, { onConflict: "provider_id", ignoreDuplicates: true });
  if (error) console.warn("A sent mail could not be noted for the provider's reports.");
}

/** Whether the signed forward is set up with these settings (spec 0004, ticket #73): sending works,
 * ZIFFR_INBOUND_DOMAIN names the domain replies go to, and ZIFFR_INBOUND_SECRET (32 characters or more) signs what
 * the provider forwards. What only the forward can do asks this: its endpoint, its test and Quick add addresses. */
export function forwardEnabled(env: Settings): boolean {
  return mailEnabled(env) && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(env.ZIFFR_INBOUND_DOMAIN ?? "") && (env.ZIFFR_INBOUND_SECRET ?? "").length >= 32;
}

/** Whether replies by email come back into Ziffr with these settings, by either way: sending works, and a Mailbox is
 * set up and read (spec 0083) or the signed forward is. Pass the settings in effect (or use inboundOn). */
export function inboundEnabled(env: Settings): boolean {
  return mailEnabled(env) && ((MAILBOX_IS_READ && mailboxConfigured(env)) || forwardEnabled(env));
}

/** Whether replies by email come back now, by the settings in effect. */
export const inboundOn = async (): Promise<boolean> => inboundEnabled(await settingsInEffect());

/** Whether the signed forward is set up now, by the settings in effect. */
export const forwardOn = async (): Promise<boolean> => forwardEnabled(await settingsInEffect());

/** The reply address of a Delivery's token: at the Mailbox where one is set and read (spec 0083), else at the replies domain of
 * these settings. Throws where there is neither, so no address is ever made at an empty domain. */
export function replyAddress(token: string, settings: Settings): string {
  const atMailbox = mailboxReplyAddressIf(MAILBOX_IS_READ, token, settings);
  if (atMailbox) return atMailbox;
  if (!settings.ZIFFR_INBOUND_DOMAIN) throw new Error("No address for replies is set up.");
  return `reply+${token}@${settings.ZIFFR_INBOUND_DOMAIN.toLowerCase()}`;
}

/** The state a new Delivery starts in with these settings: queued when it will really be emailed, else it stays in
 * the Outbox. */
export function initialMailState(connector: string, workspaceId: string, settings: Settings): "queued" | "outbox" {
  return connector === "email" && workspaceId !== DEMO_WORKSPACE_ID && mailEnabled(settings) ? "queued" : "outbox";
}

/** The mailbox an address reaches, as it is kept with a stop: its hash, never the address. */
export const mailboxMark = (address: string) => hashed(mailboxKey(address));

/** The two hashes a Mail Block can be kept under: a bounce is of the address exactly (another "+tag" may well arrive),
 * a report is by whoever reads the mailbox, so it holds for every spelling of it. The kind is part of what is hashed, so
 * the one can never be taken for the other. */
export const mailBlockMarks = (address: string) => ({ bounce: hashed(`bounce:${String(address).trim().toLowerCase()}`), complaint: hashed(`complaint:${mailboxKey(address)}`) });

/** Whether this address is under a Mail Block. A list that cannot be read throws: nothing is sent then. */
export async function mailBlocked(address: string): Promise<boolean> {
  const marks = mailBlockMarks(address);
  const { data, error } = await db().from("mail_blocks").select("address_hash").in("address_hash", [marks.bounce, marks.complaint]).limit(1);
  if (error) throw new Error("The list of addresses mail does not arrive at could not be read. Try again in a moment.");
  return (data ?? []).length > 0;
}

/** Whether this Workspace's own mail caused a block of this address. Only then may its people be told of it: anything
 * else would say something about another Workspace's mail. */
export async function blockedByOwnMail(workspaceId: string, address: string): Promise<boolean> {
  const marks = mailBlockMarks(address);
  const { data } = await db().from("mail_block_sources").select("address_hash").eq("workspace_id", workspaceId).in("address_hash", [marks.bounce, marks.complaint]).limit(1);
  return (data ?? []).length > 0;
}

/** The address a workspace keeps for a person: a Contact's stored one, or a member's own (proven at sign-in). Null
 * for anyone who is neither in that workspace, or has no usable address. */
export async function addressIn(workspaceId: string, personId: string): Promise<string | null> {
  const [{ data: contact }, { data: member }] = await Promise.all([
    db().from("contacts").select("person_id, email").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle().then(async (r) => ({ data: r.data ? (await openRows("contacts", workspaceId, [r.data]))[0] : null })),
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
  ]);
  let address: string | null = null;
  if (contact) address = contact.email ?? null;
  else if (member) address = ((await db().from("profiles").select("email").eq("id", personId).maybeSingle()).data?.email as string | null) ?? null;
  return isAddress(address) ? address : null;
}

/** Whether this person has the Emails page to go to from a message of this Workspace: a member of it who signs in,
 * never a Contact. */
async function signsIn(workspaceId: string, personId: string): Promise<boolean> {
  const [{ data: contact }, { data: member }] = await Promise.all([
    db().from("contacts").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle(),
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
  ]);
  return Boolean(member) && !contact;
}

/** Sends one queued Delivery. It is claimed first, so the immediate send and the retry job never both send it. */
export async function sendDelivery(id: number, transport: MailTransport = smtpTransport): Promise<SendResult> {
  const maxAttempts = await sendingLimit("sendAttempts");
  const { data: found } = await db().from("deliveries").select("id, workspace_id, recipient_id, kind, subject, body, attempts, reply_token, unsubscribe_token, form_token_id, prompt_id, action_id, alert_metric_id, alert_id, heads_up_metric_a, heads_up_metric_b, heads_up_key, heads_up_told_id, tell_workflow_id, snapshot_dashboard_id, sender_id, filled_in_observation_id, total_rests, combined, tell_arrivals, figures_metrics, external_ref")
    // Email only: a queued Slack Delivery is sent by slack-send.ts, never as an email.
    .eq("id", id).eq("connector", "email").eq("mail_state", "queued").lt("attempts", maxAttempts).maybeSingle();
  if (!found) return "skipped";
  const [claimed] = await openRows("deliveries", found.workspace_id, [found]);
  // What never goes out, whatever the limits: it is marked failed for good, if it is still queued.
  const never = (why: string) => failForGood(id, why);
  // Words that do not open (changed in the database, or under a destroyed key) never go out, not even as "null".
  if (claimed.body === null || (found.subject !== null && claimed.subject === null)) return never("Its text cannot be read any more.");
  // Nothing goes out for an Archived Metric, also when it was archived after this was queued.
  const archived = await archivedMetricHolds(claimed);
  if (archived) return never(archived);
  // Settings may have gone, or the Delivery may be the demo's: nothing leaves then, and it does not try again.
  // A trial reaches only people who accepted, never a Contact, whatever is set up (ADR 0015); nothing reaches a Blocked User.
  const held = await sendingHeldBack(claimed.workspace_id, claimed.recipient_id, { asking: Boolean(found.prompt_id || found.combined) });
  if (held) return keepInOutbox(id, held);
  // A Practice Workspace sends nothing, whether email is set up or not: its message is shown in the Inbox (spec 0129).
  if (await isPracticeWorkspace(claimed.workspace_id)) return keepInOutbox(id, PRACTICE_HELD);
  // One reading of the settings for the whole send, so it cannot change half way.
  const settings = await settingsInEffect();
  if (claimed.workspace_id === DEMO_WORKSPACE_ID || !mailEnabled(settings)) return never("Email is not set up.");
  const to = await addressIn(claimed.workspace_id, claimed.recipient_id);
  if (!to || neverRouted(to)) return never("No usable email address for this person here.");
  // Only the Workspace whose mail caused a block is told. Any other goes through every step as usual, down to
  // "sent", and only the hand-over is left out.
  const blocked = await mailBlocked(to);
  if (blocked && (await blockedByOwnMail(claimed.workspace_id, to))) return never(MAIL_NOT_ARRIVING);
  // From a Practice Workspace (spec 0063) only to its own person, at the very address switched on: `to` is where this
  // message goes, and nothing below changes it.
  if (await heldBack(claimed.workspace_id, "email", { recipientId: claimed.recipient_id, destination: to })) return keepInOutbox(id, PRACTICE_HELD);
  // Someone who stopped Prompts and reminders by email gets none, also ones queued before they stopped.
  const stoppable = OPT_OUT_KINDS.includes(claimed.kind);
  if (stoppable) {
    const { data: out } = await db().from("email_opt_outs").select("person_id").eq("workspace_id", claimed.workspace_id).eq("person_id", claimed.recipient_id).maybeSingle();
    if (out) return never(STOPPED_REASON.email);
  }
  // The question whether someone wants them again goes only while they are stopped, to the mailbox they stopped from.
  const resume = claimed.kind === "notice" && claimed.external_ref === RESUME_REF;
  if (resume && !(await mayAskToResume(claimed.workspace_id, claimed.recipient_id, mailboxMark(to)))) return never(RESUME_NOT_SENT);
  // Claimed in the database within the limits, counted by inbox and by sender across all workspaces, so neither
  // parallel sends nor many Contacts or workspaces for one inbox pass them; over a limit it waits.
  // The usage digest (spec 0031): one switch per person for every Workspace, also for one queued before they used it.
  const digest = claimed.kind === "digest";
  if (digest) {
    const { data: out } = await db().from("usage_digest_opt_outs").select("person_id").eq("person_id", claimed.recipient_id).maybeSingle();
    if (out) return never("They stopped the usage digest.");
    // Owners only, also when they were demoted while it waited: it names what an Owner sees.
    const { data: role } = await db().from("memberships").select("role").eq("workspace_id", claimed.workspace_id).eq("user_id", claimed.recipient_id).maybeSingle();
    if (role?.role !== "owner") return never("They are not an Owner of this workspace.");
  }
  const trial = await claimTrialSend(id);
  if (trial === "wait") return "waiting";
  if (trial === "gone") return "skipped";
  const perWorkspace = await sendingLimit("mailPerWorkspace");
  // The share of the Workspace's daily emails that Alert messages may use (spec 0032, ticket #518); the rest is kept for Prompts, tasks and the like.
  const alertShare = await effectiveLimit("alertMailShare", claimed.workspace_id as string);
  const { data: claim, error } = await db().rpc("claim_delivery_send", {
    p_id: id, p_address_key: mailboxKey(to), p_per_workspace: perWorkspace, p_per_address: MAIL_PER_RECIPIENT_PER_HOUR, p_per_sender: await sendingLimit("mailPerPerson"), p_max_attempts: maxAttempts, p_alerts_per_workspace: Math.floor(perWorkspace * alertShare / 100),
  });
  if (error) throw new Error("The email could not be claimed for sending.");
  if (claim === "wait") return "waiting";
  if (claim !== "ok") return "skipped";
  const attempts = Number(claimed.attempts) + 1;
  const fail = async (why: string) => {
    await db().from("deliveries").update({ mail_state: attempts >= maxAttempts ? "failed" : "queued", attempts, last_error: why.slice(0, 200) }).eq("id", id);
    return "failed" as const;
  };
  let unsubscribe: string | undefined;
  let text = await withFormLink(String(claimed.body), claimed, String(settings.ZIFFR_SITE_URL));
  if (resume) {
    const linked = await withResumeLink(text, claimed, mailboxMark(to), String(settings.ZIFFR_SITE_URL));
    if (linked === null) return fail(RESUME_NOT_SENT);
    text = linked;
  }
  // An Approval's task quotes the note its value has now (spec 0064), in both parts of the email.
  text = await withApprovalNote(text, claimed, "email", String(settings.ZIFFR_SITE_URL));
  // A Question or Approval for this person may carry a link that answers it without signing in: made now, never stored.
  text = await withActionLink(text, claimed, String(settings.ZIFFR_SITE_URL));
  // The same words again as HTML in the Workspace's Theme; the plain text below is sent with it, always.
  const words = text;
  // The button is the link Ziffr put there: the Usage page for the digest, else the one appended to the words.
  const site = String(settings.ZIFFR_SITE_URL).replace(/\/+$/, "");
  const target = claimed.kind === "digest" ? `${site}/settings/usage` : appendedLink(words, [site]);
  const action = target ? buttonTo(target, [site]) : undefined;
  let stop: EmailContent["stop"];
  // An Alert email has a one-click link of its own that pauses that Alert only (email-opt-out.ts).
  // (the daily limit note names no Alert and has no link: deliveryFor would refuse it)
  if (stoppable || claimed.kind === "heads_up" || ((claimed.kind === "alert" || claimed.kind === "checklist") && (claimed.alert_id || claimed.tell_workflow_id))) {
    const token = claimed.unsubscribe_token ?? randomBytes(24).toString("base64url");
    if (!claimed.unsubscribe_token) await db().from("deliveries").update({ unsubscribe_token: token }).eq("id", id);
    unsubscribe = `${site}/api/unsubscribe/${token}`;
    const [label, link] = claimed.tell_workflow_id ? ["To stop being told by this Workflow", "Stop being told by this Workflow"]
      : claimed.kind === "heads_up" ? ["To get no more Heads-ups by message", "Stop Heads-ups by message"]
      : claimed.kind === "alert" ? ["To pause this Alert", "Pause this Alert"]
      : ["To get no more of these by email", "Unsubscribe from these emails"];
    stop = { label, link, url: unsubscribe };
    text += `\n\n--\n${stop.label}: ${unsubscribe}`;
  }
  if (digest) {
    // A signed link that stops it with no sign-in (usage-digest-token.ts); an Installation with no key to sign it
    // sends none rather than one that cannot be stopped.
    const token = signDigestToken(claimed.recipient_id);
    if (!token) return fail("No key to sign the unsubscribe link.");
    unsubscribe = `${site}/api/unsubscribe/digest/${token}`;
    stop = { label: "To get no more of these emails", link: "Unsubscribe from this digest", url: unsubscribe };
    text += `\n\n--\n${stop.label}: ${unsubscribe}`;
  }
  const preferences = (await signsIn(claimed.workspace_id, claimed.recipient_id)) ? `${site}/settings/emails` : undefined;
  if (preferences) text += `${stop ? "\n" : "\n\n--\n"}Email preferences:\n<${preferences}>`;
  // Its own reply address, made the first time it is sent while replies come back (24 random bytes, unguessable).
  let replyTo: string | undefined;
  // An Alert, a Checklist Item or the message about a Filled-in Value cannot be answered (GLOSSARY: Alert, Checklist Item, Filled-in Value): its email has no reply address of its own.
  // None from a Practice Workspace either: its email carries no address but the one it goes to and Ziffr's sender.
  // A Test Message has none, except the Channel Test that asks for a reply (spec 0129).
  // Nor the question whether they want requests again: only its link answers it. Nor an Upload Reminder: a file is
  // uploaded in Ziffr.
  if (!digest && !resume && !(claimed.kind === "reminder" && !claimed.action_id && !claimed.prompt_id) && inboundEnabled(settings) && !(await isPracticeWorkspace(claimed.workspace_id)) && claimed.kind !== "alert" && claimed.kind !== "heads_up" && claimed.kind !== "checklist" && claimed.kind !== "filled_in" && (claimed.kind !== "test" || (await channelTestWaits(claimed.workspace_id, claimed.recipient_id)))) {
    const token = claimed.reply_token ?? randomBytes(24).toString("base64url");
    if (!claimed.reply_token) await db().from("deliveries").update({ reply_token: token }).eq("id", id);
    replyTo = replyAddress(token, settings);
  }
  try {
    const parts = await brandedParts(claimed.workspace_id, { text: words, stop, action, preferences });
    const message = composed({ to, subject: headerSafe(claimed.subject), text, ...parts, replyTo, unsubscribe, action });
    const { messageId, providerId } = blocked ? droppedMail() : await (transport === smtpTransport ? smtpTransportWith(settings) : transport)(message);
    await db().from("deliveries").update({ mail_state: "sent", attempts, sent_at: new Date().toISOString(), provider_id: messageId.slice(0, 300) || null, last_error: null }).eq("id", id);
    await noteSent(claimed.workspace_id, providerId, settings);
    return "sent";
  } catch (e) {
    // The server's own words may hold addresses or settings: only its kind of failure is kept.
    // Workspace members read this on the Connections page: the Installation's own checks of its mail host are none of
    // their business, so those codes become a plain "error".
    const code = (e as { code?: string }).code;
    return fail(`The mail server refused it (${code && !["EPRIVATEHOST", "EDNS", "EBADADDRESS"].includes(code) ? code : "error"}).`);
  }
}

/** Marks queued Deliveries of a Connector that already used as many tries as the limit now allows as failed, so a lowered
 * ZIFFR_LIMIT_SEND_ATTEMPTS never leaves a message queued forever: the Outbox shows it. */
export async function giveUpAfter(maxAttempts: number, connector: "email" | "telegram" | "slack" | "teams" | "whatsapp"): Promise<void> {
  await db().from("deliveries").update({ mail_state: "failed", last_error: `Gave up after ${maxAttempts} tries.` }).eq("connector", connector).eq("mail_state", "queued").gte("attempts", maxAttempts);
}

/** Sends what is waiting: queued Deliveries whose wait after the last attempt is over (1, 2, 4, 8 minutes), and ones
 * left "sending" for over ten minutes by a stopped server. At most `limit` per run. */
export async function sendWaiting(limit = 50, transport: MailTransport = smtpTransport): Promise<{ sent: number; failed: number }> {
  const tenMinutesAgo = new Date(Date.now() - 600_000).toISOString();
  await db().from("deliveries").update({ mail_state: "queued" }).eq("mail_state", "sending").lt("last_attempt_at", tenMinutesAgo);
  // Chosen in the database: ones waiting out a limit (not_before) or a failed attempt's wait are left out before the
  // run's limit, so however many must wait, they hold up nobody else's.
  const maxAttempts = await sendingLimit("sendAttempts");
  await giveUpAfter(maxAttempts, "email");
  const { data: ids, error } = await db().rpc("due_deliveries", { p_limit: limit, p_max_attempts: maxAttempts });
  if (error) throw new Error("The waiting emails could not be read.");
  const due = ((ids ?? []) as (number | { due_deliveries: number })[]).map((r) => ({ id: typeof r === "number" ? r : r.due_deliveries }));
  let sent = 0;
  let failed = 0;
  for (const d of due) {
    const r = await sendDelivery(d.id, transport);
    if (r === "sent") sent++;
    else if (r === "failed") failed++;
  }
  return { sent, failed };
}

/** Sends a new Delivery at once if it is queued; a failure waits for the retry job and never fails the caller. */
export async function sendNow(id: number | null | undefined, state: string) {
  if (!id || state !== "queued") return;
  try {
    await sendDelivery(id);
  } catch {
    // The Delivery stays queued; sendWaiting tries again.
  }
}
