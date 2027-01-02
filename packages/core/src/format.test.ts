import { describe, expect, it, vi } from "vitest";
import { axisLabels, changesInPoints, compactValue, formatChange, formatPoints, MAX_AXIS_TICKS, MINUS, niceAxis, formatDate, formatExact, formatNumber, formatPercent, formatValue, longUnit, tickUnit, targetAxis, targetStatus, targetText, type ValueUnit } from "./format";
import { NUMBER_STYLES, type NumberStyle } from "./number-style";
import { readNumber } from "./numbers";
import { metric } from "./test/fixtures";
import { isUnitPosition, keptUnit, moneyUnit, UNIT_POSITIONS } from "./units";

const NB = " ";
const eur: ValueUnit = { unit: "€", unit_position: "after", decimals: 0 };
const usd: ValueUnit = { unit: "$", unit_position: "before", decimals: 2 };
const chf: ValueUnit = { unit: "CHF ", unit_position: "before", decimals: 0 };
const days: ValueUnit = { unit: "d", unit_position: "after", decimals: 1 };
const plain: ValueUnit = { unit: "", unit_position: "after", decimals: 0 };
const pct: ValueUnit = { unit: "%", unit_position: "after", decimals: 1 };

// Writing (spec 0022): values, units, sides, decimals and Number Styles to their text.
const WRITTEN: [ValueUnit, number, NumberStyle, string][] = [
  [eur, 118941, "1,234.5", "118,941 €"],
  [eur, 118941, "1.234,5", "118.941 €"],
  [eur, 118941, "1 234,5", `118${NB}941 €`],
  [eur, 118941, "1'234.5", "118'941 €"],
  [usd, 1200, "1,234.5", "$1,200.00"],
  [usd, 1200, "1.234,5", "$1.200,00"],
  [usd, -1200.5, "1,234.5", "−$1,200.50"],
  [chf, 1200, "1'234.5", "CHF 1'200"],
  [days, 12, "1,234.5", "12.0 d"],
  [days, 12.25, "1.234,5", "12,3 d"],
  [pct, 12.5, "1,234.5", "12.5 %"],
  [pct, 12.5, "1 234,5", "12,5 %"],
  [pct, -6.5, "1,234.5", "−6.5 %"],
  [plain, 1234567.891, "1,234.5", "1,234,568"],
  [{ ...plain, decimals: 3 }, 1234.5678, "1.234,5", "1.234,568"],
  [plain, -0.4, "1,234.5", "0"],
  [{ ...plain, decimals: 1 }, -0.04, "1.234,5", "0,0"],
  [plain, 0, "1,234.5", "0"],
  [plain, 999, "1,234.5", "999"],
  [plain, 1e15, "1,234.5", "1,000,000,000,000,000"],
  [{ ...plain, decimals: 6 }, 0.000001, "1,234.5", "0.000001"],
  [{ ...plain, decimals: 2 }, 0.000001, "1,234.5", "0.00"],
];

describe("formatExact", () => {
  it("never rounds what was recorded to the Metric's decimals", () => {
    const money: ValueUnit = { unit: "€", decimals: 0, unit_position: "after" };
    const style = NUMBER_STYLES[0]!;
    expect(formatExact(money, 12500.5, style)).toBe(formatValue({ ...money, decimals: 1 }, 12500.5, style));
    expect(formatExact(money, 12500, style)).toBe(formatValue(money, 12500, style));
    expect(formatExact(money, 0.1 + 0.2, style)).toBe(formatValue({ ...money, decimals: 1 }, 0.3, style));
    // Not a number is written as formatValue writes it.
    expect(formatExact(money, Number.NaN, style)).toBe(formatValue(money, Number.NaN, style));
  });
});

describe("formatValue", () => {
  it.each(WRITTEN)("writes %j, %d in %s as %s", (m, v, style, text) => {
    expect(formatValue(m, v, style)).toBe(text);
  });
  it("writes a dash for no value and for one that is not finite, never ∞ or NaN", () => {
    for (const v of [null, undefined, Number.NaN, Infinity, -Infinity]) expect(formatValue(eur, v, "1,234.5")).toBe("–");
  });
  it("adds nothing for the format: the unit alone stands next to the number", () => {
    expect(formatValue(metric({ format: "currency", unit: "" }), 5, "1,234.5")).toBe("5");
    expect(formatValue(metric({ format: "percent", unit: "pts", decimals: 1 }), 5, "1,234.5")).toBe("5.0 pts");
  });
});

