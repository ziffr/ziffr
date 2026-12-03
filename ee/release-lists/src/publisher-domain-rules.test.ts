// The pure rules of a Publisher Domain (spec 0081, ticket #1710): which names may be claimed, free mail, and the record.
import { describe, expect, it } from "vitest";
import { addressDomain, assertOwnerAddressOn, DomainRefused, isFreeMailDomain, normalizeDomain, recordName, recordValue, txtProves } from "./publisher-domain-rules";

describe("normalizeDomain", () => {
  it("lowers case, drops one trailing dot and writes international names in ASCII", () => {
    expect(normalizeDomain(" Acme.COM. ")).toBe("acme.com");
    expect(normalizeDomain("bücher.de")).toBe("xn--bcher-kva.de");
  });
  it.each(["", "acme", "localhost", "a.local", "foo.internal", "10.0.0.1", "127.1", "0x7f.0x1", "[::1]", "http://acme.com", "acme.com/path", "me@acme.com", "acme.com:443", "-a.com", "a-.com", "a..com", "a b.com", "acme.123", "x.example", "x.test", `${"a".repeat(64)}.com`, `${"a.".repeat(130)}com`])("refuses %j", (input) => {
    expect(() => normalizeDomain(input)).toThrow(DomainRefused);
  });
  it("refuses a word that mixes Latin and Cyrillic letters, and anything that is not text", () => {
    expect(() => normalizeDomain("pаypal.com")).toThrow(DomainRefused);
    expect(() => normalizeDomain(42)).toThrow(DomainRefused);
  });
});

describe("free mail and the Owner's address", () => {
  it("knows providers and their country names, and the names below them", () => {
    for (const d of ["gmail.com", "outlook.com", "icloud.com", "yahoo.de", "yahoo.co.uk", "proton.me", "gmx.net", "gmx.de", "hotmail.co.uk", "mail.gmail.com"]) expect(isFreeMailDomain(d)).toBe(true);
    for (const d of ["acme.com", "notgmail.com", "gmail.com.acme.net"]) expect(isFreeMailDomain(d)).toBe(false);
  });
  it("takes the domain after the last @ as a whole name", () => {
    expect(addressDomain("Ann@Acme.com")).toBe("acme.com");
    expect(addressDomain("a@acme.com.evil.net")).toBe("acme.com.evil.net");
    expect(addressDomain("nobody")).toBeNull();
    expect(addressDomain(null)).toBeNull();
  });
  it("accepts an address on exactly the domain", () => {
    expect(() => assertOwnerAddressOn("acme.com", "ann@ACME.com")).not.toThrow();
  });
  it("refuses a sub-domain, a parent, a look-alike, a missing address and free mail, in plain words", () => {
    expect(() => assertOwnerAddressOn("acme.com", "ann@mail.acme.com")).toThrow(/must be on acme\.com/);
    expect(() => assertOwnerAddressOn("mail.acme.com", "ann@acme.com")).toThrow(DomainRefused);
    expect(() => assertOwnerAddressOn("acme.com", "ann@acme.com.evil.net")).toThrow(DomainRefused);
    expect(() => assertOwnerAddressOn("acme.com", null)).toThrow(DomainRefused);
    expect(() => assertOwnerAddressOn("gmail.com", "ann@gmail.com")).toThrow(/free mail/);
    expect(() => assertOwnerAddressOn("acme.com", "ann@gmail.com")).toThrow(/free mail/);
  });
});

describe("the record", () => {
  it("is named and valued as documented", () => {
    expect(recordName("acme.com")).toBe("_ziffr-verify.acme.com");
    expect(recordValue("abc")).toBe("ziffr-verify=abc");
  });
  it("is proved by the right value only, also in chunks", () => {
    expect(txtProves([["v=spf1 -all"], ["ziffr-verify=abc"]], "abc")).toBe(true);
    expect(txtProves([["ziffr-verify=", "abc"]], "abc")).toBe(true);
    expect(txtProves([["ziffr-verify=abd"]], "abc")).toBe(false);
    expect(txtProves([["ziffr-verify=abcd"]], "abc")).toBe(false);
    expect(txtProves([["xziffr-verify=abc"]], "abc")).toBe(false);
    expect(txtProves([], "abc")).toBe(false);
  });
});
