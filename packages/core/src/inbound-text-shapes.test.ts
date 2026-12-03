// A plain "42" in the raw messages of the usual mail apps is read as the text "42" (the mail-to-text path of
// inbound-email.ts; GLOSSARY: Prompt, Delivery), and the facts kept for a refused reply carry no words.
import { describe, expect, it, vi } from "vitest";

vi.mock("./settings-in-effect", () => ({ settingsInEffect: async () => ({ ZIFFR_INBOUND_DOMAIN: "in.example.test" }) }));
import { parseInbound } from "./inbound-email";
import { replyFacts, replyFactsLine } from "./reply-facts";
import { newText, replyHtmlText } from "./reply-cleaning";
import { ziffrEmailHtml } from "./branded-email";

const TOKEN = "A".repeat(32);
const H = (extra: string) => `From: Ann <ann@example.com>\r\nTo: reply+${TOKEN}@in.example.test\r\nSubject: Re: Money saved\r\nMessage-ID: <a@b>\r\n${extra}`;
const QUOTE = ["Hi Ann,", "What was money saved (€) for this week 2026?", "Just reply with the number."];
const quoted = QUOTE.map((l) => `> ${l}`).join("\r\n");
const plain = QUOTE.join("\r\n");
const ATTRIB = "On Thu, Dec 3, 2026 at 9:00 AM Ziffr <x@y.z> wrote:";

const shapes: Record<string, string> = {
  plain: H("Content-Type: text/plain; charset=utf-8\r\n\r\n42\r\n"),
  "Gmail, attribution wrapped by the app": H(`Content-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n42\r\n\r\nOn Thu, Dec 3, 2026 at 9:00 AM Ziffr <reply+${TOKEN}@in.example.test>\r\nwrote:\r\n\r\n${quoted}\r\n`),
  "Gmail, both parts": H(`Content-Type: multipart/alternative; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n42\r\n\r\n${ATTRIB}\r\n\r\n${quoted}\r\n\r\n--b\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n<div dir="ltr">42</div><br><div class="gmail_quote"><div>On Thu Ziffr wrote:</div><blockquote>${plain}</blockquote></div>\r\n--b--\r\n`),
  "HTML only, number in a div": H(`Content-Type: text/html; charset=utf-8\r\n\r\n<html><body><div>42</div><div><br></div><div>On Dec 3 Ziffr wrote:</div><blockquote>${plain}</blockquote></body></html>\r\n`),
  "Apple Mail": H(`Content-Type: multipart/alternative; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain; charset=us-ascii\r\n\r\n42\r\n\r\n> On 3 Dec 2026, at 09:00, Ziffr <x@y.z> wrote:\r\n> \r\n${quoted}\r\n\r\n--b--\r\n`),
  "quote first, no attribution": H(`Content-Type: text/plain\r\n\r\n${quoted}\r\n\r\n42\r\n`),
  "interleaved, reply below": H(`Content-Type: text/plain\r\n\r\n${ATTRIB}\r\n${quoted}\r\n\r\n42\r\n`),
  "Thunderbird, reply below": H(`Content-Type: text/plain; charset=UTF-8; format=flowed\r\n\r\nOn 03/12/2026 09:00, Ziffr wrote:\r\n${quoted}\r\n\r\n42\r\n`),
  "Outlook, HTML in quoted-printable": H(`Content-Type: text/html; charset=iso-8859-1\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<html><head><style><!-- p.MsoNormal{margin:0} --></style></head><body><p class=3DMsoNormal>42<o:p></o:p></p><p class=3DMsoNormal><o:p>&nbsp;</o:p></p><div><div style=3D'border:none;border-top:solid #E1E1E1 1.0pt'><p><b>From:</b> Ziffr<br><b>Sent:</b> Thursday, December 3, 2026 9:00 AM<br><b>Subject:</b> Money saved</p></div></div><p>${plain}</p></body></html>\r\n`),
  "Outlook, plain in base64": H(`Content-Type: text/plain; charset=iso-8859-1\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(`42\r\n\r\n________________________________\r\nFrom: Ziffr <x@y.z>\r\nSent: Thursday, December 3, 2026 9:00 AM\r\n\r\n${plain}`).toString("base64")}\r\n`),
  "non-breaking spaces": H("Content-Type: text/plain; charset=utf-8\r\n\r\n 42 \r\n"),
  "zero-width space before": H("Content-Type: text/plain; charset=utf-8\r\n\r\n​42​\r\n"),
  "iPhone signature": H(`Content-Type: text/plain\r\n\r\n42\r\n\r\nSent from my iPhone\r\n\r\n> On Dec 3, 2026, at 9:00 AM, Ziffr <x@y.z> wrote:\r\n${quoted}\r\n`),
  "empty text part, HTML beside it": H("Content-Type: multipart/alternative; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\n\r\n--b\r\nContent-Type: text/html\r\n\r\n<div>42</div>\r\n--b--\r\n"),
};

