// The instant lead mail service (long-running, its own container `agent-notify`): every NOTIFY_INTERVAL_SECONDS (default 20, min 5) it mails
// new leads at once. Needs DB_PATH, ZIFFR_SMTP_URL, AGENT_DIGEST_TO, optionally AGENT_SALES_TO (contact-form messages, default sales@ziffr.net), AGENT_MAIL_FROM and NOTIFY_MAX_PER_HOUR (default 20).
// Also the burn alert: DAILY_CAP_USD, ALERT_HOURLY_USD, ALERT_DAY_FRACTION, ALERT_LOW_CREDIT_USD, CREDIT_BALANCE_USD, CREDIT_BALANCE_AS_OF (see README).
// Logs hold no address and no message text, only counts and an error code. SIGTERM ends it cleanly.
import nodemailer from "nodemailer";
import { inZiffrsLayout } from "../src/mail-layout.ts";
import { openDb } from "../src/db.ts";
import { DigestConfigError, loadDigestConfig } from "../src/lead-digest.ts";
import { createNotifier, nextDelayMs } from "../src/lead-notify.ts";
import { createCalendlyPoller, loadCalendlySettings } from "../src/calendly-notify.ts";
import { loadConfigDbPath } from "./db-path.ts";

let cfg;
try { cfg = loadDigestConfig(process.env); } catch (e) {
  console.error(e instanceof DigestConfigError ? e.message : "bad settings"); process.exit(2);
}
const num = (v: string | undefined, d: number, min: number): number => { const n = Number(v); return Number.isFinite(n) && n >= min ? n : d; };
const intervalMs = num(process.env.NOTIFY_INTERVAL_SECONDS, 20, 5) * 1000;
const maxPerHour = Math.floor(num(process.env.NOTIFY_MAX_PER_HOUR, 20, 1));
const db = openDb(loadConfigDbPath()), transport = inZiffrsLayout(nodemailer.createTransport(cfg.smtpUrl));
const notifier = createNotifier(db, transport, { from: cfg.from, fromName: cfg.fromName, to: cfg.to, salesTo: process.env.AGENT_SALES_TO?.trim() || "sales@ziffr.net", maxPerHour, spend: cfg.spend });
// Booking mail for the intro call: on only with CALENDLY_TOKEN (spec 0099, "Booking mail"); never crashes the loop.
const calSettings = loadCalendlySettings(process.env);
const calendly = calSettings ? createCalendlyPoller(db, transport, calSettings) : null;

let stop = false, wake: (() => void) | undefined;
process.on("SIGTERM", () => { stop = true; wake?.(); });
process.on("SIGINT", () => { stop = true; wake?.(); });
console.log(calendly ? "notify service started (booking mail on)" : "notify service started (booking mail off: no CALENDLY_TOKEN)");
let failures = 0;
while (!stop) {
  try {
    const r = await notifier.tick(Date.now());
    if (r.sent || r.skipped) console.log(`mailed ${r.sent}, left ${r.skipped} to the daily summary`);
    if (r.failed) { failures++; console.error(`could not send (attempt ${failures}); retrying with backoff`); } else failures = 0;
  } catch { failures++; console.error("unexpected error; retrying with backoff"); }
  try { const c = await calendly?.tick(Date.now()); if (c?.sent || c?.skipped) console.log(`booking mails sent ${c.sent}, skipped ${c.skipped}`); } catch { console.error("booking mail: unexpected error"); }
  await new Promise<void>((res) => { wake = res; setTimeout(res, nextDelayMs(intervalMs, failures)); }); // not unref'd: this timer is what keeps the service alive between passes
}
console.log("notify service stopped");
