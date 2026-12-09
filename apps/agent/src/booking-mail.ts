// The friendly confirmation mail for a booked Ziffr intro call (spec 0099, "Booking mail"): subject, plain text, HTML in Ziffr's look and the
// calendar file (invite.ics). Pure functions. Everything the invitee wrote (the name) is escaped for HTML and cut to one line for the text and
// the subject; times come from the Calendly API and are shown in the invitee's own time zone. The only picture is the logo, attached inside the mail (cid, never fetched from a server); no tracking, inline styles only.
import { readFileSync } from "node:fs";

/** What the mail needs about one booking; no more than this ever leaves the Calendly reader. */
export interface Booking { eventUuid: string; startIso: string; endIso: string; name: string; timezone: string; joinUrl: string | null; rescheduleUrl: string | null; cancelUrl: string | null }

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** One line: control characters (also line breaks) become spaces, cut to `max` characters. */
export const oneLineText = (s: string, max: number): string => String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Only an https address, else null (a link in a mail is never made from anything else). */
export const httpsUrl = (u: string | null | undefined): string | null => {
  try { const x = new URL(String(u)); return x.protocol === "https:" && String(u).length <= 600 ? x.toString() : null; } catch { return null; }
};
/** The time zone name if the runtime knows it, else UTC. */
export function safeZone(tz: string): string {
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz }); return tz; } catch { return "UTC"; }
}

/** "Tuesday, 15 December 2026, 14:30" and the zone, short ("CET") and long ("Central European Standard Time"), for an instant in a zone. */
export function whenIn(startIso: string, tz: string): { day: string; time: string; short: string; long: string } {
  const d = new Date(startIso), timeZone = safeZone(tz);
  const f = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat("en-GB", { timeZone, ...o }).format(d);
  const zone = (style: "short" | "long"): string => oneLineText(new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: style }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? timeZone, 60);
  return { day: oneLineText(f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), 60), time: f({ hour: "2-digit", minute: "2-digit", hour12: false }), short: zone("short"), long: zone("long") };
}

/** The subject: "Your call with Ziffr: Tuesday, 15 December, 14:30 CET". Built from formatter output only, so no visitor text and no line break can enter. */
export function bookingSubject(b: Booking): string {
  const d = new Date(b.startIso), timeZone = safeZone(b.timezone);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(d);
  const w = whenIn(b.startIso, b.timezone);
  return oneLineText(`Your call with Ziffr: ${day}, ${w.time} ${w.short}`, 120);
}