describe("a plain 42 in a raw message", () => {
  it.each(Object.entries(shapes))("%s", async (name, raw) => {
    const text = (await parseInbound(raw)).text;
    // The signature line of a phone is cut later, by the reply reader, which knows the greetings and mail-app lines.
    const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !/^_+$/.test(l) && !/^Sent from my/.test(l));
    expect(lines, name).toEqual(["42"]);
  });
});

describe("the facts of a message", () => {
  it("count its parts and name its coding, and hold none of its words", async () => {
    const email = await parseInbound(shapes["Gmail, attribution wrapped by the app"]);
    expect(email.facts).toMatchObject({ text: true, html: false, keptChars: 2, keptLines: 1, encoding: "quoted-printable", charset: "utf-8", type: "text/plain" });
    const line = replyFactsLine(email.facts!);
    expect(line).not.toMatch(/Money|ann@|Hi Ann|wrote/i);
    expect(line).toContain("2 chars, 1 lines");
  });
  it("name nothing but a plain token, whatever a header says", () => {
    const f = replyFacts({ text: "x", headers: [{ key: "Content-Type", value: "text/plain; charset=\"secret words here\"" }, { key: "Content-Transfer-Encoding", value: "my name is Ann" }] }, "");
    expect(f).toMatchObject({ charset: "?", encoding: "?", type: "text/plain", keptLines: 0 });
  });
});

describe("what is no reply", () => {
  const html = (body: string) => H(`Content-Type: text/html; charset=utf-8\r\n\r\n<html><body>${body}</body></html>\r\n`);
  const alt = (body: string) => H(`Content-Type: multipart/alternative; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\n\r\n--b\r\nContent-Type: text/html\r\n\r\n${body}\r\n--b--\r\n`);
  const prompt = `What was money saved for December 2026? Reply with just the number, for example 12.5. reply+${TOKEN}@in.example.test`;
  const emptyIn = (raw: string) => parseInbound(raw).then((e) => e.text);
  it.each([
    ["an empty reply in Gmail HTML", html(`<div dir="ltr"><br></div><br><div class="gmail_quote"><div>On Thu Ziffr &lt;x@y.z&gt; wrote:</div><blockquote class="gmail_quote">${prompt}</blockquote></div>`)],
    ["an empty reply, quote in a blockquote with an attribution before it", html(`<div>On Thu Ziffr wrote:</div><blockquote type="cite">${prompt}</blockquote>`)],
    ["an Outlook reply with nothing above the quote", html(`<div id="divRplyFwdMsg"><b>From:</b> Ziffr</div><p>${prompt}</p>`)],
    ["an empty text part beside HTML", alt(`<br><blockquote>${prompt}</blockquote>`)],
    ["an unquoted attribution holding the refusal", H("Content-Type: text/plain\r\n\r\nOn Thu Ziffr wrote:\r\nFor example 12.5\r\n")],
    ["an unquoted attribution holding the Prompt", H(`Content-Type: text/plain\r\n\r\nOn Thu Ziffr wrote:\r\n${prompt}\r\n`)],
    ["a quoted refusal, then Ziffr's Prompt below it", H(`Content-Type: text/plain\r\n\r\n> Hi\r\n\r\n${prompt}\r\n`)],
    ["a number written with a direction override", H("Content-Type: text/plain; charset=utf-8\r\n\r\n\u202e21\r\n")],
    ["a number inside a direction isolate", H("Content-Type: text/plain; charset=utf-8\r\n\r\n\u202642\u2069\r\n")],
    ["a hidden number beside the shown one", html('<div style="display:none">99</div><div>42</div>')],
    ["a number hidden with a font size of 0", html('<div style="font-size:0px">99</div><div>42</div>')],
    ["a number hidden by an attribute", html('<div aria-hidden="true">99</div><div>42</div>')],
  ])("%s gives no text, so the person is asked", async (_n, raw) => {
    expect(await emptyIn(raw)).toBe("");
  });
  it("still reads a reply written under a real quoted block, and an HTML reply above a Gmail quote", async () => {
    expect(await emptyIn(html(`<div dir="ltr">42</div><div class="gmail_quote"><blockquote>${prompt}</blockquote></div>`))).toBe("42");
    expect(await emptyIn(html('<div style="font-size:14px">42</div>'))).toBe("42");
  });
});

