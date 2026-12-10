// What the chat service has cost and the owner's warnings about it (spec 0099, "Notification" and "Cost"): figures read cheaply from
// the service's own `daily` and `usage` tables, the optional credit balance the owner types in from the Anthropic Console, and the
// burn alert the notifier sends. Anthropic shows the remaining balance only in the Console, so the credit figure is an ESTIMATE.
// Nothing here holds visitor text: only dollars, counts and times.
import type { DatabaseSync } from "node:sqlite";
import { positiveNumber } from "./config.ts";
import { dayOf } from "./limits.ts";
import { logoAttachment } from "./booking-mail.ts";
import { OWNER_MAIL_NAME, mailSender, type MailTransport } from "./lead-digest.ts";
import { burnAlertHtml } from "./owner-mail-html.ts";

const HOUR = 3_600_000, DAY = 86_400_000;

/** The balance the owner read in the Console and the day it was read (YYYY-MM-DD). */
interface CreditBalance { balanceUsd: number; asOf: string }

/** Settings for the cost lines and the burn alert; all from the environment. */
export interface SpendSettings { capUsd: number; hourlyUsd: number; dayFraction: number; lowCreditUsd: number; credit: CreditBalance | null }

/** How often one reason may mail again. */
const ALERT_COOLDOWN_MS = 6 * HOUR;

/** Reads DAILY_CAP_USD, ALERT_HOURLY_USD (0.50), ALERT_DAY_FRACTION (0.6), ALERT_LOW_CREDIT_USD (5), CREDIT_BALANCE_USD and CREDIT_BALANCE_AS_OF (both or neither). Throws Error with the setting name. */
export function loadSpendSettings(env: Record<string, string | undefined>): SpendSettings {
  const bal = env.CREDIT_BALANCE_USD?.trim(), asOf = env.CREDIT_BALANCE_AS_OF?.trim();
  let credit: CreditBalance | null = null;
  if (bal || asOf) {
    const n = Number(bal);
    if (!bal || !asOf) throw new Error("Set both CREDIT_BALANCE_USD and CREDIT_BALANCE_AS_OF, or neither.");
    if (!Number.isFinite(n) || n < 0) throw new Error("CREDIT_BALANCE_USD must be a number, zero or more.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(asOf))) throw new Error("CREDIT_BALANCE_AS_OF must be a date like 2026-12-09.");
    credit = { balanceUsd: n, asOf };
  }
  const frac = positiveNumber(env, "ALERT_DAY_FRACTION", 0.6);
  if (frac > 1) throw new Error("ALERT_DAY_FRACTION must be between 0 and 1.");
  return { capUsd: positiveNumber(env, "DAILY_CAP_USD", 5), hourlyUsd: positiveNumber(env, "ALERT_HOURLY_USD", 0.5), dayFraction: frac,
    lowCreditUsd: positiveNumber(env, "ALERT_LOW_CREDIT_USD", 5), credit };
}

const one = (db: DatabaseSync, sql: string, ...p: Array<string | number>): number => Number((db.prepare(sql).get(...p) as { v: number | null }).v ?? 0);

/** Dollars spent on one UTC day, and the calls and distinct chats (sessions with a model call) of that day. */
function dayFigures(db: DatabaseSync, day: string): { usd: number; calls: number; chats: number } {
  const start = Date.parse(`${day}T00:00:00Z`);
  return { usd: one(db, "SELECT SUM(cost_usd) AS v FROM daily WHERE day = ?", day), calls: one(db, "SELECT SUM(calls) AS v FROM daily WHERE day = ?", day),
    chats: one(db, "SELECT COUNT(DISTINCT session) AS v FROM usage WHERE ts >= ? AND ts < ?", start, start + DAY) };
}

/** Dollars spent from `fromDay` (included) to the end of the data. */
const spentFrom = (db: DatabaseSync, fromDay: string): number => one(db, "SELECT SUM(cost_usd) AS v FROM daily WHERE day >= ?", fromDay);

/** Balance minus what this service spent from the balance day on (that day included, so the estimate errs low); null when no balance is set. */
function creditsLeft(db: DatabaseSync, credit: CreditBalance | null): number | null {
  return credit ? credit.balanceUsd - spentFrom(db, credit.asOf) : null;
}

const money = (n: number): string => `$${n.toFixed(2)}`;
const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);

