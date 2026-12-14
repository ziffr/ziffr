// The reading of a value nobody asked for (spec 0077): names in several languages and scripts, short names, and every
// message that must be asked about instead of recorded.
import { describe, expect, it } from "vitest";
import { chosenWords, CAPTURE_CHARS, CAPTURE_VALUES, figuresMentioned, figuresNamed, periodsNamed, readCapture, splitCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";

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

describe("a currency written as a word (#2531)", () => {
  const flowers = figure("Flowers", { unit: "€", format: "currency", period: "day" });
  const rent = figure("Rent", { unit: "£", format: "currency", period: "day" });
  const kilos = figure("Mass", { unit: "kg" });
  it.each([
    ["flowers 450 euros", 450],
    ["flowers 450 euro", 450],
    ["flowers 450 EUR", 450],
    ["flowers 450 €", 450],
    ["flowers €450", 450],
    ["flowers 450,50 euros", 450.5],
    ["flowers 1.234,50 euros", 1234.5],
    ["flowers 1 234,50 euros", 1234.5],
    ["euros 450 flowers", 450],
  ])("reads %s", (message, v) => {
    const style = message.includes(",") ? "1.234,5" : "1,234.5";
    expect(read(message, [flowers], { style })).toEqual(value(flowers, v));
  });
  it("reads pounds for a pound sign", () => {
    expect(read("rent 900 pounds", [rent])).toEqual(value(rent, 900));
  });
  it("still asks about a currency word the Metric does not carry", () => {
    expect(read("flowers 450 dollars", [flowers])).toMatchObject({ kind: "unclear" });
    expect(read("mass 450 euros", [kilos])).toMatchObject({ kind: "unclear" });
  });
  it("asks about two values dictated with a comma in the way a number is written", () => {
    const mood = figure("Mood");
    const energy = figure("Energy");
    expect(read("mood 4, energy 3", [mood, energy])).toMatchObject({ kind: "unclear" });
  });
});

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

const steps = figure("Steps", { otherNames: ["Schritte", "pas", "pasos", "passi", "stappen", "歩数"] });
const several = [calories, weight, steps, churn];
/** The words of each part, or why nothing is read. */
const cut = (message: string, over: Partial<CaptureContext> = {}, figures: CaptureFigure[] = several) => {
  const split = splitCapture(message, figures, { ...ctx, ...over });
  return split.ok ? split.parts.map((p) => p.words) : split.why;
};
/** What each part reads as: a value as [Metric, number], anything else by its kind. */
const values = (message: string, over: Partial<CaptureContext> = {}, figures: CaptureFigure[] = several) => {
  const split = splitCapture(message, figures, { ...ctx, ...over });
  if (!split.ok) return [split.why];
  return split.parts.map((p) => {
    const r = readCapture(p.words, figures, { ...ctx, ...over });
    return r.kind === "value" ? [r.figure, r.value] : r.kind;
  });
};

describe("several values in one message", () => {
  it.each<[string, CaptureContext["style"], string]>([
    ["Gewicht 81.2, steps 9000", "1,234.5", "en"],
    ["Gewicht 81.2,steps 9,000", "1,234.5", "en, digits grouped by a comma"],
    ["Gewicht 81,2, Schritte 9.000", "1.234,5", "de"],
    ["Gewicht 81,2,Schritte 9000", "1.234,5", "de, no space after the separator"],
    ["Gewicht 81,2; Schritte 9 000", "1 234,5", "fr, digits grouped by a space"],
    ["Gewicht 81,2, pas 9 000", "1 234,5", "fr"],
    ["Gewicht 81,2, pasos 9000", "1.234,5", "es"],
    ["Gewicht 81.2\npassi 9'000", "1'234.5", "it, apostrophes"],
    ["Gewicht 81,2\nstappen: 9000", "1.234,5", "nl"],
    ["体重81.2、歩数9000", "1,234.5", "ja"],
    ["体重：８１．２，歩数：９０００", "1,234.5", "ja, full width"],
    ["الوزن 81.2، steps 9000", "1,234.5", "ar"],
  ])("reads %j (%s, %s)", (message, style) => {
    expect(values(message, { style })).toEqual([[weight.id, 81.2], [steps.id, 9000]]);
  });

  it("asks which Metric about a part that gives a number and a unit only", () => {
    expect(values("81.2 kg, 9000 steps")).toEqual(["which_metric", [steps.id, 9000]]);
  });

  it.each<[string, CaptureContext["style"]]>([
    ["steps 1, 233", "1,234.5"],
    ["Gewicht 81, 5", "1.234,5"],
    ["Gewicht 81 , 5 yesterday", "1,234.5"],
    ["Gewicht 81,5,9000", "1.234,5"],
    ["Gewicht 81,500 steps", "1,234.5"],
    ["Gewicht 81 500 steps", "1 234,5"],
    ["steps 9000, 81 kg", "1,234.5"],
  ])("keeps %j together and records nothing from it (%s)", (message, style) => {
    expect(cut(message, { style })).toEqual([message]);
    expect(["which_value", "unclear"]).toContain(values(message, { style })[0]);
  });

  it("settles one mark before three digits by the Number Style, as for one value", () => {
    expect(values("steps 9,000", { style: "1,234.5" })).toEqual([[steps.id, 9000]]);
    expect(values("steps 9,000", { style: "1.234,5" })).toEqual([[steps.id, 9]]);
  });

  it.each([
    "kcal 900", "kcal 900,", "kcal\n1233", "1233\nkcal", "kcal, 900", "kcal 900, yesterday", "yesterday\nkcal 900",
    "Calories about 900", "hello, my kcal 900", "kcal 900, estimate",
  ])("reads %j whole, as one message", (message) => {
    expect(cut(message)).toEqual([message]);
  });

  it("reads whole what was one value before, and refuses words beside it as before", () => {
    expect(values("kcal 900, yesterday")).toEqual([[calories.id, 900]]);
    expect(values("kcal 900, estimate")).toEqual(["unclear"]);
  });

  it("pairs names and numbers on lines of their own only in one order", () => {
    expect(values("kcal\n900\nsteps\n9000")).toEqual([[calories.id, 900], [steps.id, 9000]]);
    expect(values("900\nkcal\n9000\nsteps")).toEqual([[calories.id, 900], [steps.id, 9000]]);
    // A name between two numbers, or two names before two numbers: nothing is paired.
    expect(values("900\nsteps\n9000")).toEqual(["which_metric", "which_value", "which_metric"]);
    expect(values("kcal\nsteps\n900\n9000")).toEqual(["which_value", "which_value", "which_metric", "which_metric"]);
  });

  it("lets an unclear part that cannot correct another hold up none", () => {
    expect(values("kcal 900, steps lots, thanks, Gewicht 81")).toEqual([[calories.id, 900], "unclear", "no_match", [weight.id, 81]]);
    expect(values("kcal 900, steps about 9000")).toEqual([[calories.id, 900], "unclear"]);
  });

  it.each([
    "Steps 5000, actually 7000",
    "Steps 5000, I mean 7000",
    "Steps 5000, oops 6000",
    "Steps 5000, no 6000",
    "Steps 5000, oops6000",
    "Steps 5000; actually 7000",
    "Steps 5000\nactually 7000",
    "Steps 5000\n7000",
    "Steps 5000; 7000",
    "Steps 5000\n*7000",
    "Steps 5000, actually, 7000",
    "Steps 5000\nactually\n7000",
    "Steps 5000, 7000 yesterday",
    "Steps 5000, actually 7000, Gewicht 81",
    "Steps 5000\nactually 7000\nkcal",
    "kcal\n900\nactually 1000",
    "Schritte 5000, nein 6000",
    "Schritte 5000\neigentlich 7000",
    "pasos 5000, no, mejor 6000",
    "pas 5000; en fait 7000",
    "passi 5000, anzi 7000",
    "stappen 5000\neigenlijk 7000",
    "歩数5000、やっぱり7000",
    "kg 80, 81 kg",
    "Gewicht 80\n81 kg",
    "Gewicht 80, no 81 kg",
    "81 kg, actually 82 kg",
    "81 kg\n82",
    "Steps 5000, actually steps 7000",
    "Steps 5000\nsteps\nactually 7000",
    "Steps 5000, no, steps 7000",
    "bananas 5, kcal 900",
  ])("records nothing from %j, where one piece may correct another", (message) => {
    expect(cut(message)).toEqual([message]);
    expect(["unclear", "which_value", "which_metric", "no_match"]).toContain(values(message)[0]);
  });

  it("records several values beside a number of another Metric's unit, or beside a Metric named twice", () => {
    expect(values("steps 9000\n81 kg")).toEqual([[steps.id, 9000], "which_metric"]);
    expect(values("kcal 900, Gewicht 81 kg, steps 9000")).toEqual([[calories.id, 900], [weight.id, 81], [steps.id, 9000]]);
    expect(values("kcal\n1.5k\nsteps\n9000")).toEqual([[calories.id, 1500], [steps.id, 9000]]);
    expect(values("steps 9000, steps 200")).toEqual([[steps.id, 9000], [steps.id, 200]]);
  });

  it("cuts nothing inside a name or a date", () => {
    const eu = figure("Revenue, EU");
    expect(values("Revenue, EU 5; steps 9", {}, [eu, steps])).toEqual([[eu.id, 5], [steps.id, 9]]);
    expect(cut("steps 9 on November 5, 2026, kcal 900")).toEqual(["steps 9 on November 5, 2026", "kcal 900"]);
  });

  it("hands each part the period words found elsewhere in the message", () => {
    const split = splitCapture("yesterday, kcal 900, steps 9000 today", several, ctx);
    expect(split.ok && split.parts).toEqual([
      { words: "kcal 900", periodsElsewhere: ["yesterday", "today"] },
      { words: "steps 9000 today", periodsElsewhere: ["yesterday"] },
    ]);
  });

  it("takes a year beside a name as the value", () => {
    expect(values("steps 2026, kcal 2050")).toEqual([[steps.id, 2026], [calories.id, 2050]]);
  });

  it("holds at most ten values and a bounded message", () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `steps ${i + 1}`).join(", ");
    expect(cut(lines(CAPTURE_VALUES))).toHaveLength(CAPTURE_VALUES);
    expect(cut(lines(CAPTURE_VALUES + 1))).toBe("too_many");
    expect(cut(`${lines(2)}${" ".repeat(CAPTURE_CHARS)}`)).toBe("too_long");
  });

  it("stays quick for the longest message among many Metrics", () => {
    const many = Array.from({ length: 300 }, (_, i) => figure(`Metric ${i}`, { otherNames: [`m${i}x`, `n${i}x`] }));
    const started = Date.now();
    expect(values("5\n".repeat(CAPTURE_VALUES), {}, many)).toHaveLength(CAPTURE_VALUES);
    expect(values(",".repeat(CAPTURE_CHARS), {}, many)).toEqual(["no_match"]);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe("chosenWords", () => {
  const distance = figure("Running distance", { otherNames: ["run", "Lauf"], unit: "km" });
  const time = figure("Running time", { otherNames: ["run", "Lauf"], unit: "min" });

  it("keeps the name the figures share, however the rest of the message reads", () => {
    for (const message of ["run 5", "5 Run yesterday", "RUN: 7,5"]) expect(chosenWords(message, [distance, time], 100)).toBe("run");
    expect(chosenWords("Lauf 5", [distance, time], 100)).toBe("lauf");
  });

  it("keeps the unit where no figure is named", () => {
    const luggage = figure("Luggage", { unit: "kg" });
    expect(chosenWords("81.2 kg", [weight, luggage], 100)).toBe("kg");
    expect(chosenWords("81kg yesterday", [weight, luggage], 100)).toBe("kg");
  });

  it("keeps nothing for a bare number or for words past the limit", () => {
    expect(chosenWords("81", [weight, steps], 100)).toBe("");
    expect(chosenWords("run 5", [distance, time], 2)).toBe("");
    expect(chosenWords(`run ${"5".repeat(CAPTURE_CHARS)}`, [distance, time], 100)).toBe("");
  });
});

describe("periodsNamed", () => {
  it("names the periods of a Metric's length, a day inside one too", () => {
    expect(periodsNamed(["yesterday", "today"], "day", ctx)).toEqual(["2026-11-17", "2026-11-18"]);
    expect(periodsNamed(["yesterday"], "month", ctx)).toEqual(["2026-11-01"]);
    expect(periodsNamed(["last month"], "day", ctx)).toEqual([]);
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

describe("the Metrics a reply mentions", () => {
  const burned = figure("Calories burned", { otherNames: ["burn"] });
  const energy = figure("Energy", { otherNames: ["calories"] });
  const mentions = (message: string, figures: CaptureFigure[] = [...all, burned]) => figuresMentioned(message, figures).map((f) => f.name);

  it.each([
    ["we had 1233 calories today, thanks", ["Calories"]],
    ["Heute 1233 Kalorien!", ["Calories"]],
    ["our ARR is now 12000", ["Annual recurring revenue"]],
    ["今天体重是81公斤", ["Gewicht"]],
    ["мой вес сегодня 81", ["Gewicht"]],
    ["الوزن اليوم 81", ["Gewicht"]],
    ["the churn rate was 5.4 %", ["Churn rate"]],
    ["calories burned: 500", ["Calories burned"]],
    ["900 calories eaten, 500 calories burned", ["Calories", "Calories burned"]],
    ["arr 5 and churn rate 2", ["Annual recurring revenue", "Churn rate"]],
  ])("%s", (message, found) => {
    expect(mentions(message)).toEqual(found);
  });

  it("names every Metric that shares a word, so that the person is asked", () => {
    expect(mentions("calories 5", [calories, energy])).toEqual(["Calories", "Energy"]);
  });

  it.each(["", "42", "the churn was 5", "our revenue grew by 5", "carried 5 parcels", "calorie 5", `${"x ".repeat(CAPTURE_CHARS)}calories 5`])("%s mentions none", (message) => {
    expect(mentions(message)).toEqual([]);
  });
});

describe("values dictated without separators (#2557)", () => {
  const mood = figure("Mood");
  const energy = figure("Energy");
  const sleep = figure("Sleep", { otherNames: ["Schlaf"], unit: "h" });
  const body = figure("Body weight", { unit: "kg" });
  const weightOnly = figure("Weight", { unit: "kg" });
  const flowers = figure("Flowers", { unit: "€", format: "currency" });
  const three = [mood, energy, sleep];
  const split = (message: string, figures: CaptureFigure[], over: Partial<CaptureContext> = {}) => {
    const r = splitCapture(message, figures, { ...ctx, ...over });
    return r.ok ? r.parts.map((p) => p.words) : r.why;
  };
  it.each<[string, CaptureFigure[], string[]]>([
    ["mood 4 energy 3", [mood, energy], ["mood 4", "energy 3"]],
    ["  Mood 4   ENERGY 3 ", [mood, energy], ["Mood 4", "ENERGY 3"]],
    ["mood 4 energy 3 sleep 7.5 h", three, ["mood 4", "energy 3", "sleep 7.5 h"]],
    ["mood 4 energy 3 schlaf 7", three, ["mood 4", "energy 3", "schlaf 7"]],
    ["mood: 4 energy: 3", [mood, energy], ["mood: 4", "energy: 3"]],
    ["mood 4 flowers 450 euros", [mood, flowers], ["mood 4", "flowers 450 euros"]],
    ["mood 4.5 energy 3", [mood, energy], ["mood 4.5", "energy 3"]],
    ["体重 81 energy 3", [figure("体重", { unit: "kg" }), energy], ["体重 81", "energy 3"]],
  ])("cuts %s", (message, figures, parts) => {
    expect(split(message, figures)).toEqual(parts);
  });
  it("cuts in the order of the message, and joins a Metric's names side by side", () => {
    expect(split("energy 3 mood 4", [mood, energy])).toEqual(["energy 3", "mood 4"]);
    const steps2 = figure("Steps", { otherNames: ["Schritte"] });
    expect(split("calories 1200 kcal steps 9000", [calories, steps2])).toEqual(["calories 1200 kcal", "steps 9000"]);
    expect(split("steps schritte 9000 mood 4", [steps2, mood])).toEqual(["steps schritte 9000", "mood 4"]);
    expect(split("calories kcal 1200 steps 9000", [calories, steps2])).toEqual(["calories kcal 1200", "steps 9000"]);
  });
  it("gives each part no period of its own", () => {
    expect(splitCapture("mood 4 energy 3", [mood, energy], ctx)).toEqual({
      ok: true,
      parts: [{ words: "mood 4", periodsElsewhere: [] }, { words: "energy 3", periodsElsewhere: [] }],
    });
  });
  it("reads a message that names nothing, or a name inside another, whole", () => {
    expect(split("hello 4 world 3", [mood, energy])).toEqual(["hello 4 world 3"]);
    const swing = figure("Mood swing");
    expect(split("mood swing 4 energy 3", [mood, swing, energy])).toEqual(["mood swing 4 energy 3"]);
    expect(split("mood swing 4 mood 3", [mood, swing])).toEqual(["mood swing 4 mood 3"]);
  });
  it("reads each part as its own value", () => {
    const r = splitCapture("mood 4 energy 3", [mood, energy], ctx);
    expect(r.ok && r.parts.map((p) => readCapture(p.words, [mood, energy], ctx))).toEqual([value(mood, 4), value(energy, 3)]);
  });
  it.each<[string, CaptureFigure[]]>([
    ["mood 4", [mood, energy]], // one value
    ["4 mood 3 energy", [mood, energy]], // number first: which number is whose
    ["mood energy 4 3", [mood, energy]], // no number beside the first name
    ["mood 4 5 energy 3", [mood, energy]], // two numbers in one part
    ["mood 4 energy 3 oops", [mood, energy]], // a word that may correct
    ["mood 4 actually 5 energy 3", [mood, energy]],
    ["mood 4 mood 5", [mood, energy]], // the same Metric twice
    ["mood 4 energy 3 mood 5", [mood, energy]],
    ["mood 4 energy 3 yesterday", [mood, energy]], // a period whose Metric is not clear
    ["so mood 4 energy 3", [mood, energy]], // words before the first name
    ["body weight 81 weight 80", [body, weightOnly]], // a name inside another name
    ["body weight 81 energy 3", [body, weightOnly, energy]],
    ["mood 4 energy", [mood, energy]], // a name without its number
    ["mood 4 energy 3 flowers 4 euros dollars", [mood, energy, flowers]],
  ])("does not cut %s, and reads it whole", (message, figures) => {
    expect(split(message, figures)).toEqual([message]);
  });
  it("leaves a message with a separator to the old way", () => {
    expect(split("mood 4, energy 3", [mood, energy])).toEqual(["mood 4", "energy 3"]);
    expect(split("mood 4; energy 3", [mood, energy])).toEqual(["mood 4", "energy 3"]);
    expect(split("mood 4\nenergy 3", [mood, energy])).toEqual(["mood 4", "energy 3"]);
  });
  it("does not cut a decimal comma: it is asked about, never recorded", () => {
    const r = split("mood 4,5 energy 3", [mood, energy]);
    expect(Array.isArray(r) ? r.map((w) => readCapture(w, [mood, energy], ctx).kind) : r).not.toContain("value");
  });
  it("never splits a euro amount from its Metric", () => {
    expect(split("flowers 450 euros energy 3", [flowers, energy])).toEqual(["flowers 450 euros", "energy 3"]);
    expect(split("flowers 450 euros 3 energy", [flowers, energy])).toEqual(["flowers 450 euros 3 energy"]);
  });
  it("bounds its work: too long, and more than ten values", () => {
    expect(split("mood 4 energy 3 ".repeat(40), [mood, energy])).toBe("too_long");
    const many = Array.from({ length: CAPTURE_VALUES + 1 }, (_, i) => figure(`Metric${String.fromCharCode(97 + i)}x`));
    expect(split(many.map((m) => `${m.name} 1`).join(" "), many)).toBe("too_many");
    const ten = many.slice(0, CAPTURE_VALUES);
    expect(split(ten.map((m) => `${m.name} 1`).join(" "), ten)).toHaveLength(CAPTURE_VALUES);
  });
  it("copes with hostile text", () => {
    const hostile = ["mood".repeat(120), "mood 4 energy 3" + "\u200d".repeat(50), "mood \u0000 4 energy 3", "mood 9".repeat(80), "😀mood 4 energy 3", "mood 4 energy 3 ".repeat(5) + "x".repeat(400)];
    for (const message of hostile) expect(() => splitCapture(message, [mood, energy], ctx)).not.toThrow();
    expect(split("😀mood 4 energy 3", [mood, energy])).toEqual(["😀mood 4 energy 3"]);
  });
});
