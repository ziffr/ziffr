// What a Release notice is and may say, and the notice budget (spec 0081, decisions 9, 12 and 15; GLOSSARY: Notice, Release,
// Recipient, Publisher Domain): pure rules, no database. A notice holds the Owner's verified domain, the list's name, the
// Release's period and time, and one link to /r. It holds no value, no sign-in link, no confirm link (a confirm is a button on
// /r) and nothing that tells who opens it. The list's name is the Owner's own text, so it is made plain here.
import { headerSafe } from "@ziffr/core/mail";
import { unlinked } from "@ziffr/core/mail-links";

/** Notices an Owner may always cause in 24 hours, however few Recipients they have. */
export const NOTICE_FLOOR = 50;
/** Added to the Owner's daily budget for each distinct address that is live on their lists (pending ones count, as for the cap). */
export const NOTICES_PER_RECIPIENT = 10;
/** Notices one mailbox may get in 24 hours, from every Owner. */
export const NOTICES_PER_ADDRESS_PER_DAY = 5;

/** The Owner's notices per 24 hours: the floor plus a share for each distinct live Recipient. One notice per Recipient per
 * Release is always inside it, for up to NOTICES_PER_RECIPIENT Releases a day. */
export const noticeBudget = (liveRecipients: number): number => NOTICE_FLOOR + NOTICES_PER_RECIPIENT * Math.max(0, Math.floor(liveRecipients));

/** Owner text made safe for a notice: no control characters or line breaks, no angle brackets (so no markup), no `://` (so no
 * link that looks like one), one line of at most `max` characters. */
export function plainNoticeText(s: unknown, max = 80): string {
  return unlinked(headerSafe(String(s ?? "")).replace(/[<>]/g, "")).slice(0, max).trim();
}

/** A domain in its plain ASCII form: an international name is shown as punycode, so a look-alike cannot pass for another. */
export function asciiDomain(domain: string): string {
  try { return new URL(`http://${domain}`).hostname; } catch { return plainNoticeText(domain, 253); }
}

/** The date of a period or a moment as `YYYY-MM-DD` (UTC); empty when it is not a date. */
const day = (s: string): string => (/^\d{4}-\d{2}-\d{2}/.test(String(s)) ? String(s).slice(0, 10) : "");

/** The one link a notice carries to the Recipient's page: the Installation's address and /r, nothing after it. */
export const noticeLink = (base: string): string => `${String(base).replace(/\/+$/, "")}/r`;

/** The subject of a notice. */
export const noticeSubject = (domain: string): string => `${asciiDomain(domain)} published a new number`;

/** The words of a notice. `stopUrl` is the one-click stop link of the address. */
export function noticeText(i: { domain: string; listName: string; periodStart: string; publishedAt: string; base: string; stopUrl: string }): string {
  const d = asciiDomain(i.domain);
  const period = day(i.periodStart);
  return [
    `From ${d}, verified.`,
    `${d} published a new number on the list "${plainNoticeText(i.listName)}"${period ? ` (period of ${period})` : ""}${day(i.publishedAt) ? `, on ${day(i.publishedAt)}` : ""}.`,
    `To see it and confirm that you have it, open ${noticeLink(i.base)} and ask for a sign-in link for this address. Open the link in the same browser you asked from. Nothing in this message signs you in or confirms anything.`,
    `If you did not expect this, ignore this message.`,
    `Do not mail me again (from any workspace on this Ziffr): ${i.stopUrl}`,
  ].join("\n\n");
}