describe("compactValue", () => {
  const cases: [ValueUnit, number, NumberStyle, string][] = [
    [eur, 9999, "1,234.5", "9,999 €"],
    [eur, 10000, "1,234.5", "10k €"],
    [eur, 12345, "1,234.5", "12.3k €"],
    [eur, 12345, "1.234,5", "12,3k €"],
    [eur, 126000, "1,234.5", "126k €"],
    [eur, 126400, "1,234.5", "126k €"],
    [plain, 99949, "1,234.5", "99.9k"],
    [plain, 99950, "1,234.5", "100k"],
    [plain, 999499, "1,234.5", "999k"],
    [plain, 999500, "1,234.5", "1M"],
    [plain, 1234567, "1,234.5", "1.2M"],
    [plain, 1234567, "1 234,5", "1,2M"],
    [usd, 1234567, "1,234.5", "$1.2M"],
    [usd, -1234567, "1,234.5", "−$1.2M"],
    [{ ...plain, unit: "pc" }, 12000, "1,234.5", "12k pc"],
    [pct, 12.5, "1,234.5", "12.5 %"],
    [plain, 2_500_000_000, "1.234,5", "2,5bn"],
  ];
  it.each(cases)("shortens %j, %d in %s to %s", (m, v, style, text) => {
    expect(compactValue(m, v, style)).toBe(text);
  });
  it("never writes 1000k and gives neighbouring ticks different labels", () => {
    for (let v = 10_000; v < 2_000_000; v += 2_500) expect(compactValue(plain, v, "1,234.5")).not.toMatch(/^1000k/);
    const ticks = [10_000, 12_500, 15_000, 17_500, 20_000].map((v) => compactValue(plain, v, "1,234.5"));
    expect(new Set(ticks).size).toBe(ticks.length);
  });
  it("writes a dash for a value that is not finite", () => {
    expect(compactValue(eur, Infinity, "1,234.5")).toBe("–");
  });
});

describe("a change of a share", () => {
  it("is said in points only for a Metric whose values are percentages", () => {
    expect(changesInPoints({ format: "percent" })).toBe(true);
    expect(changesInPoints({ unit: "%" })).toBe(true);
    expect(changesInPoints({ unit: "€" })).toBe(false);
    expect(changesInPoints({})).toBe(false);
  });
  it("writes signed points in the Number Style", () => {
    expect(formatPoints(-28.6, 1, "1,234.5")).toBe("−28.6 pts");
    expect(formatPoints(1, 1, "1.234,5")).toBe("+1,0 pts");
    expect(formatPoints(0, 0, "1,234.5")).toBe("±0 pts");
  });
});

describe("formatChange", () => {
  it("writes every change one way, in the style", () => {
    expect(formatChange(12, "1,234.5")).toBe("+12.0 %");
    expect(formatChange(-3.45, "1.234,5")).toBe("−3,5 %");
    expect(formatChange(0, "1,234.5")).toBe("±0.0 %");
    expect(formatChange(-0.04, "1,234.5")).toBe("±0.0 %");
    expect(formatChange(1234.5, "1'234.5")).toBe("+1'234.5 %");
    expect(formatChange(-12, "1,234.5", { signed: false })).toBe("12.0 %");
    for (const v of [null, undefined, Number.NaN, -Infinity]) expect(formatChange(v, "1,234.5")).toBe("–");
  });
  it("writes shares in percent with the decimals asked for", () => {
    expect(formatPercent(96.44, "1.234,5")).toBe("96,4 %");
    expect(formatPercent(96.44, "1,234.5", 0)).toBe("96 %");
  });
});

