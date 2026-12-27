// The instant lead mail for the owner (spec 0099, "Notification"): one plain-text mail per new lead, sent within seconds by the small
// `agent-notify` service, in addition to the daily digest. It marks its own columns (instant_at, instant_state) and never touches
// notified_at, so the digest still lists every lead. Visitor text appears only in the body, single-line; the subject carries only a
// letters/digits/dot/hyphen domain. Logs and errors never carry an address or message text.
import type { DatabaseSync } from "node:sqlite";
import { OWNER_MAIL_NAME, mailSender, oneLine, type MailTransport } from "./lead-digest.ts";
import { mailPage, para, wordmarkAttachments } from "./mail-layout.ts";
import { MAX_NOTE_CHARS } from "./leads.ts";
import { contactHtml, instantHtml } from "./owner-mail-html.ts";
import { runBurnAlerts, type SpendSettings } from "./spend.ts";

/** How the notifier behaves: the flood limit per rolling hour. */
export interface NotifyConfig { from: string; fromName?: string; to: string; maxPerHour: number; /** Where contact-form messages go (default sales@ziffr.net). */ salesTo?: string; /** When set, every pass also checks for fast spending and mails the owner (spend.ts). */ spend?: SpendSettings }

const HOUR = 3_600_000;

interface Row { id: number; ts: number; purpose: string; email: string; email_kind: string | null; consent_id: string | null; consent_ts: number | null; note: string; language: string | null; name?: string | null; company?: string | null; people?: string | null; plan?: string | null }

/** The domain of an address reduced to safe subject characters; "unknown" when nothing usable is left (no header injection possible). */
export function subjectDomain(email: string): string {
  const d = String(email).split("@").pop()?.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 80) ?? "";
  return d && !d.startsWith(".") ? d : "unknown";
}

const stamp = (ms: number): string => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";

/** The mail to sales for one contact-form message; replying to it answers the sender. */
function renderContact(r: Row): { subject: string; text: string; html: string } {
  const c = { name: oneLine(r.name, 100), company: oneLine(r.company, 100), email: oneLine(r.email, 254), people: oneLine(r.people, 20), plan: oneLine(r.plan, 20), message: oneLine(r.note, 1000), when: stamp(r.ts) };
  const out = ["Hello,", "", `someone asked about ${c.plan ? `the ${c.plan} plan` : "a plan"} on ziffr.net.`, "", `Name: ${c.name}`, `Company: ${c.company}`, `Email: ${c.email}`];
  if (c.plan) out.push(`Plan: ${c.plan}`);
  if (c.people) out.push(`People: ${c.people}`);
  out.push(`Sent at: ${c.when}`);
  if (c.message) out.push(`Message: ${c.message}`);
  out.push("", "Reply to this mail to answer them.", "", "To delete everything about this address: pnpm --filter @ziffr/agent leads:forget <the address above>");
  return { subject: `${c.plan || "Plan"} enquiry: ${subjectDomain(r.email)}`, text: out.join("\n") + "\n", html: contactHtml(c) };
}

/** The subject and plain-text body for one lead. */
export function renderInstant(r: Row): { subject: string; text: string; html: string } {
  const kind = r.email_kind === "business" ? "business address" : r.email_kind === "free_mail" ? "free mail address" : "address type unknown";
  const consent = r.purpose === "stay_in_touch"
    ? `yes, on ${r.consent_ts ? stamp(r.consent_ts) : "an unknown date"}` : "no (asked for a follow-up only)";
  const out = ["Hello,", "", "a new lead just left an address in the Ziffr chat.", "",
    `Address: ${oneLine(r.email, 254)} (${kind})`, `Left at: ${stamp(r.ts)}`, `Why: ${r.purpose === "stay_in_touch" ? "agreed to stay in touch" : "asked for a follow-up"}`,
    `Consent to stay in touch: ${consent}`];
  if (r.language) out.push(`Language: ${oneLine(r.language, 20)}`);
  out.push("Came from: the website chat widget (the service records no page or button beyond this)");
  const note = oneLine(r.note, MAX_NOTE_CHARS);
  if (note) out.push(`Note: ${note}`);
  out.push("", "To delete everything about this address: pnpm --filter @ziffr/agent leads:forget <the address above>",
    "The daily summary will still list this lead.", "", "Sent by the Ziffr Sales Agent notify service. It never writes to visitors.");
  const html = instantHtml({ ts: r.ts, purpose: r.purpose, email: oneLine(r.email, 254), kind: r.email_kind, note, language: r.language ? oneLine(r.language, 20) : null, when: stamp(r.ts) });
  return { subject: `New Ziffr chat lead: ${subjectDomain(r.email)}`, text: out.join("\n") + "\n", html };
}

/** Result of one pass: mails sent, leads left to the digest by the flood guard, and whether a send failed. */
export interface NotifyResult { sent: number; skipped: number; failed: boolean }

const STALE_CLAIM = 10 * 60_000;

/** Frees claims stuck in 'sending' for over 10 minutes (the process died between claim and send); one duplicate mail is possible in that rare case, a lost lead is not. */
export function releaseStaleClaims(db: DatabaseSync, nowMs: number): number {
  return Number(db.prepare("UPDATE leads SET instant_state = 'retry' WHERE instant_state = 'sending' AND instant_at < ?").run(nowMs - STALE_CLAIM).changes);
}

/** A notifier with its small memory (when the last "more waiting" mail went out). Each lead is claimed in its own write BEFORE the send
 * (instant_state 'sending', counted in the hourly limit); 'sent' follows a good send, 'retry' a failed one. If marking 'sent' fails after a
 * good send the claim stays: one missed mark is better than a duplicate mail. */
