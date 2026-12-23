// The daily lead summary for the owner (spec 0099): one mail (plain text plus HTML) about leads not yet reported, then those rows are marked.
// Visitor text (address, note, consent id) is untrusted: it only ever appears in the plain-text body, single-line and bounded,
// never in a header or the subject; the HTML part (owner-mail-html.ts) escapes them again. The service itself still sends nothing to visitors.
import type { DatabaseSync } from "node:sqlite";
import { MAX_NOTE_CHARS, validEmail } from "./leads.ts";
import { dayOf, type AlertKind } from "./limits.ts";
import { logoAttachment } from "./booking-mail.ts";
import { digestHtml, type LeadView } from "./owner-mail-html.ts";
import { costFigures, costLines, loadSpendSettings, type CostFigures, type SpendSettings } from "./spend.ts";

/** The most leads listed in one mail; the rest stay unreported for the next run. */
export const DIGEST_MAX_LEADS = 50;

/** Where the mail goes and how: read from the environment, never from the repository. */
export interface DigestConfig { smtpUrl: string; from: string; /** Display name for the owner mails (AGENT_MAIL_FROM_NAME). */ fromName?: string; to: string; /** The chat service's daily spend cap in dollars (DAILY_CAP_USD, same default as the service), for the spend line. */ capUsd: number; /** Cost lines and alert limits (spend.ts). */ spend: SpendSettings }

/** A From header as nodemailer takes it: nodemailer quotes and encodes the name itself. */
export interface MailSender { name: string; address: string }
/** Default display name of the owner mails. */
export const OWNER_MAIL_NAME = "Ziffr Sales Agent";

