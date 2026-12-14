import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { bookingIcs, foldLine, logoAttachment, renderBookingMail, type Booking } from "../src/booking-mail.ts";
import { createCalendlyPoller, loadCalendlySettings, type BookingMail, type BookingTransport } from "../src/calendly-notify.ts";

const T = 1_800_000_000_000, MIN = 60_000, H = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const cfg = { token: "tok-secret", pollMs: 60_000, eventName: "Ziffr intro call", maxPerHour: 20, from: "hello@ziffr.net" };
const EV = "https://api.calendly.com/scheduled_events/";

interface Inv { uri: string; email: string; name: string; status?: string; created_at: string; timezone?: string }
interface Ev { uuid: string; name?: string; status?: string; invitees: Inv[] }
function world(events: Ev[]) {
  const calls: string[] = []; let status = 200;
  const fetchFn = (async (url: string) => {
    calls.push(url);
    if (status !== 200) return new Response("{}", { status });
    if (url.endsWith("/users/me")) return Response.json({ resource: { uri: "https://api.calendly.com/users/U1", current_organization: "https://api.calendly.com/organizations/O1" } });
    if (url.includes("/invitees")) {
      const e = events.find((x) => url.includes(x.uuid))!;
      return Response.json({ collection: e.invitees.map((i) => ({ status: "active", timezone: "Europe/Berlin", reschedule_url: "https://calendly.com/reschedulings/r1", cancel_url: "https://calendly.com/cancellations/c1", ...i })), pagination: { next_page: null } });
    }
    return Response.json({ collection: events.map((e) => ({ uri: EV + e.uuid, name: e.name ?? "Ziffr intro call", status: e.status ?? "active", start_time: iso(T + 2 * H), end_time: iso(T + 2 * H + 30 * MIN), event_type: "x", location: { type: "google_conference", join_url: "https://meet.google.com/abc-defg-hij" } })), pagination: { next_page: null } });
  }) as unknown as typeof fetch;
  return { fetchFn, calls, setStatus: (s: number) => { status = s; } };
}
function transport(fail = 0): BookingTransport & { sent: BookingMail[] } {
  const sent: BookingMail[] = []; let f = fail;
  return { sent, async sendMail(m) { if (f-- > 0) throw new Error("smtp"); sent.push(m); } };
}
const inv = (id: string, createdMs: number, extra: Partial<Inv> = {}): Inv => ({ uri: `https://api.calendly.com/scheduled_events/e/invitees/${id}`, email: `${id}@acme.example`, name: "Ada Lovelace", created_at: iso(createdMs), ...extra });