describe("formatNumber", () => {
  it("writes digits in the style, without group marks when asked", () => {
    expect(formatNumber(1234.5, 1, "1.234,5")).toBe("1.234,5");
    expect(formatNumber(1234.5, 1, "1.234,5", { group: false })).toBe("1234,5");
    expect(formatNumber(-1234.5, 2, "1,234.5", { group: false })).toBe("-1234.50");
    expect(formatNumber(1234567, 0, "1 234,5", {}).split(/\s/)).toEqual(["1", "234", "567"]);
    expect(formatNumber(-0.004, 2, "1,234.5")).toBe("0.00");
  });
  it("writes a dash for no number", () => {
    for (const v of [null, undefined, Number.NaN, Infinity, -Infinity]) expect(formatNumber(v, 2, "1,234.5")).toBe("–");
  });
  it("writes one minus sign for people and the ASCII minus for files, and both read back as the same number (#184)", () => {
    expect(MINUS).toBe("\u2212");
    expect(formatNumber(-1234.5, 1, "1,234.5")).toBe("−1,234.5");
    expect(formatValue({ unit: "€", unit_position: "after", decimals: 0 }, -1200, "1.234,5")).toBe("−1.200 €");
    expect(compactValue({ unit: "", unit_position: "after", decimals: 0 }, -12_300, "1,234.5")).toBe("−12.3k");
    expect(formatChange(-3.5, "1,234.5")).toBe("−3.5 %");
    expect(axisLabels({ unit: "", unit_position: "after", decimals: 0 }, [-20_000, 0, 20_000], 20_000, "1,234.5")).toEqual(["−20k", "0", "20k"]);
    for (const s of NUMBER_STYLES) {
      const shown = formatNumber(-1234.5, 1, s);
      const filed = formatNumber(-1234.5, 1, s, { group: false });
      expect(shown.startsWith(MINUS) && !shown.includes("-")).toBe(true);
      expect(filed.startsWith("-") && !filed.includes(MINUS)).toBe(true);
      expect(readNumber(shown, s)).toBe(-1234.5);
      expect(readNumber(filed, s)).toBe(-1234.5);
    }
  });
  it("writes the same digits in every style, only the marks differ", () => {
    for (const s of NUMBER_STYLES) expect(formatNumber(1234.5, 1, s).replace(/\D/g, "")).toBe("12345");
  });
});

describe("units", () => {
  it("proposes the unit of a new money Metric from the Workspace Profile's currency", () => {
    expect(moneyUnit("EUR")).toEqual({ unit: "€", unit_position: "after" });
    expect(moneyUnit("USD")).toEqual({ unit: "$", unit_position: "before" });
    expect(moneyUnit("CHF")).toEqual({ unit: "CHF ", unit_position: "before" });
    expect(moneyUnit("GBP")).toEqual({ unit: "GBP ", unit_position: "before" });
    expect(moneyUnit(null)).toEqual({ unit: "€", unit_position: "after" });
  });
  it("gives a Metric kept before units had a side the unit its format used to add", () => {
    const old = { unit: "", format: "currency" as const, decimals: 0 };
    expect(formatValue(keptUnit(old), 1200, "1,234.5")).toBe("1,200 €");
    expect(keptUnit({ unit: "", format: "percent" as const })).toMatchObject({ unit: "%", unit_position: "after" });
    expect(keptUnit({ unit: "", format: "number" as const })).toMatchObject({ unit: "", unit_position: "after" });
    expect(keptUnit({ unit: "d", format: "number" as const, unit_position: "before" as const })).toMatchObject({ unit: "d", unit_position: "before" });
  });
  it("knows the two sides a unit stands on, and nothing else", () => {
    expect(UNIT_POSITIONS.map(isUnitPosition)).toEqual([true, true]);
    for (const bad of ["", "Before", "left", null, undefined, 0]) expect(isUnitPosition(bad)).toBe(false);
  });
});