/** The numbers behind the cost lines, for the HTML table; `lowCreditUsd` is the threshold, set only when the estimate is below it. */
export interface CostFigures { yesterdayChats: number; yesterdayCalls: number; todayUsd: number; monthUsd: number; totalUsd: number; allChats: number; credit: CreditBalance | null; creditsLeft: number | null; lowCreditUsd: number | null }

/** Reads the figures the daily mail shows after the "yesterday" line. */
export function costFigures(db: DatabaseSync, s: SpendSettings, nowMs: number): CostFigures {
  const y = dayFigures(db, dayOf(nowMs - DAY)), left = creditsLeft(db, s.credit);
  return { yesterdayChats: y.chats, yesterdayCalls: y.calls, todayUsd: one(db, "SELECT SUM(cost_usd) AS v FROM daily WHERE day = ?", dayOf(nowMs)),
    monthUsd: spentFrom(db, dayOf(nowMs).slice(0, 8) + "01"), totalUsd: spentFrom(db, "0000-00-00"), allChats: one(db, "SELECT COUNT(DISTINCT session) AS v FROM usage"),
    credit: s.credit, creditsLeft: left, lowCreditUsd: left !== null && left < s.lowCreditUsd ? s.lowCreditUsd : null };
}

/** The lines the daily mail adds after the "yesterday" line: yesterday's chats and calls, today so far, month to date, total, average per chat, credits. */
export function costLines(db: DatabaseSync, s: SpendSettings, nowMs: number): string[] {
  return costLinesFrom(costFigures(db, s, nowMs), s);
}

/** The same lines from figures already read. */
function costLinesFrom(f: CostFigures, s: SpendSettings): string[] {
  const out = [`Yesterday: ${f.yesterdayChats} chat${f.yesterdayChats === 1 ? "" : "s"}, ${f.yesterdayCalls} model call${f.yesterdayCalls === 1 ? "" : "s"}.`,
    `Today so far: ${money(f.todayUsd)} of the daily cap of ${money(s.capUsd)} (${pct(f.todayUsd, s.capUsd)}% used).`,
    `Month to date: ${money(f.monthUsd)}. Total since start: ${money(f.totalUsd)}.`,
    `Average cost per chat: ${f.allChats ? money(f.totalUsd / f.allChats) : "no chats yet"} (${f.allChats} chat${f.allChats === 1 ? "" : "s"} since start).`];
  if (f.credit && f.creditsLeft !== null) {
    out.push(`Estimated credits left: ${money(f.creditsLeft)} (balance ${money(f.credit.balanceUsd)} on ${f.credit.asOf} minus ${money(f.credit.balanceUsd - f.creditsLeft)} this service spent since; other uses of the same key are not counted).`);
    if (f.lowCreditUsd !== null) out.push(`ATTENTION: low credit. The estimate is below ${money(f.lowCreditUsd)}; top up in the Anthropic Console.`);
  } else out.push("Credit balance: not set (Anthropic shows it only in the Console; set CREDIT_BALANCE_USD and CREDIT_BALANCE_AS_OF to get an estimate here).");
  return out;
}

/** Why a burn alert fires; also the key of its 6-hour memory. */
type BurnReason = "hourly" | "day_fraction" | "spike" | "low_credit" | "daily_cap" | "kill_switch";

