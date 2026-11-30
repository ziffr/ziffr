// The reading of a value nobody asked for (spec 0077): names in several languages and scripts, short names, and every
// message that must be asked about instead of recorded.
import { describe, expect, it } from "vitest";
import { CAPTURE_CHARS, figuresNamed, readCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";

const ctx: CaptureContext = { style: "1,234.5", today: "2026-11-18", languages: ["en", "de", "es", "fr", "it", "nl"], yearStartOf: () => 1 };

let next = 0;
const figure = (name: string, over: Partial<CaptureFigure> = {}): CaptureFigure => ({
  id: ++next, name, otherNames: [], unit: "", format: "number", period: "day", rule: "overwrite", ...over,
});

const calories = figure("Calories", { otherNames: ["kcal", "Kalorien"], unit: "kcal" });
const arr = figure("Annual recurring revenue", { otherNames: ["ARR"], unit: "€", format: "currency", period: "month" });
const weight = figure("Gewicht", { otherNames: ["体重", "น้ำหนัก", "Вес", "الوزن", "βάρος"], unit: "kg" });
const churn = figure("Churn rate", { format: "percent", unit: "%", period: "month" });
const all = [calories, arr, weight, churn];

const read = (message: string, figures: CaptureFigure[] = all, over: Partial<CaptureContext> = {}) => readCapture(message, figures, { ...ctx, ...over });
const value = (f: CaptureFigure, v: number, period: string | null = null) => ({ kind: "value", figure: f.id, value: v, period });

describe("naming a Metric", () => {
  it.each([
    ["1233 kcal", calories, 1233],
    ["1233kcal", calories, 1233],
    ["Kalorien: 1.5k", calories, 1500],
    ["CALORIES = 900 kcal", calories, 900],
    ["ARR 12000", arr, 12000],
    ["arr: €12,000.", arr, 12000],
    ["12000 EUR ARR!", arr, 12000],
    ["annual   recurring revenue 5", arr, 5],
    ["Gewicht 81.2 kg", weight, 81.2],
    ["gewicht 81.2kg", weight, 81.2],
    ["体重81.2", weight, 81.2],
    ["体重：８１．２", weight, 81.2],
    ["น้ำหนัก 81", weight, 81],
    ["ВЕС 81", weight, 81],
    ["الوزن 81", weight, 81],
    ["ΒΆΡΟΣ 81", weight, 81],
    ["churn rate 2.5%", churn, 2.5],
    ["kcal\n1233", calories, 1233],
    ["steps 9000", figure("Steps"), 9000],
  ])("reads %s", (message, f, v) => {
    expect(read(message, all.includes(f) ? all : [...all, f])).toEqual(value(f, v));
  });

  it("reads digits grouped by a space as one number, as every answer is read", () => {
    expect(read("kcal 1 233")).toEqual(value(calories, 1233));
  });

  it("reads the Number Style of the Workspace", () => {
    expect(read("Gewicht 81,5", all, { style: "1.234,5" })).toEqual(value(weight, 81.5));
  });

  it("matches a short name only as a word of its own", () => {
    expect(read("carrot 5")).toEqual({ kind: "no_match" });
    expect(read("ARR2 5")).toEqual({ kind: "no_match" });
  });

  it("asks which Metric when two carry the name", () => {
    const other = figure("Active returning readers", { otherNames: ["ARR"], period: "month" });
    expect(read("ARR 7", [arr, other])).toEqual({ kind: "which_metric", fits: [{ figure: arr.id, value: 7, period: null }, { figure: other.id, value: 7, period: null }] });
  });

  it("takes the longer name where the shorter leaves words over", () => {
    const revenue = figure("Revenue");
    const eu = figure("Revenue EU");
    expect(read("revenue eu 5", [revenue, eu])).toEqual(value(eu, 5));
    expect(read("revenue 5", [revenue, eu])).toEqual(value(revenue, 5));
  });

  it("asks which Metric for a number alone, even when there is only one", () => {
    expect(read("1233", [calories])).toEqual({ kind: "which_metric", fits: [{ figure: calories.id, value: 1233, period: null }] });
  });

  it("offers for a number with a unit only the Metrics of that unit", () => {
    expect(read("81 kg")).toEqual({ kind: "which_metric", fits: [{ figure: weight.id, value: 81, period: null }] });
  });

  it("never looks for a name of digits alone", () => {
    const steps = figure("Steps", { otherNames: ["10"] });
    expect(read("steps 10 000", [steps])).toEqual(value(steps, 10000));
  });

  it("matches nothing without a name or a number, and nothing without Metrics", () => {
    expect(read("hello there")).toEqual({ kind: "no_match" });
    expect(read("bananas 5")).toEqual({ kind: "no_match" });
    expect(read("kcal 5", [])).toEqual({ kind: "no_match" });
  });
});

describe("periods", () => {
  it.each([
    ["kcal 900 yesterday", "2026-11-17"],
    ["gestern 900 kcal", "2026-11-17"],
    ["ayer 900 kcal", "2026-11-17"],
    ["hier 900 kcal", "2026-11-17"],
    ["ieri 900 kcal", "2026-11-17"],
    ["gisteren 900 kcal", "2026-11-17"],
    ["kcal 900 12.11.", "2026-11-12"],
    ["kcal 900 2026-11-01", "2026-11-01"],
  ])("reads %s", (message, period) => {
    expect(read(message)).toEqual(value(calories, 900, period));
  });

  it("reads a month for a monthly Metric", () => {
    expect(read("ARR October 5000")).toEqual(value(arr, 5000, "2026-10-01"));
  });

  it("reads a year alone as the value", () => {
    expect(read("kcal 2000")).toEqual(value(calories, 2000));
  });

  it.each([
    ["ARR Q3 5000", "not_a_period_of_metric"],
    ["kcal 900 31.02.", "no_such_period"],
    ["kcal 900 yesterday today", "several_periods"],
    ["kcal 900 2026-12-24", "future_period"],
  ])("asks about the period of %s", (message, why) => {
    expect(read(message)).toMatchObject({ kind: "which_period", why });
  });

  it("reads no words of a language the Workspace does not answer in", () => {
    expect(read("gisteren 900 kcal", all, { languages: ["en"] })).toMatchObject({ kind: "unclear", words: ["gisteren"] });
  });
});

describe("never on a guess", () => {
  it.each([
    "kcal 900 last night",
    "kcal 900 on friday",
    "kcal about 900",
    "kcal ~900",
    "kcal 900?",
    "kcal - 900",
    "kcal +900",
    "kcal 900 kg",
    "kcal 900 €",
    "kcal 900 %",
    "not kcal 900",
    "kcal 900 Gewicht",
    "kcal 900 | Gewicht 81",
    "kcal 900\u0000",
    "kcal 900²",
    "体重は81",
    "ARR 5000 $",
  ])("asks about %s", (message) => {
    expect(["unclear", "which_value"]).toContain(read(message).kind);
  });

  it.each([
    ["kcal", "no_number"],
    ["kcal nothing", undefined],
    ["kcal 90 80", "several_numbers"],
    ["kcal 1,23,4", "unreadable_number"],
    ["kcal ١٢", undefined],
  ])("asks about the value of %s", (message, why) => {
    expect(read(message)).toMatchObject(why ? { kind: "which_value", why } : { kind: "unclear" });
  });

  it("reads a plus sign for a Metric that adds", () => {
    const adding = figure("Water", { rule: "add" });
    expect(read("water +2", [adding])).toEqual(value(adding, 2));
  });

  it("asks when a capital M may be a unit or a million", () => {
    const run = figure("Run", { unit: "m" });
    expect(read("run 5 m", [run])).toEqual(value(run, 5));
    expect(read("run 5M", [run])).toMatchObject({ kind: "unclear" });
  });

  it("bounds the length of a message before reading it", () => {
    expect(read(`kcal ${"9 ".repeat(CAPTURE_CHARS)}`)).toEqual({ kind: "unclear", figures: [], why: "too_long", words: [] });
  });

  it("takes patterns in names and messages as plain text", () => {
    const odd = figure("(a+)+$");
    expect(read("(a+)+$ 5", [odd])).toEqual(value(odd, 5));
    expect(read(`${"a".repeat(400)}! 5`, [odd])).toEqual({ kind: "no_match" });
  });

  it("stays quick with many Metrics and a long message", () => {
    const many = Array.from({ length: 300 }, (_, i) => figure(`Metric ${i}`, { otherNames: [`m${i}x`] }));
    const started = Date.now();
    read("5 ".repeat(200), many);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe("a Metric by a person's words", () => {
  const burned = figure("Calories burned", { otherNames: ["burn"] });
  const energy = figure("Energy", { otherNames: ["calories"] });
  const names = (words: string, figures: CaptureFigure[] = [...all, burned]) => figuresNamed(words, figures).map((f) => f.name);

  it.each([
    ["Calories", ["Calories"]],
    ["  KALORIEN! ", ["Calories"]],
    ["calories burned", ["Calories burned"]],
    ["体重", ["Gewicht"]],
    ["annual recurring revenue", ["Annual recurring revenue"]],
  ])("%s is a whole name", (words, found) => {
    expect(names(words)).toEqual(found);
  });

  it("gives every Metric the words fit, so that the person is asked", () => {
    expect(names("calories", [calories, energy])).toEqual(["Calories", "Energy"]);
  });

  it.each(["", "!", "cal", "my calories", "calories today", "calories 1233", "calories, arr", "recurring revenue", "kcal ".repeat(60)])("%s names nothing", (words) => {
    expect(names(words)).toEqual([]);
  });
});
