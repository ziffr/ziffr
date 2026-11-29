import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { privateData, privateDataIn } from "./private-data";

describe("a person's own data in a Pack's text", () => {
  it("is an email address, a phone number or a bank account", () => {
    expect(privateData("Ask jo(at)example.com")).toBe("an email address");
    expect(privateData("Call +49 30 1234567")).toBe("a phone number");
    expect(privateData("Call 030 1234567")).toBe("a phone number");
    expect(privateData("Pay to DE89 3704 0044 0532 0130 00")).toBe("a bank account number");
    expect(privateData("1,200,000 in 2026, up from 900000 on 2025-01-31")).toBeNull();
  });

  it("takes no longer for a long text with no @, and still finds an address after a long run", () => {
    const run = "a".repeat(40_000);
    const from = performance.now();
    expect(privateData(run)).toBeNull();
    expect(performance.now() - from).toBeLessThan(500);
    expect(privateData(`${"a".repeat(200)}@example.com`)).toBe("an email address");
  });

  it("names where it is, leaves the logo out and counts only an address of a person in a listing", () => {
    expect(privateDataIn({ logo: "jo@example.com", listing: { site: "https://example.com/030-1234567" }, contents: { metrics: [{ name: "Call 030 1234567" }] } }))
      .toEqual([{ path: "contents.metrics[0].name", what: "a phone number" }]);
  });

  it("is in none of the Packs that come with Ziffr", () => {
    const dir = new URL("../../../packs/", import.meta.url);
    for (const name of readdirSync(dir).filter((n) => n.endsWith(".pack.json"))) {
      expect(privateDataIn(JSON.parse(readFileSync(new URL(name, dir), "utf8"))), name).toEqual([]);
    }
  });
});