/** The reasons that hold right now (before the 6-hour limit), each with the sentence that names the numbers. */
function burnReasons(db: DatabaseSync, s: SpendSettings, nowMs: number): Array<{ reason: BurnReason; why: string }> {
  const out: Array<{ reason: BurnReason; why: string }> = [];
  const hour = one(db, "SELECT SUM(cost_usd) AS v FROM usage WHERE ts > ?", nowMs - HOUR);
  const avg = one(db, "SELECT SUM(cost_usd) AS v FROM usage WHERE ts > ? AND ts <= ?", nowMs - 7 * DAY - HOUR, nowMs - HOUR) / 168;
  const today = one(db, "SELECT SUM(cost_usd) AS v FROM daily WHERE day = ?", dayOf(nowMs));
  if (hour > s.hourlyUsd) out.push({ reason: "hourly", why: `${money(hour)} in the last hour, above the limit of ${money(s.hourlyUsd)}` });
  if (today > s.dayFraction * s.capUsd) out.push({ reason: "day_fraction", why: `${money(today)} today, above ${Math.round(s.dayFraction * 100)}% of the daily cap of ${money(s.capUsd)}` });
  if (hour > 0.1 && hour > 10 * avg) out.push({ reason: "spike", why: `${money(hour)} in the last hour, more than 10 times the usual ${money(avg)} an hour (last 7 days)` });
  const left = creditsLeft(db, s.credit);
  if (left !== null && left < s.lowCreditUsd) out.push({ reason: "low_credit", why: `estimated credits left ${money(left)}, below ${money(s.lowCreditUsd)}` });
  for (const k of ["daily_cap", "kill_switch"] as const)
    if (db.prepare("SELECT 1 FROM alerts WHERE kind = ? AND ts > ?").get(k, nowMs - ALERT_COOLDOWN_MS))
      out.push({ reason: k, why: k === "daily_cap" ? "the daily cap was reached and the chat stopped answering" : "the kill switch tripped and the chat stopped answering" });
  return out;
}

/** The plain-text body: the numbers, how to switch the chat off and on, and the cap that stops it anyway. */
export function renderBurnAlert(why: string, s: SpendSettings): { subject: string; text: string; html: string } {
  return { html: burnAlertHtml(why, s.capUsd), subject: `ALERT: Ziffr chat is spending fast (${why})`, text: [
    "Hello,", "", `the Ziffr chat service: ${why}.`, "",
    "To switch the chat off now (no restart needed):", "  docker exec ziffr-agent-agent-1 touch /data/OFF",
    "To switch it on again:", "  docker exec ziffr-agent-agent-1 rm /data/OFF", "",
    `The daily cap of ${money(s.capUsd)} stops the chat anyway; it then shows the hand-off instead of answering.`, "",
    "You get at most one mail per reason every 6 hours. Sent by the Ziffr Sales Agent notify service.", ""].join("\n") };
}

/** Sends one mail per reason that holds and was not mailed in the last 6 hours; the time is remembered in the table `owner_alerts` (survives restarts) only after a good send. Returns the number sent; a failed send throws. */
export async function runBurnAlerts(db: DatabaseSync, transport: MailTransport, cfg: { from: string; fromName?: string; to: string }, s: SpendSettings, nowMs: number): Promise<number> {
  let sent = 0;
  for (const { reason, why } of burnReasons(db, s, nowMs)) {
    const last = db.prepare("SELECT last_sent FROM owner_alerts WHERE reason = ?").get(reason) as { last_sent: number } | undefined;
    if (last && nowMs - last.last_sent < ALERT_COOLDOWN_MS) continue;
    const { subject, text, html } = renderBurnAlert(why, s);
    await transport.sendMail({ from: mailSender(cfg.from, cfg.fromName, OWNER_MAIL_NAME), to: cfg.to, subject, text, html, attachments: [logoAttachment()] });
    db.prepare("INSERT INTO owner_alerts (reason, last_sent) VALUES (?, ?) ON CONFLICT(reason) DO UPDATE SET last_sent = excluded.last_sent").run(reason, nowMs);
    sent++;
  }
  return sent;
}
