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

describe("scale letters and foreign digits", () => {
  const one = (message: string, value: number, style: "1,234.5" | "1.234,5" = "1,234.5") => checkProposedNumbers(ctx(message, style), [{ metric: "revenue", value }]);
  it("reads only k as a scale; M, bn and every other scale token are refused", () => {
    expect(one("Revenue 42k", 42_000)).toMatchObject({ ok: true, values: [{ token: "42k", display: "42,000", scaled: true }] });
    expect(one("Revenue 1.5k", 1_500)).toMatchObject({ ok: true });
    for (const w of ["1.5M", "1.5 M", "2 M", "1,5 bn", "4 b", "4 B", "4 t", "4 T", "4 tn", "4 Mio", "4 tausend"])
      expect([w, one(`Revenue ${w}`, 4)]).toEqual([w, expect.objectContaining({ ok: false, reason: "scale_unsupported" })]);
    // A lower-case m is no scale either; it is refused as no readable number (nothing is proposed).
    for (const w of ["1.5m", "1.5 m"]) expect(one(`Revenue ${w}`, 4)).toMatchObject({ ok: false });
  });
  it("asks about an ambiguous number that carries a scale", () => {
    expect(one("Revenue 1.234k", 1234)).toMatchObject({ ok: false, reason: "ambiguous_style" });
  });
  it("does not read superscripts, fractions or full-width digits as digits", () => {
    expect(one("Revenue 5\u00b2", 5)).toMatchObject({ ok: false });
    expect(one("Revenue 5\u00b2", 52).ok).toBe(false);
    expect(one("Revenue 5 \u00b2", 5).ok).toBe(false);
    expect(one("Revenue \u00bd", 0.5).ok).toBe(false);
    expect(one("Revenue 1\u00bd", 1).ok).toBe(false);
    expect(one("Revenue \uff14\uff12", 42).ok).toBe(false);
    expect(one("Revenue 4\uff12", 42).ok).toBe(false);
  });
  it("shows the token as typed, from the original message", () => {
    expect(one("REVENUE   42", 42)).toMatchObject({ ok: true, values: [{ token: "42" }] });
    expect(one("Revenue \u202242", 42)).toMatchObject({ ok: true });
  });
});

