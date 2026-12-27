// Booking mail for the Ziffr intro call (spec 0099, "Booking mail"): the notifier polls the Calendly API with a personal access token and
// mails each new booker a friendly mail with a calendar file. Polling, no public route. Each booking is claimed in the table `bookings`
// BEFORE the send (counted in the hourly limit); a failed send is released for retry, a failed mark after a good send keeps the claim
// (one missed mark over a duplicate mail). The table holds only Calendly URIs and times. Logs hold no name, no address and no token.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { mailSender, type MailSender } from "./lead-digest.ts";
import { validEmail } from "./leads.ts";
import { renderBookingMail, type Booking } from "./booking-mail.ts";
import { wordmarkAttachments } from "./mail-layout.ts";

/** A mail with a calendar file attached; nodemailer's transport accepts it as is. */
export interface BookingMail { from: string | MailSender; replyTo?: string; to: string; subject: string; text: string; html: string; attachments: Array<{ filename: string; content: string | Buffer; contentType: string; cid?: string; contentDisposition?: "inline" | "attachment" }> }
/** The part of a mail transport the poller uses. */
export interface BookingTransport { sendMail(mail: BookingMail): Promise<unknown> }

/** Settings; null token means the feature is off. */
export interface CalendlySettings { token: string; pollMs: number; eventName: string; maxPerHour: number; from: string; fromName?: string; /** One address that customers' replies go to; absent means no Reply-To. */ replyTo?: string }

const HOUR = 3_600_000, API = "https://api.calendly.com";

/** Reads BOOKING_MAIL_FROM (@ziffr.net, hello@ziffr.net), BOOKING_MAIL_FROM_NAME ("Stefan at Ziffr"), BOOKING_REPLY_TO (default AGENT_DIGEST_TO), CALENDLY_TOKEN, CALENDLY_POLL_SECONDS (60, min 30), CALENDLY_EVENT_TYPE_NAME ("Ziffr intro call"), CALENDLY_MAX_MAIL_PER_HOUR (20). Null without a token. */
export function loadCalendlySettings(env: Record<string, string | undefined>): CalendlySettings | null {
  const token = env.CALENDLY_TOKEN?.trim();
  if (!token) return null;
  const from = (env.BOOKING_MAIL_FROM?.trim() || "hello@ziffr.net").toLowerCase();
  if (!validEmail(from) || !from.endsWith("@ziffr.net")) throw new Error("BOOKING_MAIL_FROM must be one @ziffr.net address.");
  const reply = env.BOOKING_REPLY_TO?.trim() || env.AGENT_DIGEST_TO?.trim() || "";
  if (reply && !validEmail(reply)) throw new Error("BOOKING_REPLY_TO must be one valid address.");
  const n = (v: string | undefined, d: number, min: number): number => { const x = Number(v); return Number.isFinite(x) && x >= min ? x : d; };
  return { token, pollMs: n(env.CALENDLY_POLL_SECONDS, 60, 30) * 1000, eventName: env.CALENDLY_EVENT_TYPE_NAME?.trim() || "Ziffr intro call", maxPerHour: Math.floor(n(env.CALENDLY_MAX_MAIL_PER_HOUR, 20, 1)), from, fromName: env.BOOKING_MAIL_FROM_NAME, ...(reply ? { replyTo: reply } : {}) };
}

/** The API answered with a status other than 2xx. */
class ApiError extends Error {
  readonly status: number;
  // Not a parameter property: Node's strip-only TypeScript mode (what the container runs) does not support them.
  constructor(status: number) { super(`calendly ${status}`); this.status = status; }
}

type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const UUID = /^https:\/\/api\.calendly\.com\/scheduled_events\/([A-Za-z0-9-]{8,64})$/;

/** What one pass did. */
export interface PollResult { ran: boolean; sent: number; skipped: number; failed: boolean }

