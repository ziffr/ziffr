// What Amazon SES says about mail that did not arrive (ticket #2945; GLOSSARY: Mail Block). SES publishes to an SNS
// topic, SNS posts to POST /api/email/ses-feedback, and a permanent bounce or a report of spam blocks the address for
// all mail of this Installation (mail.ts). Also the two things people do with a block: see whether their own waiting
// meets one, and lift one (an Installation Admin). Without ZIFFR_SES_SNS_TOPIC_ARN there is no such address at all.
import type { Actor } from "./actor";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { recordInstallationEvent, type InstallationActor, assertFreshInstallationAdmin } from "./installation-admins";
import { isAddress, mailBlockMarks } from "./mail";
import { settingsInEffect } from "./settings-in-effect";
import { refuseWayOutInShowcaseOnly, showcaseOnly } from "./showcase-switch";
import { certAddressAllowed, parseSnsMessage, sesTopic, snsSignatureHolds, type SesTopic, type SnsMessage } from "./sns-message";

/** The largest request taken: SNS carries at most 256 KB of message, which grows when written as JSON. */
export const SES_FEEDBACK_MAX_BYTES = 512 * 1024;
/** Calls taken in a minute from one network address, and from everywhere together. */
export const SES_CALLS_PER_MINUTE = { place: 300, all: 1200 };
/** How old a message may be (SNS tries again for up to an hour), and how far ahead of this clock. */
const MAX_AGE_MS = 3_600_000;
const MAX_AHEAD_MS = 300_000;
/** Certificates fetched in a minute: a caller chooses the file name, so fetching is limited apart from calls. */
const CERT_FETCHES_PER_MINUTE = 10;
const MAX_CERT_BYTES = 16 * 1024;
const MAX_RECIPIENTS = 50;
/** How long a sent mail's id is kept for a later report: reports of spam can come weeks later. */
const SENT_KEPT_MS = 30 * 86_400_000;

/** The configured topic, or null: then the address does not exist. */
export const sesFeedbackTopic = async (): Promise<SesTopic | null> => (showcaseOnly() ? null : sesTopic((await settingsInEffect()).ZIFFR_SES_SNS_TOPIC_ARN));

let minute = { from: 0, all: 0, certs: 0, places: new Map<string, number>() };
function thisMinute(now: number) {
  if (now - minute.from >= 60_000) minute = { from: now, all: 0, certs: 0, places: new Map() };
  return minute;
}

/** Counts a call against the limits (per process; the signature is what keeps the address safe). False past them. */
export function claimSesCall(place: string | null, now = Date.now()): boolean {
  const m = thisMinute(now);
  const mine = (m.places.get(place ?? "") ?? 0) + 1;
  if (mine > SES_CALLS_PER_MINUTE.place) return false;
  if (m.places.size < 10_000) m.places.set(place ?? "", mine);
  return ++m.all <= SES_CALLS_PER_MINUTE.all;
}

/** Gets one address of Amazon's SNS host; tests pass their own. Redirects are never followed. */
export type SnsFetch = (address: string) => Promise<string>;

