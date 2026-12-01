// Reading an email sent to an address of one's own (spec 0077, part 2; GLOSSARY: Quick add, Quick add address): what of
// a parsed message the capture operation may be given, and every reason to give it nothing. Pure: no database, no
// settings, so each rule is tested on messages alone. Who may send is decided in mail-capture.ts.
// Security: every header and every word here is written by whoever sends. The secret of the address is compared by its
// hash only, never logged, and cut out of the words before they go anywhere.
import { createHash } from "node:crypto";
import { isGreeting, isSignature, newText, stripHtml } from "./reply-cleaning";

/** What stands before the secret in a Quick add address, as "reply+" stands before a reply's token. */
const PREFIX = "add+";
/** The secret: 32 characters of lower-case base32 (160 bits), so that a mail program that changes case changes nothing. */
const ADDRESSED = /^add\+([a-z2-7]{32})@([^@\s]+)$/;
/** How old a message may be when it arrives: a value without a period counts for the day Ziffr takes it. */
export const CAPTURE_MAIL_HOURS = 24;
/** How far ahead a sender's clock may be. */
const AHEAD_HOURS = 1;

/** A Quick add address: the secret at the replies domain. */
export const captureEmailAddress = (secret: string, domain: string) => `${PREFIX}${secret}@${domain.toLowerCase()}`;
/** The hash under which an address's secret is kept: the secret itself is stored nowhere. */
export const captureSecretHash = (secret: string) => createHash("sha256").update(`ziffr-capture-address:${secret}`).digest("hex");

/** How a message is parsed for this: an attached message stays an attachment, so its words are never read as the
 * sender's and its presence shows that something was forwarded. */
export const CAPTURE_PARSE = { maxNestingDepth: 20, forceRfc822Attachments: true } as const;

/** The parts of a parsed message this reads (what postal-mime gives). */
export type ParsedMail = {
  headers: { key: string; value: string }[];
  to?: { address?: string; group?: { address?: string }[] }[];
  cc?: { address?: string; group?: { address?: string }[] }[];
  deliveredTo?: string;
  subject?: string;
  date?: string;
  messageId?: string;
  text?: string;
  html?: string;
  attachments?: { mimeType?: string }[];
};

/** What a message to a Quick add address holds. */
export type UnaskedMail = {
  /** The secret in the address it was sent to. In memory only. */
  secret: string;
  /** What the sender wrote: no quoted history, no address; greetings and signature go later (wordsOf). */
  text: string;
  /** Sent to this address and to nobody else, as its one To header says, with one From address. */
  addressed: boolean;
  /** Written by a machine: an auto-reply, a bounce, a mailing list, a calendar notice. Never answered. */
  automatic: boolean;
  forwarded: boolean;
  /** Whether it says it was written within the last CAPTURE_MAIL_HOURS. */
  fresh: boolean;
  /** What identifies this message, so that it is taken once: of its Message-ID, and of its date and words. Null
   * without a Message-ID or a date, and then it is not taken. Neither says yet whether the sender was vouched for. */
  marks: string[] | null;
};

const FORWARD_SUBJECT = /^\s*(?:\[[^\]]{0,30}\]\s*)?(?:fwd?|fw|wg|tr|rv|enc|vb|vs|doorst)\s*:/i;
const FORWARD_LINE = /^\s*(?:-{2,}\s*(?:Forwarded message|Weitergeleitete Nachricht|Message transf[eé]r[eé]|Mensaje reenviado)|Begin forwarded message\s*:|Anfang der weitergeleiteten (?:Nachricht|E-?Mail))/im;
const FORWARD_HEADERS = new Set(["resent-from", "resent-to", "x-forwarded-to", "x-forwarded-for", "x-forwarded-from"]);

/** Where quoted history starts in an HTML-only message: the markers go with the tags, so it is cut before that. */
const HTML_QUOTE = /<blockquote|<[^<>]{0,200}(?:gmail_quote|moz-cite-prefix|yahoo_quoted|divRplyFwdMsg|appendonsend)/i;

/** The text above whatever is quoted, also behind what newText does not know: a "wrote:" line that wraps, an Outlook
 * rule, or a "From" line with an address in German, French, Spanish, Dutch, Swedish or Polish. */
