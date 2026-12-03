// The notice's words and budget (spec 0081, ticket #1712): pure rules. Written for CI; not run where it was written.
import { describe, expect, it } from "vitest";
import { asciiDomain, NOTICE_FLOOR, noticeBudget, noticeLink, NOTICES_PER_RECIPIENT, noticeSubject, noticeText, plainNoticeText } from "./notice-rules";

const input = { domain: "acme.com", listName: "Prices", periodStart: "2026-01-01", publishedAt: "2026-02-03T10:00:00Z", base: "https://ziffr.test/", stopUrl: "https://ziffr.test/api/unsubscribe/invitations/tok" };

describe("what a notice may contain", () => {
  it("names the verified domain, the list and the period, and links only to /r", () => {
    const t = noticeText(input);
    expect(t).toContain("From acme.com, verified.");
    expect(t).toContain('"Prices"');
    expect(t).toContain("2026-01-01");
    const links = t.match(/https?:\/\/\S+/g) ?? [];
    expect(links.sort()).toEqual(["https://ziffr.test/api/unsubscribe/invitations/tok", "https://ziffr.test/r"].sort());
    expect(noticeLink("https://ziffr.test///")).toBe("https://ziffr.test/r");
  });
  it("holds no sign-in link, no confirm link, no tracking, no HTML and no value", () => {
    const t = noticeText(input);
    expect(t).not.toMatch(/#[A-Za-z0-9_-]{43}/);
    expect(t).not.toMatch(/confirm\?|\/confirm|[?&](utm_|t=|open=|id=)/i);
    expect(t).not.toMatch(/<[a-z!/]/i);
    expect(t).not.toMatch(/\d+[.,]\d+/);
  });
  it("makes the list's name plain: one line, no markup, no control characters, no link", () => {
    expect(plainNoticeText("A\nB\u0000C <b>x</b> https://evil.test")).toBe("A B C bx/b https: //evil.test");
    expect(plainNoticeText("x".repeat(500))).toHaveLength(80);
    const t = noticeText({ ...input, listName: "Hi\r\nBcc: me@evil.test <script>" });
    expect(t).toContain('"Hi Bcc: me@evil.test script"');
    expect(noticeSubject("acme.com")).not.toMatch(/[\r\n]/);
  });
  it("shows an international domain in its punycode form", () => {
    expect(asciiDomain("bücher.example")).toBe("xn--bcher-kva.example");
    expect(noticeText({ ...input, domain: "bücher.example" })).toContain("xn--bcher-kva.example");
    expect(noticeSubject("bücher.example")).toContain("xn--bcher-kva.example");
  });
});

describe("the budget", () => {
  it("is a floor plus a share for each live Recipient, and always allows one notice per Recipient per Release", () => {
    expect(noticeBudget(0)).toBe(NOTICE_FLOOR);
    expect(noticeBudget(100)).toBe(NOTICE_FLOOR + 100 * NOTICES_PER_RECIPIENT);
    expect(noticeBudget(100)).toBeGreaterThanOrEqual(100);
    expect(noticeBudget(-3)).toBe(NOTICE_FLOOR);
  });
});