const snsFetch: SnsFetch = async (address) => {
  refuseWayOutInShowcaseOnly();
  const res = await fetch(address, { redirect: "error", signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_CERT_BYTES) throw new Error("SNS did not answer.");
  const text = await res.text();
  if (text.length > MAX_CERT_BYTES) throw new Error("SNS answered too much.");
  return text;
};

const certificates = new Map<string, string>();

async function certificateAt(address: string, fetcher: SnsFetch, now: number): Promise<string | null> {
  const kept = certificates.get(address);
  if (kept) return kept;
  const m = thisMinute(now);
  if (m.certs >= CERT_FETCHES_PER_MINUTE) return null;
  m.certs++;
  return fetcher(address);
}

/** How a call was answered, as the route turns it into a status: taken (also one seen before), refused for good, or
 * to be sent again. */
export type SesCallResult = "ok" | "refused" | "again";

/** One call of SNS, from the body as it came. Nothing is done unless the message names the topic, is recent and is
 * signed by Amazon. A subscription is confirmed only for that topic. */
export async function handleSesCall(body: string, topic: SesTopic, opts: { fetcher?: SnsFetch; now?: number } = {}): Promise<SesCallResult> {
  const now = opts.now ?? Date.now();
  const fetcher = opts.fetcher ?? snsFetch;
  const message = parseSnsMessage(body);
  if (!message || message.TopicArn !== topic.arn) return "refused";
  const sent = Date.parse(message.Timestamp);
  if (!Number.isFinite(sent) || now - sent > MAX_AGE_MS || sent - now > MAX_AHEAD_MS) return "refused";
  if (!certAddressAllowed(message.SigningCertURL, topic)) return "refused";
  let certificate: string | null;
  try { certificate = await certificateAt(message.SigningCertURL, fetcher, now); } catch { return "again"; }
  if (certificate === null) return "again";
  if (!snsSignatureHolds(message, certificate)) return "refused";
  // Kept only once a signature held under it.
  if (certificates.size >= 10) certificates.clear();
  certificates.set(message.SigningCertURL, certificate);

  const seen = await db().from("mail_feedback_seen").select("message_id").eq("message_id", message.MessageId).maybeSingle();
  if (seen.error) return "again";
  if (seen.data) return "ok";
  if (message.Type === "SubscriptionConfirmation") {
    const token = message.Token ?? "";
    if (!/^[A-Za-z0-9]{1,600}$/.test(token)) return "refused";
    try { await fetcher(`https://${topic.host}/?Action=ConfirmSubscription&TopicArn=${encodeURIComponent(topic.arn)}&Token=${token}`); } catch { return "again"; }
    console.log("The SNS topic for mail feedback is now subscribed.");
  } else if (message.Type === "Notification") {
    if (!(await blockWhatItNames(message))) return "again";
  } else {
    console.warn("SNS says the subscription for mail feedback was ended.");
  }
  // Noted only after it was done, so a try that failed is taken again.
  await db().from("mail_feedback_seen").upsert({ message_id: message.MessageId }, { onConflict: "message_id", ignoreDuplicates: true });
  await db().from("mail_feedback_seen").delete().lt("seen_at", new Date(now - 2 * MAX_AGE_MS).toISOString());
  return "ok";
}

type Recipient = { emailAddress?: unknown };

/** The addresses a notification says to block, and why: permanent bounces and reports of spam; nothing temporary. */
export function blockedByNotification(text: string): { reason: "bounce" | "complaint"; addresses: string[]; sentId: string | null } | null {
  let n: { mail?: { messageId?: unknown }; notificationType?: unknown; eventType?: unknown; bounce?: { bounceType?: unknown; bouncedRecipients?: unknown }; complaint?: { complaintFeedbackType?: unknown; complainedRecipients?: unknown } };
  try { n = JSON.parse(text); } catch { return null; }
  if (!n || typeof n !== "object") return null;
  // SES says notificationType for an identity's notifications and eventType for a configuration set's events.
  const kind = n.notificationType ?? n.eventType;
  const bounce = kind === "Bounce" && n.bounce?.bounceType === "Permanent";
  // "not-spam" is a reader taking a report back.
  const complaint = kind === "Complaint" && n.complaint?.complaintFeedbackType !== "not-spam";
  if (!bounce && !complaint) return null;
  const list = bounce ? n.bounce?.bouncedRecipients : n.complaint?.complainedRecipients;
  if (!Array.isArray(list)) return null;
  const addresses = list.slice(0, MAX_RECIPIENTS).map((r: Recipient) => {
    const raw = typeof r?.emailAddress === "string" ? r.emailAddress.slice(0, 400) : "";
    return (raw.match(/<([^<>]+)>\s*$/)?.[1] ?? raw).trim();
  }).filter(isAddress);
  const sentId = typeof n.mail?.messageId === "string" && /^[0-9A-Za-z-]{20,100}$/.test(n.mail.messageId) ? n.mail.messageId : null;
  return { reason: bounce ? "bounce" : "complaint", addresses, sentId };
}

async function blockWhatItNames(message: SnsMessage): Promise<boolean> {
  const found = blockedByNotification(message.Message);
  if (!found?.addresses.length) return true;
  const rows = [...new Set(found.addresses.map((a) => mailBlockMarks(a)[found.reason]))].map((address_hash) => ({ address_hash, reason: found.reason }));
  const { error } = await db().from("mail_blocks").upsert(rows, { onConflict: "address_hash", ignoreDuplicates: true });
  if (error) return false;
  await db().from("mail_sent_marks").delete().lt("sent_at", new Date(Date.now() - SENT_KEPT_MS).toISOString());
  if (!found.sentId) return true;
  // Whose mail it was: only that Workspace is ever told of the block. A mail nobody noted (a sign-in email) tells nobody.
  const sent = await db().from("mail_sent_marks").select("workspace_id").eq("provider_id", found.sentId).maybeSingle();
  if (sent.error) return false;
  const source = sent.data?.workspace_id as string | undefined;
  if (!source) return true;
  const sources = rows.map((r) => ({ address_hash: r.address_hash, workspace_id: source }));
  return !(await db().from("mail_block_sources").upsert(sources, { onConflict: "address_hash,workspace_id", ignoreDuplicates: true })).error;
}

/** Lifts the Mail Block of one address. Installation Admins only; false when there was none. Where Amazon SES keeps a
 * suppression list of its own, the address has to leave that one too. */
export async function liftMailBlock(actor: InstallationActor, address: unknown): Promise<boolean> {
  await assertFreshInstallationAdmin(actor);
  const given = typeof address === "string" ? address.trim() : "";
  if (!isAddress(given)) throw new Error("Enter one email address.");
  const marks = mailBlockMarks(given);
  const { data, error } = await db().from("mail_blocks").delete().in("address_hash", [marks.bounce, marks.complaint]).select("address_hash");
  if (error) throw new Error("The block could not be lifted. Try again in a moment.");
  // Without the address: the Installation's audit cannot be corrected or erased.
  if (data.length) await recordInstallationEvent(actor.personId, "mail.block_lifted", null);
  return data.length > 0;
}

/** Which of these addresses are blocked; with a Workspace, only by a block its own mail caused. */
async function blockedAmong(addresses: { id: string; address: string }[], workspaceId?: string): Promise<string[]> {
  const marked = addresses.map((a) => ({ id: a.id, ...mailBlockMarks(a.address) }));
  const hashes = [...new Set(marked.flatMap((m) => [m.bounce, m.complaint]))];
  const blocked = new Set<string>();
  for (let i = 0; i < hashes.length; i += 200) {
    const some = hashes.slice(i, i + 200);
    const { data, error } = await (workspaceId
      ? db().from("mail_block_sources").select("address_hash").eq("workspace_id", workspaceId).in("address_hash", some)
      : db().from("mail_blocks").select("address_hash").in("address_hash", some));
    if (error) throw new Error("The list of addresses mail does not arrive at could not be read.");
    for (const row of data ?? []) blocked.add(row.address_hash as string);
  }
  return marked.filter((m) => blocked.has(m.bounce) || blocked.has(m.complaint)).map((m) => m.id);
}

/** The people of the actor's Workspace whose address Ziffr does not mail because of this Workspace's own mail, by id.
 * A block another Workspace's mail caused is left out: anyone can add any address as a Contact, so showing it would
 * tell them about that other mail. For Owners and Admins only; anyone else gets an empty list. No reason is said. */
export async function peopleMailDoesNotReach(actor: Actor): Promise<string[]> {
  if (actor.key || actor.viaKey || (actor.role !== "owner" && actor.role !== "admin")) return [];
  const ws = actor.workspaceId;
  const [contacts, members] = await Promise.all([
    db().from("contacts").select("person_id, email").eq("workspace_id", ws),
    db().from("memberships").select("user_id, profiles(email)").eq("workspace_id", ws),
  ]);
  const opened = (await openRows("contacts", ws, contacts.data ?? [])) as { person_id: string; email: string | null }[];
  const addresses = [
    ...opened.map((c) => ({ id: c.person_id, address: c.email ?? "" })),
    ...(members.data ?? []).map((m) => ({ id: m.user_id as string, address: ((m.profiles as unknown as { email: string | null } | null)?.email) ?? "" })),
  ].filter((a) => isAddress(a.address));
  return addresses.length ? blockedAmong(addresses, ws) : [];
}

/** Whether Ziffr does not mail the signed-in person's own address: said on their Emails page, since only a sign-in
 * email still reaches them. */
export async function myMailBlocked(personId: string): Promise<boolean> {
  const { data } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  const email = (data?.email as string | null) ?? "";
  return isAddress(email) ? (await blockedAmong([{ id: personId, address: email }])).length > 0 : false;
}
