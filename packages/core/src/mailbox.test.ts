// The Mailbox's reply addresses and failure words, without a database (spec 0083; GLOSSARY: Mailbox).
import { describe, expect, it } from "vitest";
import { MAILBOX_SCAN_LIMIT, mailboxFailureWords } from "./mailbox-client";
import { heldVerdict, mailboxTokens, offerTagIn, pendingVerdict } from "./mailbox";
import { forwardEnabled, inboundEnabled, replyAddress } from "./mail";

const T = "a1B2c3D4".repeat(4); // 32 characters of the token alphabet
const BOX = "ziffr@mail.example.test";

describe("a mailbox with no forwarding settings", () => {
  const mail = { ZIFFR_SMTP_URL: "smtp://mail.example.test:25", ZIFFR_MAIL_FROM: "ziffr@example.test", ZIFFR_SITE_URL: "https://z.example.test" };
  const mailbox = { ZIFFR_MAILBOX_ADDRESS: BOX, ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "z", ZIFFR_MAILBOX_PASSWORD: "p" };

  it("brings replies back, at the mailbox's plus address, with the signed forward still off", () => {
    expect(inboundEnabled({ ...mail, ...mailbox })).toBe(true);
    expect(forwardEnabled({ ...mail, ...mailbox })).toBe(false);
    expect(replyAddress(T, { ...mail, ...mailbox })).toBe(`ziffr+${T}@mail.example.test`);
  });
  it("needs mail and a complete mailbox", () => {
    expect(inboundEnabled(mailbox)).toBe(false);
    expect(inboundEnabled({ ...mail, ...mailbox, ZIFFR_MAILBOX_PASSWORD: "" })).toBe(false);
  });
  it("makes no address at an empty domain", () => {
    expect(() => replyAddress(T, mail)).toThrow();
  });
});

describe("mailboxTokens", () => {
  it("takes the text after the last plus when the rest is the mailbox exactly", () => {
    expect(mailboxTokens([`ziffr+${T}@mail.example.test`], BOX)).toEqual([T]);
    expect(mailboxTokens([`Ziffr+${T}@MAIL.example.test`], BOX)).toEqual([T]);
  });
  it("reads the token of an address that also marks an offer, and the mark", () => {
    const to = [`ziffr+${T}.0123456789@mail.example.test`];
    expect(mailboxTokens(to, BOX)).toEqual([T]);
    expect(offerTagIn(to, T)).toBe("0123456789");
    expect(offerTagIn([`ziffr+${T}@mail.example.test`], T)).toBeNull();
    expect(mailboxTokens([`ziffr+${T}.xyz@mail.example.test`], BOX)).toEqual([]);
  });
  it("reads the last plus, so the name before it must be the mailbox name exactly", () => {
    expect(mailboxTokens([`ziffr+x+${T}@mail.example.test`], BOX)).toEqual([]);
    expect(mailboxTokens([`ziffr+${T}+${T}@mail.example.test`], BOX)).toEqual([]);
  });
  it("finds nothing in a wrong name, domain, length, characters or a missing plus", () => {
    for (const a of [`other+${T}@mail.example.test`, `ziffr+${T}@elsewhere.test`, "ziffr+short@mail.example.test", `ziffr+${T.slice(1)}!@mail.example.test`, "ziffr@mail.example.test", `+${T}@mail.example.test`, `a@b+${T}@mail.example.test`]) expect(mailboxTokens([a], BOX)).toEqual([]);
  });
  it("lists a token once however often it is addressed", () => {
    expect(mailboxTokens([`ziffr+${T}@mail.example.test`, `ziffr+${T}@mail.example.test`], BOX)).toEqual([T]);
  });
});

describe("mailboxFailureWords", () => {
  it("gives plain words, never the error's own text", () => {
    expect(mailboxFailureWords({ authenticationFailed: true })).toBe("The mailbox did not accept the user or password.");
    expect(mailboxFailureWords({ code: "ENOTFOUND" })).toBe("The mailbox host was not found.");
    expect(mailboxFailureWords({ code: "ECONNREFUSED" })).toBe("The mailbox host refused the connection; the port may be closed.");
    expect(mailboxFailureWords({ code: "ETIMEDOUT" })).toBe("The mailbox did not answer in time.");
    expect(mailboxFailureWords({ code: "SELF_SIGNED_CERT_IN_CHAIN" })).toMatch(/certificate/);
    expect(mailboxFailureWords(new Error("password hunter2 was wrong"))).toBe("The mailbox could not be read.");
    expect(mailboxFailureWords(undefined)).toBe("The mailbox could not be read.");
  });
});

describe("the scan window", () => {
  it("looks at a bounded number of envelopes a run, from the place the last run reached", () => {
    expect(MAILBOX_SCAN_LIMIT).toBeGreaterThan(0);
    expect(MAILBOX_SCAN_LIMIT).toBeLessThanOrEqual(500);
  });
});

describe("pendingVerdict", () => {
  it("never deletes a copy: it waits a day, then is dropped and the message is left alone", () => {
    expect(pendingVerdict("copy", 1)).toBe("wait");
    expect(pendingVerdict("copy", 24)).toBe("drop");
    expect(pendingVerdict("copy", 500)).toBe("drop");
  });
  it("deletes only a limited reply a day old, and tries a retry for 72 hours", () => {
    expect(pendingVerdict("limited", 23)).toBe("try");
    expect(pendingVerdict("limited", 24)).toBe("delete");
    expect(pendingVerdict("retry", 71)).toBe("try");
    expect(pendingVerdict("retry", 72)).toBe("drop");
  });
});

describe("heldVerdict", () => {
  const h = (ageHours: number, replyId: number | null, replyGone: boolean) => heldVerdict({ ageMs: ageHours * 3_600_000, replyId, replyGone, days: 14, linkHours: 48 });
  it("settles by the reply id only while the link could still have been alive", () => {
    expect(h(5, 9, true)).toBe("settle");
    expect(h(5, 9, false)).toBe("wait");
    expect(h(5, null, true)).toBe("wait");
    expect(h(47, 9, true)).toBe("wait");
  });
  it("expires after 14 days, telling the person only where the held reply is still there or never known", () => {
    expect(h(14 * 24, 9, false)).toBe("expire");
    expect(h(14 * 24, null, false)).toBe("expire");
    expect(h(14 * 24, 9, true)).toBe("quiet");
  });
});