const utc = (iso: string): string => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsEscape = (s: string): string => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds a content line at 75 octets with CRLF + space, never inside a multi-byte character (RFC 5545, 3.1). */
export function foldLine(line: string): string {
  const out: string[] = []; let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > limit) { out.push(cur); cur = ""; bytes = 0; limit = 74; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** The calendar file. METHOD:PUBLISH, so a mail app adds the entry without sending a second invitation; the UID is stable per event. No name, no address of the invitee. */
export function bookingIcs(b: Booking, nowMs: number): string {
  const join = httpsUrl(b.joinUrl);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ziffr//Intro call//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${b.eventUuid.replace(/[^A-Za-z0-9-]/g, "")}@ziffr.net`, `DTSTAMP:${utc(new Date(nowMs).toISOString())}`, `DTSTART:${utc(b.startIso)}`, `DTEND:${utc(b.endIso)}`,
    "SUMMARY:Ziffr intro call", ...(join ? [`LOCATION:${icsEscape(join)}`] : []),
    `DESCRIPTION:${icsEscape(`A short call about the numbers you want to keep track of.${join ? ` Join: ${join}` : ""}`)}`, "END:VEVENT", "END:VCALENDAR"];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** The booker types the name, and the mail goes to the address they typed (not necessarily theirs): greet only with a plain first name made of
 * letters, marks, apostrophes and hyphens (max 30), never a link or other text; otherwise a plain "Hi,". */
export function greetingName(name: string): string {
  const first = oneLineText(name, 80).split(" ")[0] ?? "";
  return /^[\p{L}\p{M}][\p{L}\p{M}'’-]{0,29}$/u.test(first) ? first : "";
}

/** The content id of the logo attachment; the HTML refers to it as cid:ziffr-logo. */
export const LOGO_CID = "ziffr-logo";
let logoCache: Buffer | undefined;
/** The logo for the mail header: content/mail-logo.png (the dark-ground wordmark, 240x103, made from packages/design-tokens/brand/ziffr-wordmark-dark.png with `sips --resampleWidth 240`), read once. */
export function logoAttachment(): { filename: string; content: Buffer; contentType: string; cid: string; contentDisposition: "inline" } {
  logoCache ??= readFileSync(new URL("../content/mail-logo.png", import.meta.url));
  return { filename: "ziffr-logo.png", content: logoCache, contentType: "image/png", cid: LOGO_CID, contentDisposition: "inline" };
}

/** Where the mail sends people to try Ziffr while they wait for the call. */
const DEMO_URL = "https://demo.ziffr.net";

/** The mail: subject, plain text, HTML and the .ics text. */
export function renderBookingMail(b: Booking, nowMs: number): { subject: string; text: string; html: string; ics: string } {
  const w = whenIn(b.startIso, b.timezone), first = greetingName(b.name);
  const hello = first ? `Hi ${first},` : "Hi,";
  const join = httpsUrl(b.joinUrl), resched = httpsUrl(b.rescheduleUrl), cancel = httpsUrl(b.cancelUrl);
  const when = `${w.day}, ${w.time} (${w.long})`;
  const text = [hello, "", "Thank you for booking a call. I am Stefan, the founder of Ziffr.", "",
    "In my last role I was a COO for several years. Before that I worked in the BI industry for over 10 years, so I believe in BI. As COO I had a solid BI system with a specialist team behind it, and it covered many of my needs. But I still had to chase numbers: the customer satisfaction score and the NPS, bug counts, time to hire, employee satisfaction and attrition. Some of them, like compensation and quota attainment targets, are confidential, which is why they were never in the BI system.", "",
    "So I asked, waited, reminded and copied the answer into a slide. A month later I did it again. That is why I built Ziffr: it takes care of the numbers I used to chase. I am looking forward to our conversation.", "", `When: ${when}`,
    join ? `How to join: ${join}` : "How to join: the link is in the confirmation mail from Calendly.", "",
    "What we will talk about: the numbers you want to keep track of, and whether Ziffr fits. You do not need to prepare anything.", "",
    "The calendar file is attached: open it to put the call in your calendar.", "",
    `Until then, feel free to play with the demo: ${DEMO_URL}`, "",
    resched || cancel ? `Need another time? ${resched ? `Change it here: ${resched}` : ""}${resched && cancel ? " " : ""}${cancel ? `Or cancel here: ${cancel}` : ""}` : "Need another time? Use the link in the confirmation mail from Calendly.",
    "", "See you soon,", "Stefan", "Founder of Ziffr", ""].join("\n");
  // Colours are Ziffr's own email values (packages/design-tokens, generated/email.ts) and the same font stack as the app's mails (web fonts do not
  // load in mail apps). The header band is ALWAYS dark with the light wordmark, so the logo reads in light, dark and forced-dark clients alike.
  // Contrast (WCAG 2.x, computed): light mode button #ffffff on #2457c5 = 6.5:1; dark mode button #1c1b18 on #7fa6f0 = 7.1:1 (AA needs 4.5);
  // secondary button text #1c1b18 on #ffffff = 17.2:1 light, #f0eee8 on #1c1b18 = 14.8:1 dark; muted #625f55 on #ffffff = 6.2:1, #aaa698 on #1c1b18 = 6.5:1.
  // Links carry the class `lnk` and the dark-mode link rule only touches `.lnk`; buttons are `.btn1`/`.btn2` and set their own text colour inline (light) and with !important in the dark rule (an inline !important would beat the dark rule), and no rule touches `a` itself, so the link rule cannot recolour a button. A transactional mail (the booker asked for it by
  // booking), so there is no unsubscribe link; the footer says why they got it.
  const F = "-apple-system,'Segoe UI','Roboto','Helvetica','Arial',sans-serif";
  const p = `margin:0 0 14px;font-size:16px;line-height:1.55`;
  const story = ["In my last role I was a COO for several years. Before that I worked in the BI industry for over 10 years, so I believe in BI. As COO I had a solid BI system with a specialist team behind it, and it covered many of my needs.",
    "But I still had to chase numbers: the customer satisfaction score and the NPS, bug counts, time to hire, employee satisfaction and attrition. Some of them, like compensation and quota attainment targets, are confidential, which is why they were never in the BI system.",
    "So I asked, waited, reminded and copied the answer into a slide. A month later I did it again. That is why I built Ziffr: it takes care of the numbers I used to chase. I am looking forward to our conversation."]
    .map((s, i, a) => `<p class="ink" style="margin:0 0 ${i === a.length - 1 ? 0 : 12}px;font-size:16px;line-height:1.55;color:#1c1b18">${s}</p>`).join("\n");
  const btn1 = join ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 6px;border-collapse:separate"><tr><td class="b1" align="center" bgcolor="#2457c5" style="background-color:#2457c5;border-radius:8px"><a class="btn1" href="${esc(join)}" style="display:inline-block;padding:14px 28px;font:600 16px/1.2 ${F};color:#ffffff;text-decoration:none;border-radius:8px">Join the call</a></td></tr></table>` : `<p class="ink" style="${p};margin-top:14px;color:#1c1b18">How to join: the link is in the confirmation mail from Calendly.</p>`;
  const lnk = (u: string, t: string): string => `<a class="lnk" href="${esc(u)}" style="color:#2457c5;text-decoration:underline">${t}</a>`;
  const links = [resched ? lnk(resched, "change the time") : "", cancel ? lnk(cancel, "cancel") : ""].filter(Boolean).join(" or ");
  const other = links ? `Need another time? You can ${links}.` : "Need another time? Use the link in the confirmation mail from Calendly.";
  const btn2 = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;border-collapse:separate"><tr><td class="b2" align="center" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #8a8679;border-radius:8px"><a class="btn2" href="${DEMO_URL}" style="display:inline-block;padding:12px 24px;font:600 16px/1.2 ${F};color:#1c1b18;text-decoration:none;border-radius:8px">Try the demo</a></td></tr></table>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Your call with Ziffr</title>
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){.bg{background-color:#131210 !important}.card{background-color:#1c1b18 !important}.inner{background-color:#262521 !important;border-color:#34322b !important}.ink{color:#f0eee8 !important}.muted{color:#aaa698 !important}.rule{border-color:#34322b !important}.bar{border-color:#7fa6f0 !important}.lnk{color:#7fa6f0 !important}
.b1{background-color:#7fa6f0 !important}.btn1{color:#1c1b18 !important}.b2{background-color:#1c1b18 !important;border-color:#8a8679 !important}.btn2{color:#f0eee8 !important}}
@media (max-width:480px){.pad{padding-left:20px !important;padding-right:20px !important}}</style></head>
<body class="bg" style="margin:0;padding:0;background-color:#f4f3ef"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background-color:#f4f3ef"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-radius:12px;overflow:hidden;font-family:${F}">
<tr><td bgcolor="#1c1b18" style="background-color:#1c1b18;padding:14px 28px" class="pad"><img src="cid:${LOGO_CID}" width="120" height="52" alt="Ziffr" style="display:block;border:0;width:120px;height:52px;font:600 22px/52px ${F};color:#f0eee8"></td></tr>
<tr><td class="card pad" bgcolor="#ffffff" style="background-color:#ffffff;padding:28px 28px 8px">
<p class="ink" style="${p};color:#1c1b18">${esc(hello)}</p>
<p class="ink" style="${p};color:#1c1b18">Thank you for booking a call. I am Stefan, the founder of Ziffr.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 24px"><tr><td class="inner" bgcolor="#f4f3ef" style="background-color:#f4f3ef;border:1px solid #e3e1d9;border-radius:12px;padding:20px 22px">
<p class="muted" style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:#625f55">When</p>
<p class="ink" style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:#1c1b18">${esc(w.day)}, ${esc(w.time)}</p>
<p class="muted" style="margin:4px 0 0;font-size:14px;line-height:1.4;color:#625f55">${esc(w.long)}</p>
${btn1}
<p class="muted" style="margin:12px 0 0;font-size:14px;line-height:1.5;color:#625f55">${other}</p>
</td></tr></table>
<p class="muted" style="margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:#625f55">A short note from me</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td class="bar" style="border-left:3px solid #2457c5;padding:2px 0 2px 16px">
${story}
<p class="ink" style="margin:14px 0 0;font-size:16px;line-height:1.55;font-weight:600;color:#1c1b18">Stefan, Founder of Ziffr</p>
</td></tr></table>
<p class="ink" style="${p};color:#1c1b18"><strong>What we will talk about.</strong> The numbers you want to keep track of, and whether Ziffr fits. You do not need to prepare anything.</p>
<p class="ink" style="${p};color:#1c1b18">The calendar file is attached: open it to put the call in your calendar.</p>
<p class="ink" style="margin:0 0 12px;font-size:16px;line-height:1.55;color:#1c1b18">Until then, feel free to play with the demo.</p>
${btn2}
</td></tr>
<tr><td class="card pad rule" bgcolor="#ffffff" style="background-color:#ffffff;padding:20px 28px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="rule muted" style="border-top:1px solid #e3e1d9;padding-top:16px;font-size:12px;line-height:1.6;color:#625f55">Ziffr &middot; <a class="lnk" href="https://ziffr.net" style="color:#2457c5;text-decoration:underline">ziffr.net</a><br>You are getting this because you booked a call at ziffr.net.</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: bookingSubject(b), text, html, ics: bookingIcs(b, nowMs) };
}