describe("fail closed on hidden marks and spacing", () => {
  const rev = (message: string, value: number) => checkProposedNumbers(ctx(message), [{ metric: "revenue", value }]);
  const gaps = ["  ", "\n", "\u200b", " \u200b", "\t \n"];
  it("refuses a scale or percent that follows odd spacing", () => {
    for (const g of gaps) {
      for (const v of [1.5, 1_500_000]) expect(rev(`Revenue 1.5${g}M`, v).ok).toBe(false);
      expect(rev(`Revenue 1,5${g}Mio`, 1.5).ok).toBe(false);
      expect(rev(`Revenue 12${g}%`, 12).ok).toBe(false);
      expect(checkProposedNumbers(ctx(`Churn 12${g}%`), [{ metric: "churn", value: 12 }]).ok).toBe(g === "  " || g === "\n" || g === "\t \n");
    }
  });
  it("does not read a number a hidden mark splits or whose sign it hides", () => {
    expect(rev("Revenue -\u200e5", -5).ok).toBe(false);
    expect(rev("Revenue -\u200e5", 5).ok).toBe(false);
    expect(rev("4\u200b2 Revenue", 42).ok).toBe(false);
    expect(rev("4\u200b2 Revenue", 4).ok).toBe(false);
    expect(rev("4\u200b2 Revenue", 2).ok).toBe(false);
    expect(rev("Revenue \u200b42", 42).ok).toBe(false);
  });
  it("matches names per letter with its accent, however the accent is written", () => {
    const m: CheckMetric[] = [
      { key: "resume", names: ["Resume"], percent: false },
      { key: "accent", names: ["R\u00e9sum\u00e9"], percent: false },
    ];
    const c = (message: string) => ({ ...ctx(message), metrics: m });
    expect(checkProposedNumbers(c("Re\u0301sume\u0301 5"), [{ metric: "accent", value: 5 }]).ok).toBe(true);
    expect(checkProposedNumbers(c("Re\u0301sume\u0301 5"), [{ metric: "resume", value: 5 }])).toMatchObject({ ok: false, reason: "metric_not_named" });
    expect(checkProposedNumbers(c("R\u00e9sum\u00e9 5"), [{ metric: "accent", value: 5 }]).ok).toBe(true);
    expect(checkProposedNumbers(c("Resume 5"), [{ metric: "accent", value: 5 }])).toMatchObject({ ok: false, reason: "metric_not_named" });
    expect(checkProposedNumbers(c("Resume\u0301 5"), [{ metric: "resume", value: 5 }])).toMatchObject({ ok: false, reason: "metric_not_named" });
    expect(checkNamedTarget("undo Re\u0301sume\u0301", [{ key: "resume", names: ["Resume"] }, { key: "accent", names: ["R\u00e9sum\u00e9"] }], "resume")).toMatchObject({ ok: false });
  });
  it("treats every invisible or combining character like a hidden mark", () => {
    const marks = ["\u00ad", "\u034f", "\u061c", "\ufe0f", "\u{e0020}", "\u0301"];
    for (const x of marks) {
      expect(rev(`Revenue -${x}5`, -5).ok).toBe(false);
      expect(rev(`Revenue -${x}5`, 5).ok).toBe(false);
      expect(rev(`4${x}2 Revenue`, 42).ok).toBe(false);
      expect(rev(`Revenue 1.5${x}M`, 1_500_000).ok).toBe(false);
      expect(rev(`Revenue 1.5${x}M`, 1.5).ok).toBe(false);
      expect(checkProposedNumbers(ctx(`Churn 12${x}%`), [{ metric: "churn", value: 12 }]).ok).toBe(false);
      expect(rev(`Revenue 5${x}`, 5).ok).toBe(false);
    }
  });
  it("applies the same word boundary before and after a name", () => {
    expect(rev("\u20dd" + "Revenue 5", 5)).toMatchObject({ ok: false, reason: "metric_not_named" });
    expect(rev("Revenue\u20dd 5", 5)).toMatchObject({ ok: false, reason: "metric_not_named" });
    expect(checkNamedTarget("undo \u20ddRevenue", [{ key: "revenue", names: ["Revenue"] }], "revenue")).toMatchObject({ ok: false });
    expect(rev("Revenue 5", 5).ok).toBe(true);
  });
  it("reads twice and refuses where the readings differ", () => {
    expect(rev("Revenue 1.5 \u0301M", 1.5).ok).toBe(false);
    expect(rev("Revenue 1.5 \u0301M", 1_500_000).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn 12 \u0301%"), [{ metric: "churn", value: 12 }]).ok).toBe(false);
    expect(rev("Revenue -\u200b 5", 5).ok).toBe(false);
    expect(rev("Revenue - 5", 5).ok).toBe(false);
    expect(rev("Revenue 1.5 tau\u00adsend", 1.5).ok).toBe(false);
    expect(rev("Revenue 1.5 mil\u200blion", 1.5).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn 12 per\u00adcent"), [{ metric: "churn", value: 12 }]).ok).toBe(false);
    expect(rev("Revenue 1.5 per\u00adcent", 1.5).ok).toBe(false);
  });
  it("still accepts accents, emoji and joiners that change nothing", () => {
    expect(rev("R\u00e9sum\u00e9 and Revenue 5", 5).ok).toBe(true);
    expect(rev("Revenue 5 \u{1F44D}\ufe0f", 5).ok).toBe(true);
    expect(rev("Revenue 5 \u{1F468}\u200d\u{1F469} done", 5).ok).toBe(true);
    expect(rev("Re\u0301venue is not it, Revenue 5", 5).ok).toBe(true);
  });
  it("refuses a sign that can be told apart only by its look, and a bracketed number", () => {
    for (const m of ["-\u20ac5", "- $5", "\u20135", "\u20145", "\ufe635", "\uff0d5", "\u2212 EUR 5", "- EUR 5"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    expect(rev("Revenue (5)", 5).ok).toBe(false);
    expect(rev("Revenue ($5)", 5).ok).toBe(false);
    expect(rev("Revenue \u20ac5", 5).ok).toBe(true);
    expect(rev("Revenue $ 5", 5).ok).toBe(true);
    expect(rev("Revenue EUR 5", 5).ok).toBe(true);
    expect(rev("Revenue 5", 5).ok).toBe(true);
  });
  it("accepts an amount only in an allowed shape", () => {
    for (const m of ["-US$5", "-A$5", "-eur 5", "(US$5)", "5-", "5 EUR-", "+5"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    for (const m of ["-US$5", "-A$5", "-eur 5", "5-", "5 EUR-"]) expect(rev(`Revenue ${m}`, -5).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn (5%)"), [{ metric: "churn", value: 5 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn (5 percent)"), [{ metric: "churn", value: 5 }]).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn 5%"), [{ metric: "churn", value: 5 }]).ok).toBe(true);
    for (const m of ["5", "\u20ac5", "5 EUR", "US$5", "EUR 5", "$ 5", "5,"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(true);
    expect(rev("Revenue: 5", 5).ok).toBe(true);
    expect(rev("Revenue:5", 5).ok).toBe(true);
    expect(rev("Revenue -5", -5)).toMatchObject({ ok: true, values: [{ value: -5, token: "-5" }] });
    expect(rev("Revenue \u20ac-5", -5).ok).toBe(true);
    expect(rev("Revenue 1,234.50", 1234.5).ok).toBe(true);
    expect(checkProposedNumbers(ctx("Revenue 1.234,50", "1.234,5"), [{ metric: "revenue", value: 1234.5 }]).ok).toBe(true);
  });
  it("looks past a currency word on both sides for a sign, and refuses negation words", () => {
    for (const m of ["- eur 5", "- US$ 5", "- A$ 5", "5 EUR -", "5 eur -", "minus 5", "Minus EUR 5", "negativ 5", "negative $ 5"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    for (const m of ["5 mln", "5 mil", "5 mio", "5 mrd", "5 tsd"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    expect(checkProposedNumbers(ctx("Churn 5 pct"), [{ metric: "churn", value: 5 }]).ok).toBe(true);
    expect(rev("Revenue 5 pct", 5)).toMatchObject({ ok: false, reason: "percent_not_allowed" });
    expect(rev("Revenue 5 abc", 5).ok).toBe(true);
    expect(rev("Revenue 5abc", 5).ok).toBe(false);
    expect(rev("Revenue eur 5", 5).ok).toBe(true);
  });
  it("accepts a Metric's own unit behind its number, and no other (#3309)", () => {
    const units: CheckMetric[] = [
      { key: "parts", names: ["Parts"], percent: false, unit: "pcs" },
      { key: "revenue", names: ["Revenue"], percent: false, unit: "€" },
      { key: "length", names: ["Length"], percent: false, unit: "m" },
    ];
    const one = (message: string, metric: string) => checkProposedNumbers({ ...ctx(message), metrics: units }, [{ metric, value: 5 }]);
    expect(one("Parts 5pcs", "parts").ok).toBe(true);
    expect(one("Parts 5 pcs.", "parts").ok).toBe(true);
    expect(one("Revenue 5€", "revenue").ok).toBe(true);
    expect(one("Revenue 5pcs", "revenue").ok).toBe(false);
    expect(one("Parts 5€", "parts").ok).toBe(false);
    expect(one("Parts 5kg", "parts").ok).toBe(false);
    // "m" may be metres or millions: still refused.
    expect(one("Length 5 m", "length").ok).toBe(false);
    for (const m of ["Parts 5pcs Mio", "Parts 5pcs k", "Parts 5pcs EUR Mio", "Parts 5 pcs Mio", "Parts 5 pcs k"]) expect(one(m, "parts").ok, m).toBe(false);
  });
  it("knows every ISO 4217 code, so a sign before one is not dropped (#3309)", () => {
    for (const m of ["- VND 5", "- TWD 5", "-VND 5", "5 VND -", "(VND 5)", "- ALL 5", "minus KES 5"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    for (const m of ["VND 5", "5 TWD", "US$5"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(true);
    for (const m of ["top5", "5all", "5TWD"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
  });
  it("refuses negation behind the number or in the label, in the product languages (#3309)", () => {
    for (const m of ["Revenue 5 negative", "Revenue 5 EUR minus", "Revenue 5, negative.", "Revenue minus:5", "Revenue minus=5", "Revenue minus= 5", "Revenue 5 negativo", "Revenue negatieve 5", "Revenue 5 négative", "Revenue min 5", "Revenue negativer 5", "Revenue 5 mi\u00adnus"]) expect(rev(m, 5).ok).toBe(false);
    expect(rev("Revenue 5 min", 5).ok).toBe(true);
    const named: CheckMetric[] = [...metrics, { key: "bad", names: ["Negative reviews"], percent: false }];
    expect(checkProposedNumbers({ ...ctx("Revenue 5, Negative reviews 3"), metrics: named }, [{ metric: "revenue", value: 5 }, { metric: "bad", value: 3 }]).ok).toBe(true);
  });
  it("refuses a scale behind a currency (#3309)", () => {
    for (const m of ["5 EUR Mio", "5 € mln", "5 USD k", "5€ Mio", "5 EUR millón", "5 miljoen", "5 EUR duizend", "5 mila", "5 miles de euros", "5 EUR miles de euros", "5 hundred", "5 EUR Mi\u00ado"]) expect(rev(`Revenue ${m}`, 5).ok).toBe(false);
    expect(rev("Revenue 5 EUR Mio", 5)).toMatchObject({ reason: "scale_unsupported" });
    expect(rev("Revenue 5 miles", 5).ok).toBe(true);
  });
  it("says so where a dash could be a minus or a separator (#3309)", () => {
    expect(rev("Revenue - 5", 5)).toMatchObject({ ok: false, reason: "dash_unclear" });
    expect(rev("Revenue - 5", -5)).toMatchObject({ ok: false, reason: "dash_unclear" });
    expect(rev("Revenue 42 - Orders 17", 42)).toMatchObject({ ok: false, reason: "dash_unclear" });
  });
  it("refuses trillion in the product languages, lakhs and crores", () => {
    for (const m of ["5 trillion", "5 Trillionen", "5 EUR trillion", "5 trillón", "5 triljoen", "5 bilione", "5 bilioni", "5 lakhs", "5 crores"]) expect(rev(`Revenue ${m}`, 5), m).toMatchObject({ ok: false, reason: "scale_unsupported" });
  });
  it("sees a scale behind a currency code that holds the same letters", () => {
    for (const m of ["5 MXN M", "5 HKD K", "5 mkd k", "5 TRY T", "5 THB B", "5 BRL B"]) expect(rev(`Revenue ${m}`, 5).ok, m).toBe(false);
    const units: CheckMetric[] = [{ key: "parts", names: ["Parts"], percent: false, unit: "pcs" }];
    for (const m of ["Parts 5 pcs HKD K", "Parts 5 pcs negative", "Parts 5 pcs -", "Parts 5pcs -", "Parts 5 pcs EUR minus"]) expect(checkProposedNumbers({ ...ctx(m), metrics: units }, [{ metric: "parts", value: 5 }]).ok, m).toBe(false);
  });
  it("takes a scaled currency only when it is the Metric's own unit", () => {
    for (const m of ["5 TEUR", "T€ 5", "k€ 5", "TEUR 5", "5 k€", "€k 5", "Mio € 5", "T€5", "5 MEUR"]) expect(rev(`Revenue ${m}`, 5).ok, m).toBe(false);
    const units: CheckMetric[] = [{ key: "revenue", names: ["Revenue"], percent: false, unit: "TEUR" }];
    for (const m of ["Revenue 5 TEUR", "Revenue TEUR 5", "Revenue 5TEUR"]) expect(checkProposedNumbers({ ...ctx(m), metrics: units }, [{ metric: "revenue", value: 5 }]).ok, m).toBe(true);
  });
  it("refuses another currency than the Metric's unit", () => {
    const units: CheckMetric[] = [
      { key: "revenue", names: ["Revenue"], percent: false, unit: "€" },
      { key: "orders", names: ["Orders"], percent: false, unit: "$" },
    ];
    const one = (m: string, metric: string) => checkProposedNumbers({ ...ctx(m), metrics: units }, [{ metric, value: 5 }]);
    for (const m of ["Revenue 5 USD", "Revenue $5", "Revenue USD 5", "Revenue 5 usd", "Revenue £ 5"]) expect(one(m, "revenue"), m).toMatchObject({ ok: false, reason: "currency_differs", unit: "€" });
    for (const m of ["Revenue 5 €", "Revenue EUR 5", "Revenue €5", "Revenue 5 all"]) expect(one(m, "revenue").ok, m).toBe(true);
    for (const m of ["Orders 5 USD", "Orders US$5", "Orders 5 AUD"]) expect(one(m, "orders").ok, m).toBe(true);
    expect(one("Orders 5 EUR", "orders")).toMatchObject({ ok: false, reason: "currency_differs" });
    expect(checkProposedNumbers({ ...ctx("Revenue 5, $ 3 Orders"), metrics: units }, [{ metric: "revenue", value: 5 }]).ok).toBe(true);
  });
});
