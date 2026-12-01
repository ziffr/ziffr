// Reading who a message is from: one sender per message, on header lists and on raw messages as common mail programs
// write them.
import { describe, expect, it, vi } from "vitest";
import { parseInbound, senderVerified } from "./inbound-email";
import { oneSender } from "./mail-sender";

vi.mock("./settings-in-effect", () => ({ settingsInEffect: async () => ({ ZIFFR_INBOUND_DOMAIN: "in.ziffr.example.test", ZIFFR_INBOUND_AUTHSERV_ID: "mx.provider.test" }) }));

const from = (value: string, key = "from") => ({ key, value });

describe("one sender", () => {
  it("is one From header naming one mailbox, however the name is written", () => {
    for (const value of [
      "ann@example.test", "<ann@example.test>", "Ann Lee <ann@example.test>", '"Lee, Ann" <ann@example.test>', '"ann@work" <ann@example.test>',
      '"Ann \\"the first\\" Lee; sales: north" <ann@example.test>', "Lee, Ann <ann@example.test>", "ann@example.test (Ann, ann@home (really))",
      "=?utf-8?B?QW5uIEzDqWU=?= <ann@example.test>", '"[External] Ann (Sales)" <ann@example.test>', '"ann.lee"@example.test',
    ]) expect(oneSender([from(value), { key: "to", value: "bob@example.test" }]), value).toBe(true);
  });
  it("is not two mailboxes, a group, no mailbox, or a value that reads more than one way", () => {
    for (const value of [
      "ann@example.test, bob@example.test", "Ann <ann@example.test>, Bob <bob@example.test>", "<ann@example.test> <bob@example.test>",
      "ann@example.test bob@example.test", "ann@example.test; bob@example.test", "ann@example.test, bob", "Team: ann@example.test;",
      "Team: ann@example.test, bob@example.test;", "ann@work <ann@example.test>", '"ann@example.test"', "(ann@example.test)", "Ann Lee", "",
      'ann@example.test (") , bob@example.test (")', 'ann@example.test, "bob@example.test', "ann@example.test (bob@example.test",
      'Ann \\" <ann@example.test>, bob@example.test \\"', "ann@example.test [(] , bob@example.test [)]", "ann@example.test )",
    ]) expect(oneSender([from(value)]), value).toBe(false);
  });
  it("counts every From header, also one with space in its name", () => {
    expect(oneSender([])).toBe(false);
    expect(oneSender([from("ann@example.test", "From")])).toBe(true);
    for (const key of ["from", "from ", " from", "from\t", "From "]) {
      expect(oneSender([from("ann@example.test"), from("bob@example.test", key)]), JSON.stringify(key)).toBe(false);
      expect(oneSender([from("bob@example.test", key), from("ann@example.test")]), JSON.stringify(key)).toBe(false);
    }
  });
});

describe("a vouched message", () => {
  const results = "mx.provider.test; dmarc=pass header.from=example.test";
  const parse = (...headers: string[]) => parseInbound([`Authentication-Results: ${results}`, ...headers, "Subject: Re", "", "42"].join("\r\n"));

  it("stays vouched as common mail programs write it", async () => {
    for (const header of ["From: ann@example.test", 'From: "Lee, Ann" <ann@example.test>', 'From: "ann@example.test" <ann@example.test>', "From: Ann Lee\r\n <ann@example.test>"])
      expect(await parse(header), header).toMatchObject({ from: "ann@example.test", verified: true });
  });
  it("reads one sender per message", async () => {
    for (const headers of [
      ["From: ann@example.test", "From: bob@example.test"], ["From: ann@example.test", "From : bob@example.test"], ["From : bob@example.test", "From: ann@example.test"],
      ["From: ann@example.test, bob@example.test"], ["From: ann@example.test", "From: ann@example.test"],
    ]) expect(await parse(...headers), headers.join(" | ")).toMatchObject({ verified: false, failed: false });
  });
  it("answers at once for a long value", () => {
    const started = Date.now();
    expect(oneSender([from(`ann@example.test ${"[".repeat(1_000_000)}`)])).toBe(false);
    expect(oneSender([from(`ann@example.test ${"[".repeat(1_900)}`)])).toBe(true);
    expect(oneSender([from(`ann@example.test ${"(".repeat(1_900)}`)])).toBe(false);
    expect(Date.now() - started).toBeLessThan(500);
  });
  it("takes no results from below a topmost results header with space in its name", () => {
    const headers = [{ key: "authentication-results ", value: "other.test; none" }, { key: "authentication-results", value: results }];
    expect(senderVerified(headers, "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified([{ key: "authentication-results ", value: results }], "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified(headers.slice(1), "ann@example.test", "mx.provider.test")).toBe(true);
  });
});
