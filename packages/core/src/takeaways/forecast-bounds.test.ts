// A forecast's range is never cut and never refused on the evidence that no recorded value broke a bound (GLOSSARY: Takeaway; issue #2489,
// review of PR #2510): "never was below 0" is not "cannot be". The range is shown as worked out, and a plain note says where it crosses
// 0 (or 100 for a percentage) that the history never crossed. Seeded, no database.
import { describe, expect, it } from "vitest";
import { rangeCrossings } from "../methods/forecast-choice";
import { referenceCrossings, referenceRoundingOnly } from "../test/reference/forecast";
import { levelShift } from "../suitability";
import { metric, months } from "../test/fixtures";
import type { Point } from "../types";
import { forecastTakeaway } from "./forecast";

const ctx = { style: "1,234.5" as const };
const count = metric({ slug: "profit", name: "Profit", unit: "", unit_position: "after", format: "number", decimals: 0, aggregation: "sum", polarity: "higher", target_min: null, target_max: null });
const share = metric({ slug: "share", name: "Share", unit: "%", unit_position: "after", format: "percent", decimals: 1, aggregation: "average", polarity: "higher", target_min: 90, target_max: null });
const free = metric({ slug: "margin", name: "Margin", unit: "€", unit_position: "after", format: "currency", decimals: 0, aggregation: "average", polarity: "higher", target_min: null, target_max: null });

/** A seeded generator of numbers from 0 to 1 (mulberry32) and of normal numbers from it (Box-Muller). */
function seeded(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, normal };
}

/** A share rising to 99.8 % over 26 months. */
const rising = (seed: number): Point[] => {
  const r = seeded(seed);
  return months("2022-01", Array.from({ length: 26 }, (_, i) => Math.min(99.8, Math.round((90 + (9.8 * i) / 25 + r.normal() * 0.4) * 10) / 10)));
};
const answer = (t: ReturnType<typeof forecastTakeaway>) => {
  expect(t.kind).toBe("answer");
  return t;
};
const NOTE_BELOW = /The range goes below 0\. Profit has never been below 0\./;
const noteOf = (t: ReturnType<typeof forecastTakeaway>) => t.notes.join(" ");
/** The two printed ends of a Takeaway's range as numbers (the text is "lo – hi", with the minus sign "−" and a unit). */
const printedEnds = (t: ReturnType<typeof forecastTakeaway>) => t.range!.text.split(" – ").map((e) => Number(e.replace("−", "-").replace(/[^0-9.-]/g, "")));

describe("where a range crosses a bound the history never crossed", () => {
  it("is found for 0 on any Metric and for 100 only on a percentage, and only where no recorded value crossed it (against the reference written apart)", () => {
    const grid = [[], [0, 5], [3, 9], [-1, 4], [0, 50, 100], [0, 50, 101], [-2, 120], [-0.3, 100.3], [-0.03, 100.03]];
    for (const isShare of [false, true]) {
      for (const recorded of grid) {
        for (const [low, high] of [[-3, 4], [0.5, 4], [10, 99], [10, 130], [-3, 130], [101, 140], [0, 100], [-0.5, 100.5], [-0.11, 5], [-0.49, 100.49], [-0.51, 100.51], [-0.04, 100.04], [-0.06, 100.06], [-0.2, 100.2]]) {
          for (const decimals of [0, 1, 2]) {
            expect(rangeCrossings(recorded, { lo: low, hi: high }, isShare, decimals), `${isShare} ${recorded} ${low}..${high} to ${decimals}`).toEqual(referenceCrossings(recorded, low, high, isShare, decimals));
          }
        }
      }
    }
  });
  it("calls a step only rounding if it is no larger than the last digit and the line moves at least two digits over the series", () => {
    expect([referenceRoundingOnly(1, 34, 0), referenceRoundingOnly(1, 0.9, 0), referenceRoundingOnly(1.01, 34, 0), referenceRoundingOnly(0.1, 0.1, 1), referenceRoundingOnly(0.1, 3, 1)]).toEqual([true, false, false, false, true]);
  });
});

