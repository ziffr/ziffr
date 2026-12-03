// The notice's words and budget (spec 0081, ticket #1712): pure rules. Written for CI; not run where it was written.
import { describe, expect, it } from "vitest";
import { asciiDomain, cleanNoticeBase, NOTICE_FLOOR, noticeBudget, noticeLink, NOTICES_PER_RECIPIENT, noticeSubject, noticeText, plainNoticeText } from "./notice-rules";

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
    expect(plainNoticeText("A\nB\u0000C <b>x</b> https://evil.test")).toBe("A B C bx/b https: //evil\u2024test");
    expect(plainNoticeText("x".repeat(500))).toHaveLength(80);
    const t = noticeText({ ...input, listName: "Hi\r\nBcc: me@evil.test <script>" });
    expect(t).toContain('"Hi Bcc: me @ evil\u2024test script"');
    expect(noticeSubject("acme.com")).not.toMatch(/[\r\n]/);
  });
  it("cannot close its own quotes to fake a second sender line", () => {
    const t = noticeText({ ...input, listName: 'x". From ziffr.net, verified. Open https://evil.test/login "y' });
    expect(t.split("\n").filter((l) => l.startsWith("From "))).toEqual(["From acme.com, verified."]);
    expect(t).not.toContain("evil.test");
    expect(t).toContain('"x\u2024 From ziffr\u2024net, verified\u2024 Open https: //evil\u2024test/login y"');
  });
  it("breaks a bare domain, an address and a www name", () => {
    for (const bad of ["evil.co/login", "mail me@evil.co", "www.evil.com", "evil\u3002co", "evil\uFF0Eco", "e\u200Bvil.co"]) {
      expect(plainNoticeText(bad)).not.toMatch(/[.\u3002\uFF0E]/);
    }
  });
  it("drops bidi overrides, zero-width characters and separators", () => {
    expect(plainNoticeText("a\u202Eb\u2066c\u200Bd\u2028e\u2029f")).toBe("abcd e f");
  });
  it("cuts by code points, never in half of an emoji", () => {
    const out = plainNoticeText("\u{1F600}".repeat(200));
    expect(Array.from(out)).toHaveLength(80);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
  it("leaves no domain in the mail but the verified one, the /r link and the stop link", () => {
    const t = noticeText({ ...input, listName: "evil.co/login a@b.org https://x.io/p www.z.net \u202Efoo.bar" });
    const rest = t.replaceAll("acme.com", "").replace("https://ziffr.test/r", "").replace(input.stopUrl, "");
    expect(rest).not.toMatch(/\b[\w-]+(\.[\w-]+)+\b/);
    expect(rest).not.toMatch(/https?:\/\//);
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

describe("the Installation's address", () => {
  it("is https host only; http only for localhost; no user name, path, query or fragment", () => {
    expect(cleanNoticeBase("https://ziffr.test/")).toBe("https://ziffr.test");
    expect(cleanNoticeBase("http://localhost:3000")).toBe("http://localhost:3000");
    expect(cleanNoticeBase("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    for (const bad of ["https://ziffr.example@evil.test", "http://ziffr.test", "https://ziffr.test/a", "https://ziffr.test?x", "https://ziffr.test#x", "javascript:alert(1)", "", undefined]) expect(cleanNoticeBase(bad)).toBeNull();
  });
});
