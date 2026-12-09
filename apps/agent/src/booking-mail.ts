// The friendly confirmation mail for a booked Ziffr intro call (spec 0099, "Booking mail"): subject, plain text, HTML in Ziffr's look and the
// calendar file (invite.ics). Pure functions. Everything the invitee wrote (the name) is escaped for HTML and cut to one line for the text and
// the subject; times come from the Calendly API and are shown in the invitee's own time zone. No images, no tracking, inline styles only.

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
  const p = "margin:0 0 16px;font-size:16px;line-height:1.55";
  const btn = join ? `<p style="margin:8px 0 24px"><a class="btn" href="${esc(join)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:8px">Join the call</a></p>` : "";
  const links = [resched ? `<a href="${esc(resched)}" style="color:#2563eb">change the time</a>` : "", cancel ? `<a href="${esc(cancel)}" style="color:#2563eb">cancel</a>` : ""].filter(Boolean).join(" or ");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<style>@media (prefers-color-scheme: dark){.bg{background:#0f1115 !important}.card{background:#1a1d24 !important;color:#f3f4f6 !important}.muted{color:#9ca3af !important}.rule{border-color:#2d313a !important}a{color:#8ab4ff !important}.btn{background:#3b82f6 !important}}</style></head>
<body style="margin:0;padding:0" class="bg"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:#f4f5f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:560px;background:#ffffff;color:#111827;border-radius:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"><tr><td style="padding:28px 28px 24px">
<p style="margin:0 0 20px;font-size:22px;font-weight:700;letter-spacing:-0.3px">Ziffr</p>
<p style="${p}">${esc(hello)}</p>
<p style="${p}">Thank you for booking a call. I am Stefan, the founder of Ziffr.</p>
<p style="${p}">In my last role I was a COO for several years. Before that I worked in the BI industry for over 10 years, so I believe in BI. As COO I had a solid BI system with a specialist team behind it, and it covered many of my needs. But I still had to chase numbers: the customer satisfaction score and the NPS, bug counts, time to hire, employee satisfaction and attrition. Some of them, like compensation and quota attainment targets, are confidential, which is why they were never in the BI system.</p>
<p style="${p}">So I asked, waited, reminded and copied the answer into a slide. A month later I did it again. That is why I built Ziffr: it takes care of the numbers I used to chase. I am looking forward to our conversation.</p>
<p style="margin:0 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.5px;color:#6b7280" class="muted">When</p>
<p style="margin:0 0 16px;font-size:18px;font-weight:600;line-height:1.4">${esc(w.day)}, ${esc(w.time)}<br><span style="font-size:14px;font-weight:400;color:#6b7280" class="muted">${esc(w.long)}</span></p>
${btn}${!join ? `<p style="${p}">How to join: the link is in the confirmation mail from Calendly.</p>` : ""}
<p style="${p}">We will talk about the numbers you want to keep track of, and whether Ziffr fits. You do not need to prepare anything.</p>
<p style="${p}">The calendar file is attached: open it to put the call in your calendar.</p>
<p style="${p}">Until then, feel free to <a href="${DEMO_URL}" style="color:#2563eb">play with the demo</a>.</p>
<p style="${p}">${links ? `Need another time? You can ${links}.` : "Need another time? Use the link in the confirmation mail from Calendly."}</p>
<p style="margin:24px 0 0;font-size:16px;line-height:1.55">See you soon,<br>Stefan<br><span style="font-size:14px;color:#6b7280" class="muted">Founder of Ziffr</span></p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject: bookingSubject(b), text, html, ics: bookingIcs(b, nowMs) };
}