describe("the note never disagrees with the range printed beside it", () => {
  it("says nothing of 0 for orders whose low end is about -0.2, printed as 0 (the series that said \"The range goes below 0\" beside \"0 – 5\")", () => {
    const orders = metric({ slug: "orders", name: "Orders", unit: "", unit_position: "after", format: "number", decimals: 0, aggregation: "sum", polarity: "higher", target_min: null, target_max: null });
    const t = answer(forecastTakeaway(orders, months("2022-01", [13, 12, 11, 10, 10, 9, 8, 7, 7, 6, 3, 6]), ctx));
    expect(t.range!.lo).toBeLessThan(0);
    expect(t.range!.lo).toBeGreaterThan(-0.5);
    expect(t.range!.text.startsWith("0 – ")).toBe(true);
    expect(noteOf(t)).not.toMatch(/The range goes/);
  });
  it("holds on seeded falling series, to 0, 1 and 2 places: a note of 0 exactly where the printed low end is below 0, and of 100 exactly where the printed high end is above 100", () => {
    let below = 0;
    let rounded = 0;
    for (const decimals of [0, 1, 2]) {
      const m = metric({ slug: "x", name: "Orders", unit: "", unit_position: "after", format: "number", decimals, aggregation: "sum", polarity: "higher", target_min: null, target_max: null });
      for (let seed = 1; seed <= 150; seed++) {
        const r = seeded(7000 + seed);
        const scale = 10 ** -decimals;
        const values = Array.from({ length: 12 }, (_, i) => Math.round((13 - (10 * i) / 11 + r.normal() * 0.8) / scale) * scale + 5 * scale).map((v) => Math.max(v, 0));
        const t = forecastTakeaway(m, months("2022-01", values), ctx);
        if (t.kind !== "answer" || !t.range) continue;
        const [lo] = printedEnds(t);
        const says = /The range goes below/.test(noteOf(t));
        expect(says, `${decimals} places, seed ${seed}: ${t.range.text}`).toBe(lo < 0);
        if (lo < 0) below++;
        if (t.range.lo < 0 && lo >= 0) rounded++;
      }
    }
    // Both the notes and the near misses that round to 0 occur.
    expect(below).toBeGreaterThan(20);
    expect(rounded).toBeGreaterThan(0);
    let above = 0;
    let near = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const t = answer(forecastTakeaway(share, rising(seed), ctx));
      const hi = printedEnds(t)[1];
      expect(/The range goes above 100/.test(noteOf(t)), `seed ${seed}: ${t.range!.text}`).toBe(hi > 100);
      if (hi > 100) above++;
      if (t.range!.hi > 100 && hi <= 100) near++;
    }
    expect(above).toBeGreaterThan(30);
    expect(near).toBeGreaterThanOrEqual(0);
  });
});

describe("a printed end of a thousand or more is still read as a number", () => {
  it("finds a high end of 1,234 % above 100 and a low end of -1,234 below 0 (a group mark in the printed text must not hide it)", () => {
    expect(rangeCrossings([5, 50], { lo: 1, hi: 1234.4 }, true, 0)).toEqual({ below: false, above: true });
    expect(rangeCrossings([5, 50], { lo: -1234.4, hi: 1 }, false, 0)).toEqual({ below: true, above: false });
  });
});

describe("the recorded values are compared as printed (issue #2558)", () => {
  it("a value of 100.3 shown as 100 never passed 100, and one of -0.3 shown as 0 never went below 0", () => {
    expect(rangeCrossings([90, 100.3], { lo: 95, hi: 101 }, true, 0)).toEqual({ below: false, above: true });
    expect(rangeCrossings([-0.3, 5], { lo: -1, hi: 4 }, false, 0)).toEqual({ below: true, above: false });
    // At one decimal both show, so the history did cross and nothing is said.
    expect(rangeCrossings([90, 100.3], { lo: 95, hi: 101 }, true, 1)).toEqual({ below: false, above: false });
    expect(rangeCrossings([-0.3, 5], { lo: -1, hi: 4 }, false, 1)).toEqual({ below: false, above: false });
  });
});