describe("format", () => {
  it("writes a target in the style", () => {
    expect(targetText(metric({ target_min: 1000, target_max: 2000 }), "1.234,5")).toBe("1.000 € – 2.000 €");
    expect(targetText(metric({ target_min: null, target_max: null }), "1,234.5")).toBe("No target");
    expect(targetText(metric({ target_min: 100, target_max: 100 }), "1,234.5")).toBe("= 100 €");
    expect(targetText(metric({ target_min: 1000, target_max: null }), "1,234.5")).toBe("≥ 1,000 €");
    expect(targetText(metric({ target_min: null, target_max: 5 }), "1,234.5")).toBe("≤ 5 €");
  });
  it("places a value against the target range", () => {
    const m = { target_min: 100, target_max: 200 };
    expect(targetStatus(m, 50)).toBe("below");
    expect(targetStatus(m, 150)).toBe("on");
    expect(targetStatus(m, 250)).toBe("above");
    expect(targetStatus({ target_min: null, target_max: null }, 50)).toBeNull();
    expect(targetStatus(m, null)).toBeNull();
  });
  it("writes every date one way", () => {
    expect(formatDate("2026-11-04")).toBe("4 Nov 2026");
    expect(formatDate(new Date("2026-12-24T09:00:00"))).toBe("24 Dec 2026");
    expect(formatDate("not a date")).toBe("–");
  });
  it("reads a calendar day as a day, so one that does not exist is none, and any other text as a timestamp", () => {
    // A day is read as a calendar day, never rolled over: 29 February 2026 does not exist. Read as a timestamp it
    // would come out as 1 March (or 28 February west of UTC). Neither depends on the machine's time zone.
    expect(formatDate("2026-02-29")).toBe("–");
    expect(formatDate("2026-04-31")).toBe("–");
    expect(formatDate("2028-02-29")).toBe("29 Feb 2028");
    // Text that only starts or ends with a day, or names a day in words, is a timestamp. It is written as the day
    // that instant falls on where the code runs, worked out here from the instant itself.
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const localDay = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const noonUtc = localDay(new Date(Date.UTC(2026, 10, 4, 12)));
    expect(formatDate("2026-11-04 12:00 GMT")).toBe(noonUtc);
    expect(formatDate("Wed, 04 Nov 2026 12:00:00 GMT")).toBe(noonUtc);
    expect(formatDate("Day 2026-11-04")).toBe(localDay(new Date(2026, 10, 4)));
  });
});

describe("niceAxis and axisLabels (ticket #184)", () => {
  const usd2: ValueUnit = { unit: "$", unit_position: "before", decimals: 2 };
  it("gives one value an axis of nice steps from 0, in one notation", () => {
    const a = niceAxis(13_292.35, 13_292.35);
    expect(a.ticks).toEqual([0, 5000, 10_000, 15_000]);
    expect(a.domain).toEqual([0, 15_000]);
    expect(axisLabels(usd2, a.ticks, a.step, "1.234,5")).toEqual(["$0", "$5k", "$10k", "$15k"]);
  });
  it("steps by 1, 2, 2.5 or 5 times a power of ten and covers the data", () => {
    expect(niceAxis(0, 9).ticks).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceAxis(0.1, 0.9).ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(niceAxis(-30, 70).ticks).toEqual([-50, -25, 0, 25, 50, 75]);
    expect(niceAxis(0, 0).ticks).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(niceAxis(-4, -4).domain).toEqual([-4, 0]);
    expect(niceAxis(9, 0)).toEqual(niceAxis(0, 9));
  });
  it("ends for any input, at most MAX_AXIS_TICKS ticks, and falls back to a padded domain where it cannot step", () => {
    const sane = (a: ReturnType<typeof niceAxis>) => {
      expect(a.ticks.length).toBeLessThanOrEqual(MAX_AXIS_TICKS + 1);
      expect(a.domain.every(Number.isFinite)).toBe(true);
      expect(a.domain[0]).toBeLessThanOrEqual(a.domain[1]);
    };
    // Huge values: the step is far below their precision, or the span overflows.
    for (const [lo, hi] of [[1e300, 1e300], [-1e300, 1e300], [Number.MAX_VALUE, Number.MAX_VALUE], [-Number.MAX_VALUE, Number.MAX_VALUE], [1e15, 1e15 + 1], [2 ** 53, 2 ** 53 + 2], [1e-300, 2e-300], [5e-324, 1e-323]]) sane(niceAxis(lo, hi));
    // Steps of 0.5 at 2^53, where doubles are 2 apart: ticks would repeat, so the chart picks its own.
    expect(niceAxis(2 ** 53, 2 ** 53 + 2).ticks).toEqual([]);
    // A range of 0, and values that are no numbers.
    sane(niceAxis(0, 0));
    expect(niceAxis(Number.NaN, 5)).toEqual({ domain: [0, 1], ticks: [0, 1], step: 1 });
    expect(niceAxis(0, Number.POSITIVE_INFINITY)).toEqual({ domain: [0, 1], ticks: [0, 1], step: 1 });
    expect(niceAxis(Number.NEGATIVE_INFINITY, Number.NaN).ticks).toEqual([0, 1]);
    // A tick count that asks for far more steps than the cap.
    sane(niceAxis(0, 1, 1e9));
  });
  it("writes small axes in full with the decimals the step needs, never more than the Metric's", () => {
    const a = niceAxis(0, 9);
    expect(axisLabels(usd2, a.ticks, a.step, "1,234.5")).toEqual(["$0.0", "$2.5", "$5.0", "$7.5", "$10.0"]);
    expect(axisLabels({ unit: "d", unit_position: "after", decimals: 0 }, a.ticks, a.step, "1,234.5")).toEqual(["0 d", "3 d", "5 d", "8 d", "10 d"]);
    const big = niceAxis(0, 2_400_000);
    expect(axisLabels(usd2, big.ticks, big.step, "1,234.5")).toEqual(["$0", "$1M", "$2M", "$3M"]);
  });
});

