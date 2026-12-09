// The daily lead summary for the owner (spec 0099): one plain-text mail about leads not yet reported, then those rows are marked.
// Visitor text (address, note, consent id) is untrusted: it only ever appears in the plain-text body, single-line and bounded,
// never in a header or the subject, and there is no HTML part. The service itself still sends nothing to visitors.
import type { DatabaseSync } from "node:sqlite";
import { MAX_NOTE_CHARS, validEmail } from "./leads.ts";

/** The most leads listed in one mail; the rest stay unreported for the next run. */
export const DIGEST_MAX_LEADS = 50;

/** Where the mail goes and how: read from the environment, never from the repository. */
export interface DigestConfig { smtpUrl: string; from: string; to: string }

/** Anything with nodemailer's `sendMail`, so tests can pass a stub or the JSON transport. */
export interface MailTransport { sendMail(mail: { from: string; to: string; subject: string; text: string }): Promise<unknown> }

/** A setting is missing or wrong; the message says which, without echoing any secret. */
export class DigestConfigError extends Error {}

/** Reads and checks ZIFFR_SMTP_URL (the app's own setting), AGENT_MAIL_FROM (an @ziffr.net address, default hello@ziffr.net) and AGENT_DIGEST_TO (one address). Throws DigestConfigError. */
export function loadDigestConfig(env: Record<string, string | undefined>): DigestConfig {
  const smtpUrl = env.ZIFFR_SMTP_URL?.trim(), from = (env.AGENT_MAIL_FROM?.trim() || "hello@ziffr.net").toLowerCase(), to = env.AGENT_DIGEST_TO?.trim();
  const missing = [["ZIFFR_SMTP_URL", smtpUrl], ["AGENT_DIGEST_TO", to]].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new DigestConfigError(`Missing setting(s): ${missing.join(", ")}.`);
  if (!/^smtps?:\/\//.test(smtpUrl!)) throw new DigestConfigError("ZIFFR_SMTP_URL must start with smtp:// or smtps://.");
  if (!validEmail(from!) || !from!.endsWith("@ziffr.net")) throw new DigestConfigError("AGENT_MAIL_FROM must be one @ziffr.net address.");
  if (!validEmail(to!)) throw new DigestConfigError("AGENT_DIGEST_TO must be one valid address.");
  return { smtpUrl: smtpUrl!, from: from!, to: to! };
}

interface Row { id: number; ts: number; purpose: string; email: string; email_kind: string | null; consent_id: string | null; note: string }

/** One line of plain text: control characters, line breaks and Unicode line separators become spaces, runs of space collapse, length is bounded. */
export function oneLine(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const stamp = (ms: number, tz: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

/** The subject and plain-text body for the listed leads; `total`, `business` and `free` count every unreported lead. */
export function renderDigest(rows: Row[], total: number, kinds: { business: number; free: number }): { subject: string; text: string } {
  const subject = `Ziffr chat: ${total} new ${total === 1 ? "lead" : "leads"}`;
  const out = [
    "Hello,", "",
    total === 1 ? "one person left their address in the Ziffr chat since the last summary." : `${total} people left their address in the Ziffr chat since the last summary.`,
    `Business addresses: ${kinds.business}. Free mail addresses: ${kinds.free}.`, "",
  ];
  rows.forEach((r, i) => {
    const kind = r.email_kind === "business" ? "business address" : r.email_kind === "free_mail" ? "free mail address" : "address type unknown";
    const why = r.purpose === "stay_in_touch" ? `agreed to stay in touch (consent sentence ${oneLine(r.consent_id, 60) || "unknown"})` : "asked for a follow-up";
    out.push(`${i + 1}. ${stamp(r.ts, "UTC")} UTC / ${stamp(r.ts, "Europe/Berlin")} Europe/Berlin`,
      `   Address: ${oneLine(r.email, 254)} (${kind})`, `   Why: ${why}`);
    const note = oneLine(r.note, MAX_NOTE_CHARS);
    if (note) out.push(`   Note: ${note}`);
    out.push("");
  });
  if (total > rows.length) out.push(`${total - rows.length} more new lead(s) are not listed here; they will come in the next summary.`, "");
  out.push("To see or download the leads: pnpm --filter @ziffr/agent leads:export [--all]",
    "To delete everything about one address: pnpm --filter @ziffr/agent leads:forget <email>", "",
    "This mail was sent by the Ziffr Sales Agent service. It never writes to visitors itself.");
  return { subject, text: out.join("\n") + "\n" };
}

/** Result of one run: how many leads were mailed and marked (0 when there was nothing new). */
export interface DigestResult { sent: number }

/**
 * Mails the unreported leads in one message and, only after the send succeeded, marks exactly the listed rows.
 * A failed send throws and marks nothing, so the next run retries; no new leads sends no mail. Run it from one scheduler only.
 */
export async function runDigest(db: DatabaseSync, transport: MailTransport, cfg: Pick<DigestConfig, "from" | "to">, nowMs: number): Promise<DigestResult> {
  const total = Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE notified_at IS NULL").get() as { n: number }).n);
  if (total === 0) return { sent: 0 };
  const rows = db.prepare("SELECT id, ts, purpose, email, email_kind, consent_id, note FROM leads WHERE notified_at IS NULL ORDER BY id LIMIT ?").all(DIGEST_MAX_LEADS) as unknown as Row[];
  const count = (kind: string): number => Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE notified_at IS NULL AND email_kind IS ?").get(kind) as { n: number }).n);
  const business = count("business"), free = count("free_mail");
  const { subject, text } = renderDigest(rows, total, { business, free });
  await transport.sendMail({ from: cfg.from, to: cfg.to, subject, text });
  const mark = db.prepare("UPDATE leads SET notified_at = ? WHERE id = ? AND notified_at IS NULL");
  db.exec("BEGIN");
  try { for (const r of rows) mark.run(nowMs, r.id); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
  return { sent: rows.length };
}