describe("a forecast of falling added-up amounts (profit per month, 60 down to 9)", () => {
  it("is never refused and never cut, and says in a note where the range crosses 0", () => {
    let crossed = 0;
    let clear = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = seeded(seed);
      const values = Array.from({ length: 24 }, (_, i) => Math.round(60 - (51 * i) / 23 + r.normal() * 2));
      const t = answer(forecastTakeaway(count, months("2022-01", values), ctx));
      expect(t.sentence, `seed ${seed}`).not.toMatch(/cannot/);
      expect(noteOf(t), `seed ${seed}`).not.toMatch(/cannot|stops there|no forecast/);
      // The note follows the range as printed: a low end that prints as 0 is not below 0.
      if (printedEnds(t)[0] < 0) {
        crossed++;
        expect(noteOf(t), `seed ${seed}: ${t.sentence}`).toMatch(NOTE_BELOW);
      } else {
        clear++;
        expect(noteOf(t)).not.toMatch(/The range goes/);
      }
    }
    // Both kinds of series occur, so the note and its absence are both exercised.
    expect(crossed).toBeGreaterThan(20);
    expect(clear).toBeGreaterThan(20);
  });
  it("gives a forecast, with the note, for a date where the expected value itself is below 0", () => {
    const r = seeded(7);
    const values = Array.from({ length: 26 }, (_, i) => Math.round(40 - (34 * i) / 25 + r.normal() * 1.5));
    const t = answer(forecastTakeaway(count, months("2022-01", values), ctx, { by: "2024-10-01" }));
    expect(t.range!.lo).toBeLessThan(0);
    expect(noteOf(t)).toMatch(NOTE_BELOW);
  });
});

describe("a forecast of a growth rate in percent that falls from 9 to 1.5", () => {
  it("is not refused: the range goes below 0 % and the note says the history never did", () => {
    const growth = metric({ slug: "growth", name: "Revenue growth", unit: "%", unit_position: "after", format: "percent", decimals: 1, aggregation: "average", polarity: "higher", target_min: null, target_max: null });
    const r = seeded(11);
    const values = Array.from({ length: 24 }, (_, i) => Math.round((9 - (7.5 * i) / 23 + r.normal() * 0.3) * 10) / 10);
    const t = answer(forecastTakeaway(growth, months("2022-01", values), ctx, { by: "2024-12-01" }));
    expect(t.range!.lo).toBeLessThan(0);
    expect(noteOf(t)).toContain("The range goes below 0.0 %. Revenue growth has never been below 0.0 %.");
    expect(t.sentence).not.toMatch(/cannot/);
  });
});

describe("a forecast of a percentage rising towards 100", () => {
  it("is never cut or refused and notes where the range goes above 100 %", () => {
    let noted = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const t = answer(forecastTakeaway(share, rising(seed), ctx));
      expect(noteOf(t)).not.toMatch(/cannot|stops there/);
      if (t.range!.hi > 100) {
        noted++;
        expect(noteOf(t), `seed ${seed}`).toContain("The range goes above 100.0 %. Share has never been above 100.0 %.");
      } else expect(noteOf(t)).not.toMatch(/above 100/);
    }
    expect(noted).toBeGreaterThan(30);
  });
  it("judges the range by its own 80 % spread: a wide scatter near the top is noted, a near-exact line far below it is not", () => {
    // Scatter of about 6 around 90, nothing above 100: the upper end of the range goes past 100 on most seeds, and the note says so exactly then.
    let noted = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = seeded(500 + seed);
      const values = Array.from({ length: 30 }, () => Math.min(100, Math.round((90 + r.normal() * 6) * 10) / 10));
      const t = answer(forecastTakeaway(share, months("2022-01", values), ctx));
      const goes = t.range!.hi > 100;
      if (goes) noted++;
      expect(noteOf(t).includes("The range goes above 100.0 %"), `seed ${seed}: hi ${t.range!.hi}`).toBe(goes);
    }
    expect(noted).toBeGreaterThan(10);
    // A line that is exact to the rounding: the range is a hair wide, far below 100, and nothing is said about 100.
    const line = answer(forecastTakeaway(share, months("2022-01", Array.from({ length: 24 }, (_, i) => Math.round((60 + 0.5 * i) * 10) / 10)), ctx));
    expect(line.range!.hi).toBeLessThan(80);
    expect(noteOf(line)).not.toMatch(/above 100/);
  });
  it("takes a Metric for a percentage by its format or by its unit, and by nothing else", () => {
    const upTo = (over: Parameters<typeof metric>[0]) => answer(forecastTakeaway(metric({ slug: "x", name: "Rate", aggregation: "average", polarity: "higher", target_min: null, target_max: null, decimals: 1, unit_position: "after", ...over }), rising(4), ctx));
    const formatOnly = upTo({ format: "percent", unit: "" });
    const unitOnly = upTo({ format: "number", unit: "%" });
    const neither = upTo({ format: "number", unit: "" });
    for (const t of [formatOnly, unitOnly, neither]) expect(t.range!.hi).toBeGreaterThan(100);
    expect(noteOf(formatOnly)).toMatch(/The range goes above 100\.0\. Rate has never been above 100\.0\./);
    expect(noteOf(unitOnly)).toMatch(/The range goes above 100\.0 %\. Rate has never been above 100\.0 %\./);
    expect(noteOf(neither)).not.toMatch(/above 100/);
  });
  it("says nothing of 100 for a Metric that is not a percentage", () => {
    const t = answer(forecastTakeaway(free, months("2022-01", Array.from({ length: 24 }, (_, i) => 50 + 2 * i + (i % 3))), ctx));
    expect(noteOf(t)).not.toMatch(/The range goes/);
  });
});