describe("the booking mail", () => {
  it("is off without a token", () => { expect(loadCalendlySettings({})).toBeNull(); expect(loadCalendlySettings({ CALENDLY_POLL_SECONDS: "5", CALENDLY_TOKEN: "t" })!.pollMs).toBe(60_000); });
  it("reads the booking sender and reply address from the environment", () => {
    const d = loadCalendlySettings({ CALENDLY_TOKEN: "t" })!;
    expect([d.from, d.fromName, d.replyTo]).toEqual(["hello@ziffr.net", undefined, undefined]);
    expect(loadCalendlySettings({ CALENDLY_TOKEN: "t", AGENT_DIGEST_TO: "own@example.org" })!.replyTo).toBe("own@example.org");
    expect(loadCalendlySettings({ CALENDLY_TOKEN: "t", AGENT_DIGEST_TO: "own@example.org", BOOKING_REPLY_TO: "r@example.org" })!.replyTo).toBe("r@example.org");
    expect(() => loadCalendlySettings({ CALENDLY_TOKEN: "t", BOOKING_MAIL_FROM: "x@example.org" })).toThrow(/ziffr\.net/);
    expect(() => loadCalendlySettings({ CALENDLY_TOKEN: "t", BOOKING_REPLY_TO: "a, b@example.org" })).toThrow(/BOOKING_REPLY_TO/);
  });
  it("sends the booking mail as Stefan at Ziffr with a Reply-To", async () => {
    const db = openDb(":memory:"), t = transport();
    const c = { ...cfg, replyTo: "own@example.org" };
    await createCalendlyPoller(db, t, c, world([]).fetchFn).tick(T);
    const w = world([{ uuid: "e2bbbbbb", invitees: [inv("new", T + MIN)] }]);
    await createCalendlyPoller(db, t, c, w.fetchFn).tick(T + 2 * MIN);
    expect(t.sent[0].from).toEqual({ name: "Stefan at Ziffr", address: "hello@ziffr.net" });
    expect(t.sent[0].replyTo).toBe("own@example.org");
  });
  it("never mails bookings made before the first run, mails a new one once, also after a restart", async () => {
    const db = openDb(":memory:"), t = transport(), w = world([{ uuid: "e1aaaaaa", invitees: [inv("old", T - H)] }]);
    expect((await createCalendlyPoller(db, t, cfg, w.fetchFn).tick(T)).sent).toBe(0);
    const w2 = world([{ uuid: "e1aaaaaa", invitees: [inv("old", T - H)] }, { uuid: "e2bbbbbb", invitees: [inv("new", T + MIN)] }]);
    const p = createCalendlyPoller(db, t, cfg, w2.fetchFn);
    expect((await p.tick(T + 2 * MIN)).sent).toBe(1);
    expect((await p.tick(T + 4 * MIN)).sent).toBe(0);
    expect((await createCalendlyPoller(db, t, cfg, w2.fetchFn).tick(T + 6 * MIN)).sent).toBe(0); // restart
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0].to).toBe("new@acme.example");
    expect(t.sent[0].attachments.map((a) => a.filename)).toEqual(["ziffr-logo.png", "invite.ics"]); expect(t.sent[0].attachments[0].cid).toBe("ziffr-logo");
    expect(JSON.stringify(db.prepare("SELECT * FROM bookings").all())).not.toMatch(/acme|Ada/);
  });
  it("waits for its next due time", async () => {
    const db = openDb(":memory:"), w = world([]), p = createCalendlyPoller(db, transport(), cfg, w.fetchFn);
    await p.tick(T); const n = w.calls.length; expect((await p.tick(T + 10_000)).ran).toBe(false); expect(w.calls.length).toBe(n);
  });
  it("ignores canceled events, canceled invitees and other event types", async () => {
    const db = openDb(":memory:"), t = transport();
    await createCalendlyPoller(db, t, cfg, world([]).fetchFn).tick(T);
    const w = world([{ uuid: "cccccccc", status: "canceled", invitees: [inv("a", T + MIN)] }, { uuid: "dddddddd", name: "Coffee chat", invitees: [inv("b", T + MIN)] }, { uuid: "eeeeeeee", invitees: [inv("c", T + MIN, { status: "canceled" })] }]);
    expect((await createCalendlyPoller(db, t, cfg, w.fetchFn).tick(T + 2 * MIN)).sent).toBe(0);
    expect(w.calls.some((u) => u.includes("dddddddd/invitees"))).toBe(false);
  });
  it("keeps to the hourly limit and releases a failed send for retry", async () => {
    const db = openDb(":memory:"), t = transport(1);
    await createCalendlyPoller(db, t, { ...cfg, maxPerHour: 2 }, world([]).fetchFn).tick(T);
    const w = world([{ uuid: "aaaaaaa1", invitees: [inv("a", T + MIN)] }, { uuid: "aaaaaaa2", invitees: [inv("b", T + MIN)] }, { uuid: "aaaaaaa3", invitees: [inv("c", T + MIN)] }]);
    const p = createCalendlyPoller(db, t, { ...cfg, maxPerHour: 2 }, w.fetchFn);
    const r1 = await p.tick(T + 2 * MIN); expect(r1.failed).toBe(true); expect(r1.sent).toBe(0);
    const r2 = await p.tick(T + 30 * MIN); expect(r2.failed).toBe(false);
    expect(t.sent.length + r2.skipped).toBe(3); expect(t.sent.length).toBe(2);
  });
  it("sends at most 2 mails per address in 24 hours, keeping only a hash of the address", async () => {
    const db = openDb(":memory:"), t = transport();
    await createCalendlyPoller(db, t, cfg, world([]).fetchFn).tick(T);
    const same = "victim@acme.example";
    const w = world([1, 2, 3].map((n) => ({ uuid: `bbbbbbb${n}`, invitees: [inv(`x${n}`, T + MIN, { email: same })] })));
    const r = await createCalendlyPoller(db, t, cfg, w.fetchFn).tick(T + 2 * MIN);
    expect(t.sent).toHaveLength(2); expect(r.skipped).toBe(1);
    const rows = db.prepare("SELECT to_hash FROM bookings WHERE to_hash IS NOT NULL").all() as Array<{ to_hash: string }>;
    expect(rows.length).toBe(2);
    expect(JSON.stringify(rows)).not.toContain("victim");
  });
  it("greets only with a plain first name, never a link", () => {
    const html = (name: string): string => renderBookingMail({ eventUuid: "u", startIso: iso(T), endIso: iso(T + 30 * MIN), name, timezone: "Europe/Berlin", joinUrl: null, rescheduleUrl: null, cancelUrl: null }, T).text;
    expect(html("Anna Muster")).toContain("Hi Anna,");
    expect(html("https://evil.example/pay now")).toContain("Hi,\n");
    expect(html("Zoë-Marie O'Neil")).toContain("Hi Zoë-Marie,");
  });
  it("logs a rejected token once an hour, without the token, and keeps going slowly", async () => {
    const db = openDb(":memory:"), logs: string[] = [], w = world([]); w.setStatus(401);
    const p = createCalendlyPoller(db, transport(), cfg, w.fetchFn, (m) => logs.push(m));
    await p.tick(T); await p.tick(T + 15 * MIN); await p.tick(T + 30 * MIN);
    expect(logs).toEqual(["Calendly token rejected"]);
    await p.tick(T + 61 * MIN); expect(logs).toHaveLength(2);
    expect(logs.join()).not.toContain("tok-secret");
  });
  it("backs off on other errors and never throws", async () => {
    const db = openDb(":memory:"), w = world([]); w.setStatus(500);
    const p = createCalendlyPoller(db, transport(), cfg, w.fetchFn, () => {});
    expect((await p.tick(T)).failed).toBe(true); expect((await p.tick(T + 60_000)).ran).toBe(false);
  });
});

