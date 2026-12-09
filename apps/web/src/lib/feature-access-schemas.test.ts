// Feature Access push shapes (spec 0081): a partial plan is fine, an unknown key, a repeated key or a blank reason is not.
import { describe, expect, it } from "vitest";
import { Account, OrganisationAccess, Size } from "./feature-access-schemas";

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

const body = (extra: Record<string, unknown>) => OrganisationAccess.safeParse({ size: "Team", overrides: [], ...extra }).success;

describe("the Organisation plan body", () => {
  it("takes a coming change or an end, by day or time", () => {
    expect(body({})).toBe(true);
    expect(body({ scheduled: null })).toBe(true);
    expect(body({ scheduled: { size: "Founder", on: "2027-01-31" } })).toBe(true);
    expect(body({ scheduled: { size: null, on: "2027-01-31T23:00:00Z" } })).toBe(true);
  });

  it("takes how often a coming plan is paid, with a plan name only", () => {
    for (const interval of ["month", "year"]) expect(body({ scheduled: { size: "Founder", on: "2027-01-31", interval } })).toBe(true);
    for (const interval of ["week", "", null, 1]) expect(body({ scheduled: { size: "Founder", on: "2027-01-31", interval } })).toBe(false);
    expect(body({ scheduled: { size: null, on: "2027-01-31", interval: "month" } })).toBe(false);
  });

  it("refuses anything else, and any field it does not know", () => {
    expect(body({ scheduled: { size: null } })).toBe(false);
    expect(body({ scheduled: { on: "2027-01-31" } })).toBe(false);
    expect(body({ scheduled: { size: "<b>", on: "2027-01-31" } })).toBe(false);
    expect(body({ scheduled: { size: null, on: "31.01.2027" } })).toBe(false);
    expect(body({ scheduled: { size: null, on: "2027-01-31", price: 1 } })).toBe(false);
    // The body was already strict before this field, so a version without it answers 400 to a call that carries it.
    expect(body({ unknown: null })).toBe(false);
  });

  it("takes a payment problem with a real day only", () => {
    expect(body({ paymentProblem: null })).toBe(true);
    expect(body({ paymentProblem: { endsOn: "2027-01-31" } })).toBe(true);
    for (const bad of [{}, { endsOn: "2027-02-30" }, { endsOn: "2027-01-31T00:00:00Z" }, { endsOn: null }, { endsOn: "2027-01-31", amount: 1 }, true]) {
      expect(body({ paymentProblem: bad })).toBe(false);
    }
  });
});