describe("a Metric that has been below 0", () => {
  it("gets no note where the range goes below 0", () => {
    const r = seeded(3);
    const t = answer(forecastTakeaway(free, months("2022-01", Array.from({ length: 26 }, (_, i) => Math.round(40 - 2 * i + r.normal() * 1.5))), ctx, { by: "2024-10-01" }));
    expect(t.range!.lo).toBeLessThan(0);
    expect(noteOf(t)).not.toMatch(/The range goes/);
  });
});

describe("how often the range holds", () => {
  it("is about four times in five on a falling level kept at 0 or above, the next value included even where it is below 0 (nothing is cut)", () => {
    let inside = 0;
    let tried = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = seeded(1000 + seed);
      const level = (i: number) => 60 - 2.2 * i;
      const values = Array.from({ length: 24 }, (_, i) => Math.max(0, Math.round(level(i) + r.normal() * 3)));
      const next = Math.round(level(24) + r.normal() * 3);
      const t = forecastTakeaway(count, months("2022-01", values), ctx, { by: "2024-01-01" });
      if (t.kind !== "answer") continue;
      tried++;
      if (next >= t.range!.lo && next <= t.range!.hi) inside++;
    }
    expect(tried).toBe(400);
    expect(inside / tried).toBeGreaterThan(0.72);
    expect(inside / tried).toBeLessThan(0.92);
  });
});

describe("the straight falling line that was said to have changed level", () => {
  it("is not said to have changed its level when a step is only the rounding of the values", () => {
    let said = 0;
    for (let seed = 1; seed <= 200; seed++) {
      // 40 down to 6, each value rounded to a whole number, nothing else on it.
      const n = 24 + (seed % 7);
      const line = months("2022-01", Array.from({ length: n }, (_, i) => Math.round(40 - (34 * i) / (n - 1))));
      const t = forecastTakeaway(count, line, ctx);
      if (t.kind === "answer" && t.cautions.some((c) => /level of .* changed/.test(c))) said++;
    }
    expect(said).toBe(0);
  });
  it("still flags a real step in a small count: six months of 1, then six of 2", () => {
    const doubling = months("2022-01", [...Array(6).fill(1), ...Array(6).fill(2)]);
    expect(levelShift(doubling, "month")?.big).toBe(true);
  });
  it("still finds a step that is large against the line's own scatter", () => {
    const r = seeded(5);
    const values = Array.from({ length: 30 }, (_, i) => Math.round((i < 15 ? 100 : 160) + r.normal() * 3));
    expect(levelShift(months("2022-01", values), "month")?.big).toBe(true);
  });
});