const B: Booking = { eventUuid: "abc-123", startIso: "2026-12-15T13:30:00Z", endIso: "2026-12-15T14:00:00Z", name: "<script>alert(1)</script>\nBcc: x@evil.example", timezone: "Europe/Berlin", joinUrl: "https://meet.google.com/abc", rescheduleUrl: "https://calendly.com/reschedulings/r1?a=1&b=2", cancelUrl: null };
describe("the mail text and calendar file", () => {
  it("has a subject in the invitee's time zone without line breaks", () => {
    const m = renderBookingMail(B, T);
    expect(m.subject).toBe("Your call with Ziffr: Tuesday 15 December, 14:30 CET");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
  it("never puts a hostile name into the mail and has no images or scripts", () => {
    const m = renderBookingMail(B, T);
    expect(m.html).not.toContain("<script>"); expect(m.html).not.toContain("&lt;script&gt;"); expect(m.html).toContain("Hi,");
    expect(m.html).not.toMatch(/<script/i); expect(m.html.match(/<img[^>]*>/g)).toHaveLength(1); expect(m.html.match(/src="[^"]*"/g)).toEqual(['src="cid:ziffr-logo"']);
    expect(m.text).not.toMatch(/\nBcc:/); expect(m.text).toContain("https://meet.google.com/abc");
    expect(m.html).toContain("a=1&amp;b=2");
    expect(renderBookingMail({ ...B, joinUrl: "javascript:alert(1)" }, T).html).not.toContain("javascript:");
  });
  it("carries the logo as a cid attachment with alt text, no remote resources, and a button colour no link rule can change", () => {
    const m = renderBookingMail(B, T), a = logoAttachment();
    expect(m.html).toMatch(/<img src="cid:ziffr-logo" width="120" height="52" alt="Ziffr"/);
    expect(a.cid).toBe("ziffr-logo"); expect(a.contentType).toBe("image/png"); expect(a.content.length).toBeLessThan(15_000); expect(a.content.subarray(1, 4).toString()).toBe("PNG");
    expect(m.html).not.toMatch(/url\(|@import|<link/i);
    expect(m.html).toContain("color:#ffffff;text-decoration:none"); expect(m.html).toContain(".btn1{color:#1c1b18 !important}"); expect(m.html).toContain(".btn2{color:#f0eee8 !important}");
    expect(m.html).not.toMatch(/[;}{]a\{/); expect(m.html).toContain(".lnk{color:#7fa6f0 !important}");
    expect(m.html).toContain("You are getting this because you booked a call at ziffr.net"); expect(m.html).toContain("Stefan, Founder of Ziffr"); expect(m.html).toContain("Try the demo");
  });
  it("makes a PUBLISH calendar file with a stable UID, UTC times and folded lines", () => {
    const ics = bookingIcs({ ...B, joinUrl: "https://meet.google.com/" + "x".repeat(120) }, T);
    expect(ics).toContain("METHOD:PUBLISH"); expect(ics).not.toContain("METHOD:REQUEST");
    expect(ics).toContain("UID:abc-123@ziffr.net"); expect(ics).toContain("DTSTART:20261215T133000Z"); expect(ics).toContain("DTEND:20261215T140000Z");
    expect(ics).toContain("SUMMARY:Ziffr intro call"); expect(ics).not.toMatch(/Ada|script/);
    for (const l of ics.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(foldLine("é".repeat(60)).split("\r\n ").join("")).toBe("é".repeat(60));
    expect(bookingIcs(B, T)).toContain("A short call about the numbers you want to keep track of.");
  });
});

describe("what the container runs", () => {
  it("loads the notifier's modules under Node's strip-only TypeScript mode (no parameter properties, enums or namespaces)", () => {
    for (const f of ["calendly-notify", "booking-mail", "lead-notify", "spend", "lead-digest"]) {
      const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `await import(${JSON.stringify(new URL(`../src/${f}.ts`, import.meta.url).href)})`], { encoding: "utf8" });
      expect(r.stderr, f).not.toContain("ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX");
      expect(r.status, `${f}: ${r.stderr}`).toBe(0);
    }
  });
});