describe("a reply above Ziffr's own quoted HTML", () => {
  const ziffr = ziffrEmailHtml({ text: `What was money saved for December 2026?\nReply with just the number, for example 12.5.` });
  const html = (body: string) => H(`Content-Type: text/html; charset=utf-8\r\n\r\n<html><body>${body}</body></html>\r\n`);
  it.each([
    ["Gmail", `<div dir="ltr">42</div><br><div class="gmail_quote"><div>On Thu Ziffr wrote:</div><blockquote class="gmail_quote">${ziffr}</blockquote></div>`],
    ["Apple Mail", `<div>42</div><div><br><blockquote type="cite"><div>On 3 Dec, at 09:00, Ziffr wrote:</div>${ziffr}</blockquote></div>`],
    ["Outlook", `<div>42</div><div id="appendonsend"></div><hr><div id="divRplyFwdMsg"><b>From:</b> Ziffr</div>${ziffr}`],
  ])("%s reads 42", async (_n, body) => {
    expect(ziffr).toContain("display:none");
    expect((await parseInbound(html(body))).text).toBe("42");
  });
  it.each([
    ["Outlook plain", "From: Ziffr\nSent: Thursday\nTo: Ann\nSubject: Money\n\nWhat was money saved for December 2026?\nReply with just the number, for example 12.5."],
    ["German Outlook plain", "Von: Ziffr\nGesendet: Donnerstag\nAn: Ann\nBetreff: Geld\n\nWhat was money saved for December 2026?\nfor example 12.5"],
    ["the Prompt alone", "What was money saved for December 2026?\nReply with just the number, for example 12.5."],
  ])("%s with nothing above gives no text", (_n, text) => {
    expect(newText(text)).toBe("");
  });
  it("ends at a German header line, and ignores direction marks in the quoted line", () => {
    expect(newText("42\n\nVon: Ziffr\nGesendet: x\nWhat was money saved for December 2026?")).toBe("42");
    expect(newText("42\n\nOn Thu ‪ziffr@x.z‬ wrote:\n> old 7")).toBe("42");
  });
  it("does not read a hidden element written as <span hidden/>", () => {
    expect(replyHtmlText("<span hidden/>99<div>42</div>")).toBe("");
  });
});

describe("every line break counts as one", () => {
  const breaks = ["\r", "\r\n", "\u2028", "\u2029", "\v", "\f", "\u0085", "\n"];
  const openers = ['<blockquote>', '<div class="gmail_quote">', '<div id="appendonsend"></div>'];
  it.each(openers.flatMap((o) => breaks.map((b) => [o, b] as const)))("quote %s with %j inside stays quoted", (open, b) => {
    const quote = `${open}${b}<div style="display:none">99</div>${b}12.5${b}<p>2026</p>${b}7`;
    expect(newText(replyHtmlText(quote))).toBe("");
    expect(newText(replyHtmlText(`<div>42</div>${quote}`))).toBe("42");
  });
  it.each(breaks)("a quoted block of plain text separated by %j is not the reply", (b) => {
    expect(newText(`> old${b}99${b}> more${b}> 12.5`)).toBe("");
    expect(newText(`42${b}> old${b}99`)).toBe("42");
  });
});

describe("hostile HTML at the size cap", () => {
  const cap = 500_000;
  const mails = {
    "<a x 50,000": "<a".repeat(cap / 2),
    "<a x 50,000 and one >": `${"<a".repeat(cap / 2 - 1)}>`,
    "open style attributes": '<div style="'.repeat(8000),
    "open blockquotes": "<blockquote".repeat(9000),
    "only <": "<".repeat(cap),
    "unclosed quotes": `<div title="${"'\"".repeat(cap / 2)}`,
    "unclosed script and style": "<script<style".repeat(7000),
    "many short tags": "<b>".repeat(cap / 3),
  };
  it.each(Object.entries(mails))("%s is read at once", (_n, body) => {
    const t = Date.now();
    replyHtmlText(`${body}<div>42</div>`);
    newText(replyHtmlText(body));
    expect(Date.now() - t).toBeLessThan(800);
  });
  it("reads a normal reply as before", () => {
    expect(newText(replyHtmlText("<div>42</div><blockquote>old</blockquote>"))).toBe("42");
    expect(replyHtmlText('<p style="margin:0">42</p>')).toContain("42");
  });
});
