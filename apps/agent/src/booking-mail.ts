// The friendly confirmation mail for a booked Ziffr intro call (spec 0099, "Booking mail"): subject, plain text, HTML in Ziffr's look and the
// calendar file (invite.ics). Pure functions. Everything the invitee wrote (the name) is escaped for HTML and cut to one line for the text and
// the subject; times come from the Calendly API and are shown in the invitee's own time zone. The only picture is the logo, attached inside the mail (cid, never fetched from a server); no tracking, inline styles only.
import { ACCENT, CARD, FONT, GROUND, INK, MUTED, RADIUS, RULE, esc, mailPage } from "./mail-layout.ts";

/** What the mail needs about one booking; no more than this ever leaves the Calendly reader. */
export interface Booking { eventUuid: string; startIso: string; endIso: string; name: string; timezone: string; joinUrl: string | null; rescheduleUrl: string | null; cancelUrl: string | null }

/** One line: control characters (also line breaks) become spaces, cut to `max` characters. */
const oneLineText = (s: string, max: number): string => String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Only an https address, else null (a link in a mail is never made from anything else). */
const httpsUrl = (u: string | null | undefined): string | null => {
  try { const x = new URL(String(u)); return x.protocol === "https:" && String(u).length <= 600 ? x.toString() : null; } catch { return null; }
};
/** The time zone name if the runtime knows it, else UTC. */
function safeZone(tz: string): string {
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz }); return tz; } catch { return "UTC"; }
}

/** "Tuesday, 15 December 2026, 14:30" and the zone, short ("CET") and long ("Central European Standard Time"), for an instant in a zone. */
function whenIn(startIso: string, tz: string): { day: string; time: string; short: string; long: string } {
  const d = new Date(startIso), timeZone = safeZone(tz);
  const f = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat("en-GB", { timeZone, ...o }).format(d);
  const zone = (style: "short" | "long"): string => oneLineText(new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: style }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? timeZone, 60);
  return { day: oneLineText(f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), 60), time: f({ hour: "2-digit", minute: "2-digit", hour12: false }), short: zone("short"), long: zone("long") };
}

/** The subject: "Your call with Ziffr: Tuesday, 15 December, 14:30 CET". Built from formatter output only, so no visitor text and no line break can enter. */
function bookingSubject(b: Booking): string {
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
function greetingName(name: string): string {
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
  // In Ziffr's one layout (mail-layout.ts). Links carry the class `lnk` and the dark-mode link rule only touches `.lnk`;
  // buttons are `.btn1`/`.btn2` and set their own text colour inline (light) and with !important in the dark rule, so the
  // link rule cannot recolour a button. A transactional mail (the booker asked for it by booking), so there is no
  // unsubscribe link; the footer says why they got it.
  const F = FONT;
  const p = `margin:0 0 14px;font-size:16px;line-height:1.55`;
  const story = ["In my last role I was a COO for several years. Before that I worked in the BI industry for over 10 years, so I believe in BI. As COO I had a solid BI system with a specialist team behind it, and it covered many of my needs.",
    "But I still had to chase numbers: the customer satisfaction score and the NPS, bug counts, time to hire, employee satisfaction and attrition. Some of them, like compensation and quota attainment targets, are confidential, which is why they were never in the BI system.",
    "So I asked, waited, reminded and copied the answer into a slide. A month later I did it again. That is why I built Ziffr: it takes care of the numbers I used to chase. I am looking forward to our conversation."]
    .map((s, i, a) => `<p class="ink" style="margin:0 0 ${i === a.length - 1 ? 0 : 12}px;font-size:16px;line-height:1.55;color:${INK}">${s}</p>`).join("\n");
  const btn1 = join ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 6px;border-collapse:separate"><tr><td class="b1" align="center" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:${RADIUS.control}px"><a class="btn1" href="${esc(join)}" style="display:inline-block;padding:14px 28px;font:600 16px/1.2 ${F};color:${CARD};text-decoration:none;border-radius:${RADIUS.control}px">Join the call</a></td></tr></table>` : `<p class="ink" style="${p};margin-top:14px;color:${INK}">How to join: the link is in the confirmation mail from Calendly.</p>`;
  const lnk = (u: string, t: string): string => `<a class="lnk" href="${esc(u)}" style="color:${ACCENT};text-decoration:underline">${t}</a>`;
  const links = [resched ? lnk(resched, "change the time") : "", cancel ? lnk(cancel, "cancel") : ""].filter(Boolean).join(" or ");
  const other = links ? `Need another time? You can ${links}.` : "Need another time? Use the link in the confirmation mail from Calendly.";
  const btn2 = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;border-collapse:separate"><tr><td class="b2" align="center" bgcolor="${CARD}" style="background-color:${CARD};border:1px solid #8a8679;border-radius:${RADIUS.control}px"><a class="btn2" href="${DEMO_URL}" style="display:inline-block;padding:12px 24px;font:600 16px/1.2 ${F};color:${INK};text-decoration:none;border-radius:${RADIUS.control}px">Try the demo</a></td></tr></table>`;
  const html = mailPage("Your call with Ziffr", "", `<p class="ink" style="${p};color:${INK}">${esc(hello)}</p>
<p class="ink" style="${p};color:${INK}">Thank you for booking a call. I am Stefan, the founder of Ziffr.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 24px"><tr><td class="inner" bgcolor="${GROUND}" style="background-color:${GROUND};border:1px solid ${RULE};border-radius:${RADIUS.card}px;padding:20px 22px">
<p class="muted" style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:${MUTED}">When</p>
<p class="ink" style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:${INK}">${esc(w.day)}, ${esc(w.time)}</p>
<p class="muted" style="margin:4px 0 0;font-size:14px;line-height:1.4;color:${MUTED}">${esc(w.long)}</p>
${btn1}
<p class="muted" style="margin:12px 0 0;font-size:14px;line-height:1.5;color:${MUTED}">${other}</p>
</td></tr></table>
<p class="muted" style="margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:${MUTED}">A short note from me</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td class="accent" style="border-left:3px solid ${ACCENT};padding:2px 0 2px 16px">
${story}
<p class="ink" style="margin:14px 0 0;font-size:16px;line-height:1.55;font-weight:600;color:${INK}">Stefan, Founder of Ziffr</p>
</td></tr></table>
<p class="ink" style="${p};color:${INK}"><strong>What we will talk about.</strong> The numbers you want to keep track of, and whether Ziffr fits. You do not need to prepare anything.</p>
<p class="ink" style="${p};color:${INK}">The calendar file is attached: open it to put the call in your calendar.</p>
<p class="ink" style="margin:0 0 12px;font-size:16px;line-height:1.55;color:${INK}">Until then, feel free to play with the demo.</p>
${btn2}
`,
    `Ziffr &middot; <a class="lnk" href="https://ziffr.net" style="color:${ACCENT};text-decoration:underline">ziffr.net</a><br>You are getting this because you booked a call at ziffr.net.`);
  return { subject: bookingSubject(b), text, html, ics: bookingIcs(b, nowMs) };
}
