// Replies as people send them (spec 0064; GLOSSARY: Prompt, Number Style): a raw message through the mail parser, the
// cleaning of what was written now and the reply reader, for a weekly Metric in euros, without a database.
import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { readAnswer } from "./numbers";
import { newText, stripHtml } from "./reply-cleaning";
import { readReply, type ReplyFigure } from "./reply-reader";

const figure: ReplyFigure = { name: "Money saved", period: "week", promptPeriod: "2026-11-30", value: null, rule: "overwrite" };
const read = (text: string, style: "1,234.5" | "1.234,5" = "1,234.5") =>
  readReply(text, { style, today: "2026-12-03", yearStart: 1, languages: ["en", "de"], email: true, senderName: "Anna Berg", figures: [figure] });
const valueOf = (text: string, style?: "1,234.5" | "1.234,5") => {
  const r = read(text, style);
  return r.kind === "values" && r.values.length === 1 ? r.values[0].value : r.kind === "values" ? "unread" : r.kind;
};

const QUOTED_EN = "\r\n\r\nOn Thu, 3 Dec 2026 at 12:00, Ziffr <r@x.test> wrote:\r\n> How much money did you save?\r\n";
const QUOTED_DE = "\r\n\r\nAm Do., 3. Dez. 2026 um 12:00 schrieb Ziffr <r@x.test>:\r\n> Wie viel Geld gespart?\r\n";
const message = (headers: string, body: string) => `From: a@x.test\r\nTo: r@x.test\r\nSubject: Re: x\r\nMessage-ID: <a@b>\r\n${headers}\r\n\r\n${body}`;
const PLAIN = "Content-Type: text/plain; charset=utf-8";

async function written(raw: string): Promise<string> {
  const email = await PostalMime.parse(raw);
  return newText(email.text ?? stripHtml(email.html ?? ""));
}