/** Builds a From value: the name loses CR/LF, quotes, angle brackets and other control characters, is cut to 60 characters, and falls back to the default when nothing is left (no header injection). */
export function mailSender(address: string, name: string | undefined, fallbackName: string): MailSender {
  const clean = (name ?? "").replace(/[\u0000-\u001f\u007f"<>\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return { name: clean || fallbackName, address };
}

/** Anything with nodemailer's `sendMail`, so tests can pass a stub or the JSON transport. */
export interface MailTransport { sendMail(mail: { from: string | MailSender; to: string; replyTo?: string; subject: string; text: string; html?: string; attachments?: Array<{ filename: string; content: Buffer; contentType: string; cid: string; contentDisposition: "inline" }> }): Promise<unknown> }

/** A setting is missing or wrong; the message says which, without echoing any secret. */
export class DigestConfigError extends Error {}

/** Reads and checks ZIFFR_SMTP_URL (the app's own setting), AGENT_MAIL_FROM (an @ziffr.net address, default agent@ziffr.net), AGENT_MAIL_FROM_NAME (default "Ziffr Sales Agent") and AGENT_DIGEST_TO (one address). Throws DigestConfigError. */
export function loadDigestConfig(env: Record<string, string | undefined>): DigestConfig {
  const smtpUrl = env.ZIFFR_SMTP_URL?.trim(), from = (env.AGENT_MAIL_FROM?.trim() || "agent@ziffr.net").toLowerCase(), to = env.AGENT_DIGEST_TO?.trim();
  const missing = [["ZIFFR_SMTP_URL", smtpUrl], ["AGENT_DIGEST_TO", to]].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new DigestConfigError(`Missing setting(s): ${missing.join(", ")}.`);
  if (!/^smtps?:\/\//.test(smtpUrl!)) throw new DigestConfigError("ZIFFR_SMTP_URL must start with smtp:// or smtps://.");
  if (!validEmail(from!) || !from!.endsWith("@ziffr.net")) throw new DigestConfigError("AGENT_MAIL_FROM must be one @ziffr.net address.");
  if (!validEmail(to!)) throw new DigestConfigError("AGENT_DIGEST_TO must be one valid address.");
  let spend: SpendSettings;
  try { spend = loadSpendSettings(env); } catch (e) { throw new DigestConfigError((e as Error).message); }
  return { smtpUrl: smtpUrl!, from: from!, fromName: env.AGENT_MAIL_FROM_NAME, to: to!, capUsd: spend.capUsd, spend };
}

interface Row { id: number; ts: number; purpose: string; email: string; email_kind: string | null; consent_id: string | null; note: string }

/** One line of plain text: control characters, line breaks and Unicode line separators become spaces, runs of space collapse, length is bounded. */
export function oneLine(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const stamp = (ms: number, tz: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

/** What the mail says about spend: yesterday's figure against the cap, and the events not yet reported. */
interface SpendInfo { spentUsd: number; capUsd: number; alerts: Array<{ kind: AlertKind; ts: number }>; /** Extra cost lines (chats, month, total, credits) shown after the yesterday line. */ extra?: string[]; /** The same numbers for the HTML table. */ figures?: CostFigures }

const money = (n: number): string => `$${n.toFixed(2)}`;
const ALERT_TEXT: Record<AlertKind, string> = {
  spend50: "Spend passed 50% of the daily cap",
  spend80: "Spend passed 80% of the daily cap",
  daily_cap: "The DAILY CAP was reached: the chat stopped answering and showed the hand-off",
  kill_switch: "The KILL SWITCH was on: the chat stopped answering and showed the hand-off",
};

/** The spend lines: yesterday against the cap, then one line per pending event with its time (UTC and Berlin). */
function spendLines(s: SpendInfo): string[] {
  const pct = s.capUsd > 0 ? Math.round((s.spentUsd / s.capUsd) * 100) : 0;
  const out = [`Chat agent spend yesterday: ${money(s.spentUsd)} of ${money(s.capUsd)} (${pct}%)`];
  if (s.extra) out.push(...s.extra);
  for (const a of s.alerts) out.push(`${a.kind === "daily_cap" || a.kind === "kill_switch" ? "ATTENTION: " : ""}${ALERT_TEXT[a.kind]} at ${stamp(a.ts, "UTC")} UTC / ${stamp(a.ts, "Europe/Berlin")} Europe/Berlin.`);
  return out;
}

/** The subject and plain-text body for the listed leads; `total`, `business` and `free` count every unreported lead (total 0: a spend-only mail). */
export function renderDigest(rows: Row[], total: number, kinds: { business: number; free: number }, spend?: SpendInfo): { subject: string; text: string; html: string } {
  const flagged = spend !== undefined && spend.alerts.length > 0;
  const subject = (total > 0 ? `Ziffr chat: ${total} new ${total === 1 ? "lead" : "leads"}` : "Ziffr chat: spend alert") + (total > 0 && flagged ? " (spend alert)" : "");
  const out = total === 0 ? ["Hello,", "", "no new leads since the last summary, but there is something about the chat's spend.", ""] : [
    "Hello,", "",
    total === 1 ? "one person left their address in the Ziffr chat since the last summary." : `${total} people left their address in the Ziffr chat since the last summary.`,
    `Business addresses: ${kinds.business}. Free mail addresses: ${kinds.free}.`, "",
  ];
  if (spend) out.push(...spendLines(spend), "");
  rows.forEach((r, i) => {
    const kind = r.email_kind === "business" ? "business address" : r.email_kind === "free_mail" ? "free mail address" : "address type unknown";
    const why = r.purpose === "business" ? "asked about a paid plan (sent to sales)" : r.purpose === "stay_in_touch" ? `agreed to stay in touch (consent sentence ${oneLine(r.consent_id, 60) || "unknown"})` : "asked for a follow-up";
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
  const intro = total === 0 ? "No new leads since the last summary, but there is something about the chat's spend." : total === 1 ? "One person left their address in the Ziffr chat since the last summary." : `${total} people left their address in the Ziffr chat since the last summary.`;
  const leads: LeadView[] = rows.map((r) => ({ ts: r.ts, purpose: r.purpose, email: oneLine(r.email, 254), kind: r.email_kind, consentId: oneLine(r.consent_id, 60) || null, note: oneLine(r.note, MAX_NOTE_CHARS), language: null, when: `${stamp(r.ts, "Europe/Berlin")} Berlin time` }));
  const html = digestHtml({ title: total > 0 ? `Ziffr chat: ${total} new ${total === 1 ? "lead" : "leads"}` : "Ziffr chat: spend alert", intro: total > 0 ? `${intro} Business addresses: ${kinds.business}. Free mail addresses: ${kinds.free}.` : intro, leads, more: Math.max(0, total - rows.length),
    spend: spend && { spentYesterday: spend.spentUsd, capUsd: spend.capUsd, figures: spend.figures, alerts: spend.alerts.map((a) => ({ text: `${ALERT_TEXT[a.kind]} at ${stamp(a.ts, "Europe/Berlin")} Berlin time.`, stopped: a.kind === "daily_cap" || a.kind === "kill_switch" })) } });
  return { subject, text: out.join("\n") + "\n", html };
}

/** Result of one run: how many leads were mailed and marked (0 when there was nothing new). */
export interface DigestResult { sent: number }

/**
 * Mails the unreported leads in one message and, only after the send succeeded, marks exactly the listed rows.
 * A failed send throws and marks nothing, so the next run retries; a day without leads still sends the cost report. Run it from one scheduler only.
 */
export async function runDigest(db: DatabaseSync, transport: MailTransport, cfg: Pick<DigestConfig, "from" | "fromName" | "to"> & { capUsd?: number; spend?: SpendSettings }, nowMs: number): Promise<DigestResult> {
  const total = Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE notified_at IS NULL").get() as { n: number }).n);
  const pending = db.prepare("SELECT kind, day, ts FROM alerts WHERE reported_at IS NULL ORDER BY ts").all() as unknown as Array<{ kind: AlertKind; day: string; ts: number }>;
  // Owner decision: the daily mail always goes out, so the cost report (yesterday, month, credits) arrives even on a day without leads.
  const yesterday = (db.prepare("SELECT cost_usd FROM daily WHERE day = ?").get(dayOf(nowMs - 86_400_000)) as { cost_usd: number } | undefined)?.cost_usd ?? 0;
  const settings = cfg.spend ?? { ...loadSpendSettings({}), capUsd: cfg.capUsd ?? 5 };
  const spend: SpendInfo = { spentUsd: yesterday, capUsd: cfg.capUsd ?? 5, alerts: pending, extra: costLines(db, settings, nowMs), figures: costFigures(db, settings, nowMs) };
  const rows = db.prepare("SELECT id, ts, purpose, email, email_kind, consent_id, note FROM leads WHERE notified_at IS NULL ORDER BY id LIMIT ?").all(DIGEST_MAX_LEADS) as unknown as Row[];
  const count = (kind: string): number => Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE notified_at IS NULL AND email_kind IS ?").get(kind) as { n: number }).n);
  const business = count("business"), free = count("free_mail");
  const { subject, text, html } = renderDigest(rows, total, { business, free }, spend);
  await transport.sendMail({ from: mailSender(cfg.from, cfg.fromName, OWNER_MAIL_NAME), to: cfg.to, subject, text, html, attachments: [logoAttachment()] });
  const mark = db.prepare("UPDATE leads SET notified_at = ? WHERE id = ? AND notified_at IS NULL");
  const markAlert = db.prepare("UPDATE alerts SET reported_at = ? WHERE kind = ? AND day = ? AND reported_at IS NULL");
  db.exec("BEGIN");
  try { for (const r of rows) mark.run(nowMs, r.id); for (const a of pending) markAlert.run(nowMs, a.kind, a.day); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
  return { sent: rows.length };
}
