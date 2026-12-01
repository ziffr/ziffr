// What is read of an email sent to a Quick add address (spec 0077, ticket #1554), on raw messages: forged addressing,
// forwards, automatic mail, quoted history, signatures and old mail.
import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { CAPTURE_PARSE, captureEmailAddress, readUnaskedMail, wordsOf } from "./mail-capture-read";

const DOMAIN = "in.ziffr.example.test";
const SECRET = "abcdefghijklmnopqrstuvwxyz234567";
const TO = captureEmailAddress(SECRET, DOMAIN);
const NOW = new Date("2026-12-01T12:00:00Z");

type Mail = { to?: string | null; from?: string; subject?: string; date?: string | null; id?: string | null; headers?: string[]; body?: string; type?: string };
const raw = (m: Mail = {}) => [
  `From: ${m.from ?? "Ann <ann@example.test>"}`, ...(m.to === null ? [] : [`To: ${m.to ?? TO}`]), `Subject: ${m.subject ?? "value"}`,
  ...(m.date === null ? [] : [`Date: ${m.date ?? "Tue, 01 Dec 2026 11:59:00 +0000"}`]), ...(m.id === null ? [] : [`Message-ID: ${m.id ?? "<one@mail.example.test>"}`]),
  ...(m.headers ?? []), `Content-Type: ${m.type ?? "text/plain; charset=utf-8"}`, "", m.body ?? "Calories 900",
].join("\r\n");
const read = async (m: Mail = {}) => readUnaskedMail(await PostalMime.parse(raw(m), CAPTURE_PARSE), DOMAIN, NOW);