describe("a number as a person writes it", () => {
  it.each([
    ["2000", 2000], ["2,000", 2000], ["2000 €", 2000], ["€2000", 2000], ["2000€", 2000], ["12.5", 12.5], ["2k", 2000],
    ["about 2000", 2000], ["ca. 2000", 2000], ["2000 EUR", 2000], ["2000 Euro", 2000], ["Hi,\n\n2000\n\nSent from my iPhone", 2000],
    ["2000\n\nVon meinem iPhone gesendet", 2000],
  ])("%j is %s", (text, value) => expect(valueOf(text)).toBe(value));
  it("reads 2.000 as thousands in German, and asks back in English instead of taking it as 2", () => {
    expect(valueOf("2.000", "1.234,5")).toBe(2000);
    expect(valueOf("2.000")).toBe("not_read");
    expect(valueOf("2.5")).toBe(2.5);
  });
  it("still asks about a year beside words that are near today's", () => {
    expect(read("2026 saved")).toMatchObject({ kind: "not_read" });
  });
  // The far-year rule is for a Metric shorter than a year and known filler only; any other word, a sign or a question mark asks back.
  it.each([
    "on leave until 2028", "2020 report later", "back in 2019, sorry", "not 2000", "2030?", "see 2020 report", "-2000", "−2020","about 2000 maybe",
  ])("asks back for %j", (text) => {
    for (const period of ["week", "month"] as const) expect(readAnswer(text, { style: "1,234.5", today: "2026-12-03", period, yearStart: 1, promptPeriod: "2026-11-30" }).ok).toBe(false);
  });
  it.each(["figures for 2020", "2000 EUR", "about 2000", "Hi, 2000"])("asks back on a yearly Metric for %j", (text) => {
    expect(readAnswer(text, { style: "1,234.5", today: "2026-12-03", period: "year", yearStart: 1, promptPeriod: "2026-01-01" }).ok).toBe(false);
  });
  const answer = (text: string, period: "day" | "week" | "month" | "quarter" | "year", today = "2026-12-03") =>
    readAnswer(text, { style: "1,234.5", today, period, yearStart: 1, promptPeriod: { day: "2026-12-02", week: "2026-11-30", month: "2026-11-01", quarter: "2026-07-01", year: "2026-01-01" }[period] });
  it.each(["day", "week", "month"] as const)("takes a far year beside filler on a %s Metric", (period) => {
    expect(answer("about 2000", period)).toMatchObject({ ok: true, value: 2000 });
  });
  it.each(["quarter", "year"] as const)("asks back for a far year beside filler on a %s Metric", (period) => {
    expect(answer("about 2000", period).ok).toBe(false);
  });
  it("is a year when it is this year's or a neighbour's, and a value when it is two or more away, in both directions", () => {
    for (const near of ["2025", "2026", "2027"]) expect(answer(`about ${near}`, "week").ok).toBe(false);
    for (const far of ["2024", "2028"]) expect(answer(`about ${far}`, "week")).toMatchObject({ ok: true, value: Number(far) });
  });
  it.each(["about", "ca.", "approx", "approximately", "around", "circa", "ungefähr", "etwa", "rund", "zirka", "EUR", "euro", "euros", "USD", "CHF", "GBP", "dollars", "pounds", "€", "$", "£", "~"])("takes filler %s", (word) => {
    expect(answer(`${word} 2000`, "week")).toMatchObject({ ok: true, value: 2000 });
    expect(answer(`2000 ${word}`, "week")).toMatchObject({ ok: true, value: 2000 });
  });
  it("asks back when another number stands beside the far year, or a line says more", () => {
    expect(answer("about 2000 and 1500 EUR", "week").ok).toBe(false);
    expect(answer("about 2000\nuntil Friday", "week").ok).toBe(false);
    expect(answer("until Friday\nabout 2000", "week").ok).toBe(false);
  });
  it("asks back for a sign right before the year, spaced or not, and not for a dash earlier in a greeting", () => {
    for (const sign of ["-", "−", "+", "- ", "− "]) expect(answer(`${sign}2000`, "week").ok).toBe(false);
    expect(answer("Hallo Anna-Lena,\n2000", "week")).toMatchObject({ ok: true, value: 2000 });
  });
  it.each(["about 2000", "2000 EUR", "Hi, 2000", "2000\n\nSent from my iPhone", "about 2000."])("reads %j as 2000 on a monthly Metric", (text) => {
    expect(readAnswer(text, { style: "1,234.5", today: "2026-12-03", period: "month", yearStart: 1, promptPeriod: "2026-11-01" })).toMatchObject({ ok: true, value: 2000 });
  });
  it("asks back, in words, when there is no number to read", () => {
    expect(read("two thousand")).toMatchObject({ kind: "not_read", reading: { reason: "no_number" } });
    expect(read("2000eur")).toMatchObject({ kind: "not_read", reading: { reason: "no_number" } });
  });
});

describe("a number in a mail", () => {
  const cases: [string, string, string][] = [
    ["plain with an English quote", message(PLAIN, `2000${QUOTED_EN}`), "2000"],
    ["plain with a German quote", message(PLAIN, `2000${QUOTED_DE}`), "2000"],
    ["a mobile signature", message(PLAIN, `2000\r\n\r\nSent from my iPhone${QUOTED_EN}`), "2000\n\nSent from my iPhone"],
    ["a German mobile signature", message(PLAIN, `2000\r\n\r\nVon meinem iPhone gesendet${QUOTED_DE}`), "2000\n\nVon meinem iPhone gesendet"],
    ["HTML only", message("Content-Type: text/html; charset=utf-8", `<div dir="ltr">2000</div><br><div class="gmail_quote"><div class="gmail_attr">On Thu, 3 Dec 2026 at 12:00, Ziffr &lt;r@x.test&gt; wrote:<br></div><blockquote>How much?</blockquote></div>`), "2000"],
    ["text and HTML", message("Content-Type: multipart/alternative; boundary=BB", `--BB\r\n${PLAIN}\r\n\r\n2000${QUOTED_EN}\r\n--BB\r\nContent-Type: text/html\r\n\r\n<div>2000</div><blockquote>q</blockquote>\r\n--BB--\r\n`), "2000"],
    ["quoted-printable with the euro sign", message(`${PLAIN}\r\nContent-Transfer-Encoding: quoted-printable`, `2000 =E2=82=AC${QUOTED_EN}`), "2000 €"],
  ];
  it.each(cases)("%s", async (_name, raw, text) => {
    expect(await written(raw)).toBe(text);
    expect(valueOf(text)).toBe(2000);
  });
});