export function createNotifier(db: DatabaseSync, transport: MailTransport, cfg: NotifyConfig): { tick(nowMs: number): Promise<NotifyResult> } {
  let lastMore: number | null = null, started = false;
  /** Mails contact-form messages to sales, with an hourly limit of their own. Over the limit they wait (never skipped); one that
   * cannot be sent is left for a retry and does not stop the others. */
  async function mailSales(nowMs: number, res: NotifyResult): Promise<void> {
    const used = Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE purpose = 'business' AND instant_state IN ('sending','sent','retry') AND instant_at > ?").get(nowMs - HOUR) as { n: number }).n);
    // Never tried first, so a message the mail server keeps refusing cannot hold back newer ones.
    const rows = db.prepare("SELECT id, ts, purpose, email, email_kind, consent_id, consent_ts, note, language, name, company, people, plan FROM leads WHERE purpose = 'business' AND (instant_at IS NULL OR instant_state = 'retry') ORDER BY instant_at IS NOT NULL, instant_at, id LIMIT ?")
      .all(Math.max(0, cfg.maxPerHour - used)) as unknown as Row[];
    for (const r of rows) {
      try {
        if (Number(db.prepare("UPDATE leads SET instant_at = ?, instant_state = 'sending' WHERE id = ? AND (instant_at IS NULL OR instant_state = 'retry')").run(nowMs, r.id).changes) !== 1) continue;
        const { subject, text, html } = renderContact(r);
        const mail = { from: mailSender(cfg.from, cfg.fromName, OWNER_MAIL_NAME), to: cfg.salesTo ?? "sales@ziffr.net", subject, text, html, attachments: wordmarkAttachments() };
        // A refused Reply-To must not hold the enquiry back for good: then it goes without one (the address is in the text).
        try { await transport.sendMail({ ...mail, replyTo: r.email }).catch(() => transport.sendMail(mail)); }
        catch (e) { db.prepare("UPDATE leads SET instant_state = 'retry' WHERE id = ? AND instant_state = 'sending'").run(r.id); throw e; }
        res.sent++;
        db.prepare("UPDATE leads SET instant_state = 'sent' WHERE id = ?").run(r.id);
      } catch { res.failed = true; }
    }
  }
  return {
    async tick(nowMs) {
      const res: NotifyResult = { sent: 0, skipped: 0, failed: false };
      if (!started) { started = true; try { releaseStaleClaims(db, nowMs); } catch { /* retried by the next start */ } }
      if (cfg.spend) { try { await runBurnAlerts(db, transport, cfg, cfg.spend, nowMs); } catch { res.failed = true; } }
      const rows = db.prepare("SELECT id, ts, purpose, email, email_kind, consent_id, consent_ts, note, language, name, company, people FROM leads WHERE purpose != 'business' AND (instant_at IS NULL OR instant_state = 'retry') ORDER BY id LIMIT 500").all() as unknown as Row[];
      await mailSales(nowMs, res);
      if (!rows.length) return res;
      const used = Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE purpose != 'business' AND instant_state IN ('sending','sent','retry') AND instant_at > ?").get(nowMs - HOUR) as { n: number }).n);
      const claim = db.prepare("UPDATE leads SET instant_at = ?, instant_state = 'sending' WHERE id = ? AND (instant_at IS NULL OR instant_state = 'retry')");
      const mark = db.prepare("UPDATE leads SET instant_at = ?, instant_state = ? WHERE id = ? AND (instant_at IS NULL OR instant_state IN ('retry','sending'))");
      const room = Math.max(0, cfg.maxPerHour - used);
      try {
        for (const r of rows.slice(0, room)) {
          if (Number(claim.run(nowMs, r.id).changes) !== 1) continue;
          const { subject, text, html } = renderInstant(r);
          try { await transport.sendMail({ from: mailSender(cfg.from, cfg.fromName, OWNER_MAIL_NAME), to: cfg.to, subject, text, html, attachments: wordmarkAttachments() }); }
          catch (e) { try { db.prepare("UPDATE leads SET instant_state = 'retry' WHERE id = ? AND instant_state = 'sending'").run(r.id); } catch { /* stale release frees it */ } throw e; }
          res.sent++;
          try { mark.run(nowMs, "sent", r.id); } catch { console.warn("lead-notify: mail sent but could not be marked; the claim stays to avoid a duplicate"); }
        }
        const over = rows.slice(room);
        if (over.length) {
          if (lastMore === null || nowMs - lastMore >= HOUR) {
            await transport.sendMail({ from: mailSender(cfg.from, cfg.fromName, OWNER_MAIL_NAME), to: cfg.to, subject: "Ziffr chat: more leads are waiting", html: mailPage("Ziffr chat: more leads are waiting", "More leads are waiting", para("More new leads came in than we mail about one by one in an hour. You will find them all in the daily summary."), "Sent by the Ziffr chat. It never writes to visitors."), attachments: wordmarkAttachments(),
              text: "Hello,\n\nmore new leads came in than the instant mails allow per hour. They are not mailed one by one; see the daily summary.\n" });
            lastMore = nowMs;
          }
          for (const r of over) { mark.run(nowMs, "skipped", r.id); res.skipped++; }
        }
      } catch { res.failed = true; }
      return res;
    },
  };
}

/** The wait before the next pass: the interval, doubled for each failure in a row, at most 15 minutes. */
export function nextDelayMs(intervalMs: number, failures: number): number {
  return Math.min(15 * 60_000, intervalMs * 2 ** Math.min(failures, 20));
}