function ownLines(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const end = lines.findIndex((line, i) =>
    /^_{10,}\s*$/.test(line) || /^(?:Von|De|Van|Da|Från|Fra|Od)\s*:[^\n]*@/i.test(line)
    || (/^(?:On|Am|Le|El|Op) /.test(line) && [1, 2].some((n) => /(?:wrote|schrieb|écrit|escribió|schreef)[^:]{0,80}:\s*$/i.test(lines[i + n] ?? ""))));
  return newText((end < 0 ? lines : lines.slice(0, end)).join("\n"));
}

/** What this reads of a message, or null when none of its recipients is a Quick add address of this domain. */
export function readUnaskedMail(email: ParsedMail, domain: string, now: Date = new Date()): UnaskedMail | null {
  if (!domain) return null;
  const flat = (list: ParsedMail["to"]) => (list ?? []).flatMap((a) => a.group ?? [a]).map((a) => (a.address ?? "").trim().toLowerCase());
  const to = flat(email.to);
  const secretIn = (address: string) => {
    const m = ADDRESSED.exec(address);
    return m && m[2] === domain.toLowerCase() ? m[1] : null;
  };
  const secret = [...to, ...flat(email.cc), (email.deliveredTo ?? "").trim().toLowerCase()].map(secretIn).find((s) => s !== null);
  if (!secret) return null;

  // The parser keeps the space of "From :" in the name, and a provider may read that as a From header: trimmed, so that
  // it counts as one here too.
  const headers = email.headers.map((h) => ({ key: h.key.trim(), value: h.value }));
  const count = (key: string) => headers.filter((h) => h.key === key).length;
  const header = (key: string) => (headers.find((h) => h.key === key)?.value ?? "").trim().toLowerCase();
  // A quoted name or a comment may hold an "@" of its own; without them, one address has one.
  const fromAts = header("from").replace(/"(?:[^"\\]|\\[\s\S])*"/g, "").replace(/\([^()]*\)/g, "").split("@").length - 1;
  // The To header is what a signature of the sender's domain covers: an address that only the envelope names could be
  // put on any message the person ever signed.
  const addressed = count("to") === 1 && count("cc") === 0 && count("from") === 1 && fromAts === 1 && to.length === 1 && secretIn(to[0]!) === secret;

  const automatic = (header("auto-submitted") !== "" && header("auto-submitted") !== "no")
    || /^(?:auto_reply|bulk|junk|list)$/.test(header("precedence"))
    || ["x-autoreply", "x-autorespond", "list-id", "list-unsubscribe", "x-failed-recipients"].some((k) => count(k) > 0)
    || header("return-path") === "<>"
    || /^(?:multipart\/report|text\/calendar)/.test(header("content-type"))
    || /(?:^|<)(?:mailer-daemon|postmaster|no-?reply|donotreply)@/.test(header("from"));

  const html = email.html ?? "";
  const whole = email.text ?? stripHtml(html);
  const forwarded = FORWARD_SUBJECT.test(email.subject ?? "") || FORWARD_LINE.test(whole)
    || headers.some((h) => FORWARD_HEADERS.has(h.key)) || (email.attachments ?? []).some((a) => a.mimeType === "message/rfc822");
  const cut = html.search(HTML_QUOTE);
  const raw = email.text ?? stripHtml(cut < 0 ? html : html.slice(0, cut));
  const text = ownLines(raw).replace(new RegExp(`(?:add\\+)?${secret}(?:@[a-z0-9-]+(?:\\.[a-z0-9-]+)*)?`, "gi"), "").trim();

  const written = Date.parse(email.date ?? "");
  const age = now.getTime() - written;
  const fresh = Number.isFinite(written) && age <= CAPTURE_MAIL_HOURS * 3_600_000 && age >= -AHEAD_HOURS * 3_600_000;
  const messageId = (email.messageId ?? "").trim();
  const mark = (s: string) => createHash("sha256").update(s).digest("hex");
  const marks = messageId && Number.isFinite(written) ? [mark(`id:${messageId}`), mark(`body:${written}\n${whole}`)] : null;

  return { secret, text, addressed, automatic, forwarded, fresh, marks };
}

/** The words to capture: greeting lines left out, and everything from a signature on. */
export function wordsOf(text: string, languages: readonly string[], senderName?: string | null): string {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const said = line.trim();
    if (!said || isGreeting(said, languages)) continue;
    // A signature follows what was written: the first line is never taken for one.
    if (out.length && isSignature(said, languages, senderName)) break;
    out.push(said);
  }
  return out.join("\n");
}
