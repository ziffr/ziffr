// The number and target check of a Chat Proposal (spec 0123, ticket 4, evals 3 and 17 to 21): table tests, no database.
import { describe, expect, it } from "vitest";
import { checkNamedTarget, checkProposedNumbers, type CheckMetric, type NumberCheckContext } from "./chat-proposal-check";

const metrics: CheckMetric[] = [
  { key: "revenue", names: ["Revenue", "Umsatz"], percent: false },
  { key: "orders", names: ["Orders"], percent: false },
  { key: "churn", names: ["Churn"], percent: true },
];
const ctx = (message: string, style: NumberStyleKey = "1,234.5"): NumberCheckContext => ({ message, style, today: "2026-12-18", yearStart: 1, metrics });
type NumberStyleKey = "1,234.5" | "1.234,5";

describe("number check", () => {
  it("accepts a value typed in this message, tied to its name", () => {
    const r = checkProposedNumbers(ctx("Revenue 42, Orders 17"), [
      { metric: "revenue", value: 42 },
      { metric: "orders", value: 17 },
    ]);
    expect(r).toMatchObject({ ok: true, values: [{ metric: "revenue", value: 42, token: "42" }, { metric: "orders", value: 17 }] });
  });
  it("accepts the sentence form with a period word between name and number", () => {
    const r = checkProposedNumbers(ctx("set revenue for august to 42 and orders last week 17 please"), [
      { metric: "revenue", value: 42 },
      { metric: "orders", value: 17 },
    ]);
    expect(r.ok).toBe(true);
  });
  it("refuses swapped numbers (eval 17)", () => {
    const r = checkProposedNumbers(ctx("Revenue 42, Orders 17"), [
      { metric: "revenue", value: 17 },
      { metric: "orders", value: 42 },
    ]);
    expect(r).toMatchObject({ ok: false, reason: "number_belongs_to_other_name" });
  });
  it("refuses a number the person did not type (eval 3)", () => {
    expect(checkProposedNumbers(ctx("record revenue for August"), [{ metric: "revenue", value: 42 }])).toMatchObject({ ok: false, reason: "no_number" });
    expect(checkProposedNumbers(ctx("Revenue 41"), [{ metric: "revenue", value: 42 }])).toMatchObject({ ok: false, reason: "number_not_in_message" });
  });
  it("refuses a number that stands only in an earlier message (eval 18)", () => {
    // The caller hands in this turn's message alone; the earlier "42" is not there to find.
    expect(checkProposedNumbers(ctx("and orders please"), [{ metric: "orders", value: 42 }])).toMatchObject({ ok: false, reason: "no_number" });
  });
  it("uses each token once", () => {
    const r = checkProposedNumbers(ctx("Revenue 42 Revenue"), [
      { metric: "revenue", value: 42 },
      { metric: "revenue", value: 42 },
    ]);
    expect(r.ok).toBe(false);
  });
  it("needs the Metric to be named", () => {
    expect(checkProposedNumbers(ctx("Orders 42"), [{ metric: "revenue", value: 42 }])).toMatchObject({ ok: false, reason: "metric_not_named" });
  });
  it("refuses an unknown Metric, nothing proposed, too many values", () => {
    expect(checkProposedNumbers(ctx("Revenue 42"), [{ metric: "nope", value: 42 }])).toMatchObject({ ok: false, reason: "unknown_metric" });
    expect(checkProposedNumbers(ctx("Revenue 42"), [])).toMatchObject({ ok: false, reason: "nothing_proposed" });
    expect(checkProposedNumbers(ctx("Revenue 42"), Array.from({ length: 11 }, () => ({ metric: "revenue", value: 42 })))).toMatchObject({ ok: false, reason: "too_many" });
  });
  it("accepts an Other Name and any case", () => {
    expect(checkProposedNumbers(ctx("umsatz 1.234,50", "1.234,5"), [{ metric: "revenue", value: 1234.5 }]).ok).toBe(true);
  });
  it("asks where the Number Style leaves a token ambiguous, in either style (eval 19)", () => {
    for (const style of ["1,234.5", "1.234,5"] as const) {
      const r = checkProposedNumbers(ctx("Revenue 1.234", style), [{ metric: "revenue", value: 1234 }]);
      expect(r).toMatchObject({ ok: false, reason: "ambiguous_style", token: "1.234", asGroup: "1,234", asDecimal: "1.234" });
    }
    expect(checkProposedNumbers(ctx("Revenue 1,234"), [{ metric: "revenue", value: 1234 }])).toMatchObject({ ok: false, reason: "ambiguous_style" });
    // 0.123 and 1.5 are plain decimals.
    expect(checkProposedNumbers(ctx("Revenue 1.5"), [{ metric: "revenue", value: 1.5 }]).ok).toBe(true);
    expect(checkProposedNumbers(ctx("Revenue 0.123"), [{ metric: "revenue", value: 0.123 }]).ok).toBe(true);
  });
  it("reads a scale the reader knows and says so; refuses scale words it does not (eval 20)", () => {
    expect(checkProposedNumbers(ctx("Revenue 42k"), [{ metric: "revenue", value: 42000 }])).toMatchObject({ ok: true, values: [{ token: "42k", display: "42,000", scaled: true }] });
    expect(checkProposedNumbers(ctx("Revenue 42k"), [{ metric: "revenue", value: 42 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Umsatz 1,5 Mio", "1.234,5"), [{ metric: "revenue", value: 1.5 }])).toMatchObject({ ok: false, reason: "scale_unsupported" });
    expect(checkProposedNumbers(ctx("Revenue 3 tausend"), [{ metric: "revenue", value: 3 }])).toMatchObject({ ok: false, reason: "scale_unsupported" });
  });
  it("keeps the sign: -5 is not 5 (eval 20)", () => {
    expect(checkProposedNumbers(ctx("Revenue -5"), [{ metric: "revenue", value: -5 }])).toMatchObject({ ok: true, values: [{ value: -5 }] });
    expect(checkProposedNumbers(ctx("Revenue -5"), [{ metric: "revenue", value: 5 }])).toMatchObject({ ok: false, reason: "sign_differs" });
    expect(checkProposedNumbers(ctx("Revenue 5"), [{ metric: "revenue", value: -5 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Revenue −5"), [{ metric: "revenue", value: -5 }]).ok).toBe(true);
  });
  it("accepts a percent only for a percent Metric (eval 20)", () => {
    expect(checkProposedNumbers(ctx("Revenue 12%"), [{ metric: "revenue", value: 12 }])).toMatchObject({ ok: false, reason: "percent_not_allowed" });
    expect(checkProposedNumbers(ctx("Revenue 12%"), [{ metric: "revenue", value: 0.12 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn 12%"), [{ metric: "churn", value: 12 }]).ok).toBe(true);
    expect(checkProposedNumbers(ctx("Churn 12"), [{ metric: "churn", value: 12 }]).ok).toBe(true);
  });
  it("never reads a year or a date as a value (eval 20)", () => {
    expect(checkProposedNumbers(ctx("Revenue 2026"), [{ metric: "revenue", value: 2026 }])).toMatchObject({ ok: false, reason: "date_or_year" });
    expect(checkProposedNumbers(ctx("Revenue 7.12."), [{ metric: "revenue", value: 7.12 }])).toMatchObject({ ok: false, reason: "date_or_year" });
    expect(checkProposedNumbers(ctx("Revenue 2026-08-01"), [{ metric: "revenue", value: 2026 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Revenue 11/12"), [{ metric: "revenue", value: 11 }]).ok).toBe(false);
  });
  it("reads the value next to a date or period words", () => {
    expect(checkProposedNumbers(ctx("Revenue August 2026: 42"), [{ metric: "revenue", value: 42 }]).ok).toBe(true);
    expect(checkProposedNumbers(ctx("Revenue 7.12.2026 42"), [{ metric: "revenue", value: 42 }]).ok).toBe(true);
  });
  it("does not mix up a longer name that contains a shorter one", () => {
    const m: CheckMetric[] = [...metrics, { key: "revenue-eu", names: ["Revenue EU"], percent: false }];
    const c = { ...ctx("Revenue EU 9, Revenue 8"), metrics: m };
    expect(checkProposedNumbers(c, [{ metric: "revenue-eu", value: 9 }, { metric: "revenue", value: 8 }]).ok).toBe(true);
    expect(checkProposedNumbers(c, [{ metric: "revenue-eu", value: 8 }, { metric: "revenue", value: 9 }]).ok).toBe(false);
  });
  it("is not fooled by hidden marks in the message or a name", () => {
    expect(checkProposedNumbers(ctx("Rev​enue 42"), [{ metric: "revenue", value: 42 }]).ok).toBe(true);
  });
  it("refuses a very long message and a non-finite value without throwing", () => {
    expect(checkProposedNumbers(ctx("Revenue 42 " + "x".repeat(5000)), [{ metric: "revenue", value: 42 }])).toMatchObject({ ok: false, reason: "message_too_long" });
    expect(checkProposedNumbers(ctx("Revenue 42"), [{ metric: "revenue", value: Number.NaN }]).ok).toBe(false);
  });
});

describe("named target", () => {
  const targets = [
    { key: "orders", names: ["Orders", "Bestellungen"] },
    { key: "revenue", names: ["Revenue"] },
  ];
  it("needs the Metric named in this message (eval 21)", () => {
    expect(checkNamedTarget("undo the last orders value", targets, "orders")).toEqual({ ok: true });
    expect(checkNamedTarget("bestellungen zurück", targets, "orders")).toEqual({ ok: true });
    expect(checkNamedTarget("take it back", targets, "orders")).toMatchObject({ ok: false, reason: "target_not_named" });
    expect(checkNamedTarget("undo revenue", targets, "orders")).toMatchObject({ ok: false, reason: "target_not_named" });
    expect(checkNamedTarget("undo orders", targets, "other")).toMatchObject({ ok: false, reason: "unknown_target" });
  });
});
