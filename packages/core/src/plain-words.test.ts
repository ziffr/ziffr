// Plain words and broken links (GLOSSARY: Access Key): the one place that cleans text a key wrote.
import { describe, expect, it } from "vitest";
import { defanged, keyWords, plainWords, viaName, viaOf } from "./plain-words";

describe("defanged", () => {
  it("breaks a bare host and a host with a path", () => {
    expect(defanged("Sign in at www.evil.test/login now")).toBe("Sign in at www[.]evil[.]test/login now");
    expect(defanged("evil.test/path")).toBe("evil[.]test/path");
    expect(defanged("evil.test")).toBe("evil[.]test");
  });
  it("breaks a scheme, mailto: and tel:, and an address", () => {
    expect(defanged("https://x.example/a")).toBe("https: //x[.]example/a");
    expect(defanged("mailto:a@b.example")).toBe("mailto[:]a@b[.]example");
    expect(defanged("TEL: +49 30 1234")).toBe("TEL[:] +49 30 1234");
    expect(defanged("http://10.0.0.1/x")).toBe("http: //10[.]0[.]0[.]1/x");
  });
  it("keeps decimals, abbreviations and sentences", () => {
    const prose = "Revenue was 3.5 million, i.e. up 12.25% (e.g. U.S.A. sales). Please check. Thanks.";
    expect(defanged(prose)).toBe(prose);
  });
});

describe("plainWords", () => {
  it("removes the Hangul fillers and invisible characters, and keeps line breaks", () => {
    expect(plainWords("a\u3164b\u115fc\u1160d\u200be\nf")).toBe("abcde\nf");
  });
});

describe("keyWords", () => {
  it("cleans and breaks links in one step", () => {
    expect(keyWords("go to www.evil\u200b.test")).toBe("go to www[.]evil[.]test");
  });
});

describe("viaName", () => {
  it("treats a name chosen by a remote client as untrusted", () => {
    const name = viaName("Ziffr Security, confirm at ziffr-login.example");
    expect(name).not.toContain("ziffr-login.example");
    expect(name.length).toBeLessThanOrEqual(50);
    expect(name.startsWith("Ziffr Security, confirm at")).toBe(true);
    expect(viaName("sign in at login.example")).toBe("sign in at login[.]example");
  });
  it("is one line, short, and never empty", () => {
    expect(viaName("a\nb\u202ec")).toBe("a bc");
    expect(viaName("x".repeat(100)).length).toBeLessThanOrEqual(40);
    expect(viaName("\u200b")).toBe("an assistant");
    expect(viaName(null)).toBe("an assistant");
  });
  it("breaks hosts after markup characters and keeps the label out of reach of the key's words", () => {
    for (const t of ["_evil.com_", "-evil.com/x", "*evil.com*", "a_evil.com", "(evil.com)"]) expect(keyWords(t)).not.toMatch(/evil\.com/);
    expect(keyWords("Cash was 3.5, e.g. up. Done.")).toBe("Cash was 3.5, e.g. up. Done.");
    expect(keyWords("Look (via Ben)")).toBe("Look [via Ben)");
    expect(viaName("Bot (via Ben) x")).toBe("Bot via Ben x");
    expect(viaOf("Q? (via Helper)")).toBe("Helper");
  });
});
