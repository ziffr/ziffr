// The Mailbox's reply addresses and failure words, without a database (spec 0083; GLOSSARY: Mailbox).
import { describe, expect, it } from "vitest";
import { MAILBOX_SCAN_LIMIT, mailboxFailureWords } from "./mailbox-client";
import { mailboxTokens } from "./mailbox";

const T = "a1B2c3D4".repeat(4); // 32 characters of the token alphabet
const BOX = "ziffr@mail.example.test";

describe("mailboxTokens", () => {
  it("takes the text after the last plus when the rest is the mailbox exactly", () => {
    expect(mailboxTokens([`ziffr+${T}@mail.example.test`], BOX)).toEqual([T]);
    expect(mailboxTokens([`Ziffr+${T}@MAIL.example.test`], BOX)).toEqual([T]);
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
