// Feature Access push shapes (spec 0081): a partial plan is fine, an unknown key, a repeated key or a blank reason is not.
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

describe("-1 is no limit", () => {
  const sizeWith = (v: number) => Size.safeParse({ size: "Team", values: { workspace_metrics: v } }).success;
  it("accepts -1 and 0, and still refuses -2, a fraction and more than 1,000,000,000", () => {
    for (const ok of [-1, 0, 5, 1_000_000_000]) expect(sizeWith(ok)).toBe(true);
    for (const bad of [-2, 1.5, 1e10]) expect(sizeWith(bad)).toBe(false);
    const ov = (value: number) => Account.safeParse({ account: "a", size: null, overrides: [{ key: "workspace_metrics", value, reason: "Pilot", endsAt: null }] }).success;
    expect(ov(-1)).toBe(true);
    expect(ov(-2)).toBe(false);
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