describe("an email to a Quick add address", () => {
  it("is read: its secret, its words, and that it was sent there alone", async () => {
    expect(await read()).toMatchObject({ secret: SECRET, text: "Calories 900", addressed: true, automatic: false, forwarded: false, fresh: true });
    // A mail program that changes the case of the address changes nothing, and a display name with an "@" is no second address.
    expect(await read({ to: `"Ziffr" <${TO.toUpperCase()}>`, from: '"ann@work" <ann@example.test>' })).toMatchObject({ secret: SECRET, addressed: true });
  });
  it("is nothing to a message that names no such address of this domain", async () => {
    expect(await read({ to: "someone@example.test" })).toBeNull();
    expect(await read({ to: TO.replace(DOMAIN, "elsewhere.test") })).toBeNull();
    expect(await read({ to: `add+short@${DOMAIN}` })).toBeNull();
    expect(readUnaskedMail(await PostalMime.parse(raw()), "", NOW)).toBeNull();
  });
  it("counts as addressed only when the address is the one recipient in the one To header, with one sender", async () => {
    const not = [
      { to: `${TO}, bob@example.test` },
      { headers: ["Cc: bob@example.test"] },
      { headers: [`To: bob@example.test`] },
      // Only the envelope names it: the message was written to somebody else.
      { to: "bob@example.test", headers: [`Delivered-To: ${TO}`] },
      { to: "bob@example.test", headers: [`Cc: ${TO}`] },
      { headers: ["From: Eve <eve@example.test>"] },
      { from: "ann@example.test, eve@example.test" },
      // A second header written with space before its colon is one too.
      { headers: ["From : Eve <eve@example.test>"] },
      { headers: ["To : bob@example.test"] },
      { headers: ["To\t: bob@example.test"] },
      { headers: ["Cc : bob@example.test"] },
    ];
    for (const m of not) expect(await read(m), JSON.stringify(m)).toMatchObject({ addressed: false });
  });
  it("knows automatic mail", async () => {
    for (const headers of [["Auto-Submitted: auto-replied"], ["Precedence: bulk"], ["X-Autoreply: yes"], ["List-Id: <x.example.test>"], ["Return-Path: <>"], ["X-Failed-Recipients: a@example.test"]])
      expect(await read({ headers }), headers[0]).toMatchObject({ automatic: true });
    expect(await read({ from: "Mail Delivery <MAILER-DAEMON@example.test>" })).toMatchObject({ automatic: true });
    expect(await read({ type: 'multipart/report; boundary="b"', body: "--b\r\nContent-Type: text/plain\r\n\r\n5\r\n--b--" })).toMatchObject({ automatic: true });
    expect(await read({ headers: ["Auto-Submitted: no"] })).toMatchObject({ automatic: false });
  });
  it("knows a forwarded message", async () => {
    for (const m of [
      { subject: "Fwd: Calories 900" }, { subject: "WG: Zahlen" }, { subject: "[team] FW: numbers" }, { headers: ["Resent-From: bob@example.test"] },
      { body: "Calories 900\n\n---------- Forwarded message ---------\nFrom: Bob" }, { body: "Begin forwarded message:\n\nCalories 900" },
      { type: 'multipart/mixed; boundary="b"', body: "--b\r\nContent-Type: text/plain\r\n\r\n5\r\n--b\r\nContent-Type: message/rfc822\r\n\r\nSubject: x\r\n\r\nCalories 900\r\n--b--" },
    ]) expect(await read(m), JSON.stringify(m)).toMatchObject({ forwarded: true });
    expect(await read({ subject: "Fw 900" })).toMatchObject({ forwarded: false });
  });
  it("takes what was written, never the subject or what is quoted", async () => {
    const text = async (m: Mail) => (await read(m))!.text;
    expect(await text({ subject: "Calories 5000", body: "" })).toBe("");
    for (const quoted of [
      "> Calories 5000", "On Mon, 30 Nov 2026, Bob wrote:\nCalories 5000", "On Mon, 30 Nov 2026 at 10:00, Bob\n<bob@example.test> wrote:\nCalories 5000",
      "-----Original Message-----\nCalories 5000", "________________________________\nCalories 5000", "Von: Bob <bob@example.test>\nCalories 5000",
      "-- \nCalories 5000",
    ]) expect(await text({ body: `Calories 900\n\n${quoted}` }), quoted).toBe("Calories 900");
    for (const quoted of ['<blockquote type="cite">Calories 5000</blockquote>', '<div class="gmail_quote">Calories 5000</div>', '<div id="divRplyFwdMsg">Calories 5000</div>'])
      expect(await text({ type: "text/html; charset=utf-8", body: `<div>Calories 900</div>${quoted}` }), quoted).toBe("Calories 900");
  });
  it("cuts the address out of the words", async () => {
    expect((await read({ body: `Calories 900 ${TO}` }))!.text).toBe("Calories 900");
    expect((await read({ body: `Calories 900 ${SECRET.toUpperCase()}` }))!.text).toBe("Calories 900");
  });
  it("is fresh for a day, and carries marks only with a Message-ID and a date", async () => {
    expect(await read({ date: "Sun, 29 Nov 2026 11:00:00 +0000" })).toMatchObject({ fresh: false });
    expect(await read({ date: "Tue, 01 Dec 2026 15:00:00 +0000" })).toMatchObject({ fresh: false });
    expect(await read({ date: null })).toMatchObject({ fresh: false, marks: null });
    expect(await read({ id: null })).toMatchObject({ marks: null });
    const [a, b, c] = await Promise.all([read(), read({ id: "<two@mail.example.test>" }), read({ body: "Calories 901" })]);
    // A new Message-ID on the same date and words is still the same mail, and the reverse.
    expect(b!.marks![1]).toBe(a!.marks![1]);
    expect(b!.marks![0]).not.toBe(a!.marks![0]);
    expect(c!.marks![0]).toBe(a!.marks![0]);
  });
  it("leaves greetings and the signature out of the words", () => {
    expect(wordsOf("Hi Ziffr,\nCalories 900\nSteps 4000\nBest regards\nAnn Lee\n+1 555 0100", ["en"], "Ann Lee")).toBe("Calories 900\nSteps 4000");
    expect(wordsOf("Calories 900\n\nSent from my iPhone", ["en"], "Ann Lee")).toBe("Calories 900");
    expect(wordsOf("", ["en"])).toBe("");
  });
});