describe("SOURCE_LABEL", () => {
  // Loaded afresh inside the test: the table is made when its module loads, and the mutation job runs against it only
  // the tests that load the module while they run (stryker.config.mjs).
  it("names every way a value arrives by", async () => {
    vi.resetModules();
    const { SOURCE_LABEL } = await import("./format");
    expect(SOURCE_LABEL).toEqual({ slack: "Slack", mail: "Mail", web_form: "Web form", api: "API", telegram: "Telegram", teams: "Teams", whatsapp: "WhatsApp", spreadsheet: "Spreadsheet file" });
  });
});

describe("RULE_LABEL", () => {
  it("names each In-period Aggregation by its first word and what it does", async () => {
    vi.resetModules();
    const { RULE_LABEL } = await import("./format");
    expect(RULE_LABEL).toEqual({
      reject: "First: a second value is refused",
      overwrite: "Last: the newer value replaces the older",
      add: "Sum: all values are added up",
      average: "Average: the average of all values",
      min: "Min: the lowest of all values",
      max: "Max: the highest of all values",
      keep_both: "Last: every value is kept, the newest shows",
    });
  });
});

describe("RULE_PLAIN", () => {
  it("says in plain words what a second value for the same period does", async () => {
    // Imported afresh inside the test so the table counts as covered by it (as the SOURCE_LABEL test above).
    vi.resetModules();
    const { RULE_PLAIN } = await import("./format");
    expect(RULE_PLAIN).toEqual({
      reject: "a second value is not taken",
      overwrite: "a new value replaces it",
      add: "a new value is added to it",
      average: "the average of all values counts",
      min: "the lowest value counts",
      max: "the highest value counts",
      keep_both: "a new value is kept next to it",
    });
  });
});

describe("long units on an axis (#2196)", () => {
  it("takes a missing unit as none", () => expect(longUnit({ unit: null as unknown as string })).toBe(""));
  it("keeps signs and short codes on every tick", () => {
    for (const unit of ["", "%", "€", "$", "CHF ", "pts"]) {
      const m = { unit, unit_position: "after" as const, decimals: 0 };
      expect(longUnit(m)).toBe("");
      expect(tickUnit(m)).toBe(m);
    }
  });
  it("leaves a unit in words off the ticks, to be written once", () => {
    const m = { unit: "per 100,000 miles", unit_position: "after" as const, decimals: 1 };
    expect(longUnit(m)).toBe("per 100,000 miles");
    expect(axisLabels(tickUnit(m), [0, 0.5, 1], 0.5, "1,234.5")).toEqual(["0.0", "0.5", "1.0"]);
  });
});