/** The poller. `tick(now)` does nothing until its next due time, so the notifier loop may call it on every pass. `log` gets short messages only. */
export function createCalendlyPoller(db: DatabaseSync, transport: BookingTransport, cfg: CalendlySettings, fetchFn: typeof fetch = fetch, log: (m: string) => void = console.warn): { tick(nowMs: number): Promise<PollResult> } {
  let userUri: string | null = null, nextAt = 0, failures = 0, lastRejectLog = -Infinity;
  const get = async (url: string): Promise<Json> => {
    const r = await fetchFn(url, { headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new ApiError(r.status);
    return rec(await r.json());
  };
  const state = (k: string): number | null => { const r = db.prepare("SELECT value FROM notifier_state WHERE key = ?").get(k) as { value: number } | undefined; return r ? Number(r.value) : null; };

  let hashColumn = false;
  async function pass(nowMs: number, res: PollResult): Promise<void> {
    let baseline = state("calendly_baseline");
    if (baseline === null) { db.prepare("INSERT OR IGNORE INTO notifier_state (key, value) VALUES ('calendly_baseline', ?)").run(nowMs); baseline = nowMs; }
    if (!userUri) { const u = str(rec(rec(await get(`${API}/users/me`)).resource).uri); if (!u.startsWith(`${API}/users/`)) throw new Error("bad user"); userUri = u; }
    if (!hashColumn) { try { db.exec("ALTER TABLE bookings ADD COLUMN to_hash TEXT"); } catch { /* the column exists already */ } hashColumn = true; }
    const claim = db.prepare("INSERT INTO bookings (event_uri, invitee_uri, mailed_at, state) VALUES (?,?,?, 'sending') ON CONFLICT(event_uri, invitee_uri) DO UPDATE SET state = 'sending', mailed_at = excluded.mailed_at WHERE bookings.state = 'retry'");
    const mark = db.prepare("UPDATE bookings SET state = ?, mailed_at = ? WHERE event_uri = ? AND invitee_uri = ? AND state IN ('sending','retry')");
    const events: Json[] = [];
    let url: string | null = `${API}/scheduled_events?user=${encodeURIComponent(userUri)}&status=active&min_start_time=${encodeURIComponent(new Date(nowMs).toISOString())}&sort=start_time:asc&count=50`;
    for (let page = 0; page < 2 && url; page++) {
      const body = await get(url);
      for (const e of Array.isArray(body.collection) ? body.collection : []) events.push(rec(e));
      const next = str(rec(body.pagination).next_page);
      url = next.startsWith(`${API}/scheduled_events?`) ? next : null;
    }
    for (const ev of events) {
      const evUri = str(ev.uri), m = UUID.exec(evUri);
      if (!m || ev.status !== "active" || !str(ev.name).toLowerCase().includes(cfg.eventName.toLowerCase())) continue;
      // A one-to-one call has one booker: once handled, the event needs no further look (saves API calls).
      if (db.prepare("SELECT 1 FROM bookings WHERE event_uri = ? AND state <> 'retry' LIMIT 1").get(evUri)) continue;
      const inv = await get(`${API}/scheduled_events/${m[1]}/invitees?status=active&count=20`);
      for (const raw of Array.isArray(inv.collection) ? inv.collection : []) {
        const i = rec(raw), invUri = str(i.uri), to = str(i.email).trim();
        const created = Date.parse(str(i.created_at));
        if (!invUri || i.status !== "active" || !/^[^\s@<>",;]+@[^\s@<>",;]+$/.test(to) || !(created > baseline)) continue;
        const used = Number((db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE state IN ('sending','sent','retry') AND mailed_at > ?").get(nowMs - HOUR) as { n: number }).n);
        if (used >= cfg.maxPerHour) { db.prepare("INSERT OR IGNORE INTO bookings (event_uri, invitee_uri, mailed_at, state) VALUES (?,?,?, 'skipped')").run(evUri, invUri, nowMs); res.skipped++; continue; }
        // The mail goes to the address the booker typed, which may not be theirs: at most 2 mails per address in 24 hours. Only a salted hash of the
        // address is kept (never the address), so the limit works without storing personal data.
        const toHash = createHash("sha256").update(`${cfg.token}|${to.toLowerCase()}`).digest("hex").slice(0, 32);
        const sameAddress = Number((db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE to_hash = ? AND state IN ('sending','sent','retry') AND mailed_at > ?").get(toHash, nowMs - 24 * HOUR) as { n: number }).n);
        if (sameAddress >= 2) { db.prepare("INSERT OR IGNORE INTO bookings (event_uri, invitee_uri, mailed_at, state) VALUES (?,?,?, 'skipped')").run(evUri, invUri, nowMs); res.skipped++; continue; }
        if (Number(claim.run(evUri, invUri, nowMs).changes) !== 1) continue;
        db.prepare("UPDATE bookings SET to_hash = ? WHERE event_uri = ? AND invitee_uri = ?").run(toHash, evUri, invUri);
        const loc = rec(ev.location);
        const b: Booking = { eventUuid: m[1], startIso: str(ev.start_time), endIso: str(ev.end_time), name: str(i.name), timezone: str(i.timezone), joinUrl: str(loc.join_url) || null,
          rescheduleUrl: str(i.reschedule_url) || null, cancelUrl: str(i.cancel_url) || null };
        if (Number.isNaN(Date.parse(b.startIso)) || Number.isNaN(Date.parse(b.endIso))) { mark.run("skipped", nowMs, evUri, invUri); continue; }
        const { subject, text, html, ics } = renderBookingMail(b, nowMs);
        try { await transport.sendMail({ from: mailSender(cfg.from, cfg.fromName, "Stefan at Ziffr"), ...(cfg.replyTo ? { replyTo: cfg.replyTo } : {}), to, subject, text, html, attachments: [...wordmarkAttachments(), { filename: "invite.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=PUBLISH" }] }); }
        catch (e) { try { db.prepare("UPDATE bookings SET state = 'retry' WHERE event_uri = ? AND invitee_uri = ? AND state = 'sending'").run(evUri, invUri); } catch { /* stale claim is freed below */ } throw e; }
        res.sent++;
        try { mark.run("sent", nowMs, evUri, invUri); } catch { log("calendly: mail sent but could not be marked; the claim stays to avoid a duplicate"); }
      }
    }
  }

  return {
    async tick(nowMs) {
      const res: PollResult = { ran: false, sent: 0, skipped: 0, failed: false };
      if (nowMs < nextAt) return res;
      res.ran = true;
      try {
        // A claim stuck in 'sending' for over 10 minutes (died between claim and send) is freed; one duplicate is possible in that rare case.
        db.prepare("UPDATE bookings SET state = 'retry' WHERE state = 'sending' AND mailed_at < ?").run(nowMs - 10 * 60_000);
        await pass(nowMs, res);
        failures = 0; nextAt = nowMs + cfg.pollMs;
      } catch (e) {
        res.failed = true; failures++;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          nextAt = nowMs + 15 * 60_000;
          if (nowMs - lastRejectLog >= HOUR) { lastRejectLog = nowMs; log("Calendly token rejected"); }
        } else {
          nextAt = nowMs + Math.min(15 * 60_000, cfg.pollMs * 2 ** Math.min(failures, 20));
          log(`calendly: pass failed (${e instanceof ApiError ? e.status : "error"}); retrying with backoff`);
        }
      }
      return res;
    },
  };
}
