// Feature Access push shapes (spec 0081): a partial Size is fine, an unknown key, a repeated key or a blank reason is not.
import { describe, expect, it } from "vitest";
import { Account, Size } from "./feature-access-schemas";

describe("Size", () => {
  it("takes a partial values object", () => {
    expect(Size.safeParse({ size: "Team", values: { release_lists: true } }).success).toBe(true);
  });
  it("refuses an unknown key and a value of the wrong kind", () => {
    expect(Size.safeParse({ size: "Team", values: { nope: true } }).success).toBe(false);
    expect(Size.safeParse({ size: "Team", values: { release_lists: 3 } }).success).toBe(false);
  });
});

describe("Account", () => {
  const ov = (key: string, reason = "Pilot") => ({ key, value: true, reason, endsAt: null });
  it("refuses a key named twice and a blank reason", () => {
    expect(Account.safeParse({ account: "a", size: null, overrides: [ov("release_lists"), ov("release_lists")] }).success).toBe(false);
    expect(Account.safeParse({ account: "a", size: null, overrides: [ov("release_lists", "   ")] }).success).toBe(false);
    expect(Account.safeParse({ account: "a", size: null, overrides: [ov("release_lists")] }).success).toBe(true);
  });
});