describe("targetAxis (#2196)", () => {
  it("adds a step only for a target open to one side that is the very edge", () => {
    const cases: [number, number, number | null, number | null][] = [
      [-10, -5, null, null], [5, 10, null, null],
      [0, 100, 100, 100], [0, 100, 0, 0],
      [0, 100, 50, null], [0, 100, null, 50],
      [0, 100, 0, null], [0, 100, null, 100],
    ];
    for (const [lo, hi, min, max] of cases) expect(targetAxis(lo, hi, min, max), `${lo} ${hi} ${min} ${max}`).toEqual(niceAxis(lo, hi));
  });
  it("ticks reach a target above or below every value", () => {
    expect(targetAxis(7200, 7900, 10_000, null).ticks).toEqual([7000, 8000, 9000, 10_000, 11_000]);
    expect(targetAxis(80, 90, null, 20).domain[0]).toBeLessThan(20);
  });
  it("leaves an axis alone when the band has height", () => {
    expect(targetAxis(82, 85, null, 90)).toEqual(niceAxis(82, 90));
    expect(targetAxis(1, 5, null, null)).toEqual(niceAxis(1, 5));
    expect(targetAxis(94, 99, 95, 100)).toEqual(niceAxis(94, 100));
  });
});

describe("billions (#2269)", () => {
  const eur: ValueUnit = { unit: "€", unit_position: "after", decimals: 0 };
  const usd: ValueUnit = { unit: "$", unit_position: "before", decimals: 0 };
  it.each<[number, string]>([
    [999_400_000, "999M €"],
    [999_500_000, "1bn €"],
    [999_999_000, "1bn €"],
    [1_134_400_000, "1.1bn €"],
    [-1_134_400_000_000, "−1,134bn €"],
  ])("shortens %s", (v, text) => {
    expect(compactValue(eur, v, "1,234.5")).toBe(text);
  });

  it("keeps the unit's side and the Number Style", () => {
    expect(compactValue(usd, -2_500_000_000, "1.234,5")).toBe("−$2,5bn");
    expect(compactValue({ ...eur, unit: "%" }, 3_000_000_000, "1,234.5")).toBe("3bn %");
  });

  it("labels an axis in billions", () => {
    expect(axisLabels(eur, [0, 500_000_000, 1_000_000_000], 500_000_000, "1,234.5")).toEqual(["0.0 €", "0.5bn €", "1.0bn €"]);
  });
});

describe("viaWords", () => {
  it("names the ways, and says nothing for a Metric with no Source", async () => {
    const { viaWords } = await import("./format");
    expect(viaWords(["slack", "mail"])).toBe(", via Slack or Mail");
    expect(viaWords([])).toBe("");
  });
});

describe("the edges of an axis and its labels", () => {
  it("pads the domain by 8 % of the span where it cannot count ticks", () => {
    expect(niceAxis(10, 110, 1e9)).toEqual({ domain: [2, 118], ticks: [], step: 0 });
  });
  it("still draws the most ticks it may", () => {
    expect(niceAxis(0, 100, 51).ticks).toHaveLength(MAX_AXIS_TICKS + 1);
  });
  it("counts an axis of one step", () => {
    expect(niceAxis(0, 10, 2).ticks).toEqual([0, 10]);
  });
  it("writes no change as a dash, also without a sign", () => {
    expect(formatChange(null, "1,234.5", { signed: false })).toBe("–");
  });
  it("shortens from exactly 10,000 and writes millions from exactly a million", () => {
    const m: ValueUnit = { unit: "", unit_position: "after", decimals: 0 };
    expect(axisLabels(m, [0, 10_000], 10_000, "1,234.5")).toEqual(["0", "10k"]);
    expect(axisLabels(m, [0, 1_000_000], 1_000_000, "1,234.5")).toEqual(["0", "1M"]);
    expect(compactValue(m, Number.POSITIVE_INFINITY, "1,234.5")).toBe("–");
  });
});

describe("how a Polarity and Sources are named", () => {
  it("says them in words", async () => {
    // Loaded afresh, as the SOURCE_LABEL test above, so that the constants count as covered by this test.
    vi.resetModules();
    const fresh = await import("./format");
    expect(fresh.MINUS).toBe("\u2212");
    expect(fresh.POLARITY_LABEL).toEqual({ higher: "Higher is better", lower: "Lower is better", target: "Closer to target is better" });
    expect(fresh.viaWords([])).toBe("");
    expect(fresh.viaWords(["slack", "mail"])).toBe(", via Slack or Mail");
  });
});
