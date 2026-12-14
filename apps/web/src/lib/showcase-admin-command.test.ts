// The operator command's body check: a sent field that is wrong is refused, never dropped (which would widen a key).
import { describe, expect, it } from "vitest";
import { checked } from "./showcase-admin-command";

const key = { command: "key.make", person: "a@b.co", name: "k" };
describe("checked", () => {
  it("accepts a plain key request and leaves out what was not sent", () => {
    expect(checked(key)).toEqual({ command: "key.make", input: { partner: undefined, personAddress: "a@b.co", name: "k", scopes: undefined, expiresInDays: undefined, showcase: undefined } });
  });
  it("refuses a sent scopes, showcase, partner or days that is wrong, instead of widening the key", () => {
    for (const bad of [{ scopes: "showcase:read" }, { scopes: [1] }, { scopes: ["a", "b", "c", "d"] }, { showcase: "x".repeat(41) }, { showcase: 5 }, { partner: "p".repeat(13) }, { days: "30" }]) {
      expect(() => checked({ ...key, ...bad })).toThrow(/field/);
    }
  });
  it("refuses a sent admin address that is too long or not text, and an unknown command", () => {
    const create = { command: "partner.create", slug: "acme", name: "Acme" };
    expect(() => checked({ ...create, admin: "a".repeat(250) + "@b.co" })).toThrow(/field/);
    expect(() => checked({ ...create, admin: 7 })).toThrow(/field/);
    expect(() => checked({ command: "drop" })).toThrow(/Unknown/);
  });
});
