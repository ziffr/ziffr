// A forecast's expected value and range respect what the Metric cannot be (GLOSSARY: Takeaway; issue #2489): a count or an amount added up
// over a period never shows below 0 when none of its values ever did, a percentage never outside 0 to 100 when none of its values ever was.
// The range is cut at the bound and says so, or the forecast is refused where the expected value itself crosses. Seeded, no database.
import { describe, expect, it } from "vitest";
import { Z80 } from "../methods/normal-curve";
import { bandOf, beyond, forecastBounds, withTakeawayBand } from "../methods/forecast-choice";
import { referenceBigEnough, referenceEnds, referenceRange } from "../test/reference/forecast";
import { levelShift } from "../suitability";
import { metric, months } from "../test/fixtures";
import type { Point } from "../types";
import { forecastTakeaway } from "./forecast";

const ctx = { style: "1,234.5" as const };
const count = metric({ slug: "tickets", name: "Tickets", unit: "", unit_position: "after", format: "number", decimals: 0, aggregation: "sum", polarity: "lower", target_min: null, target_max: 5 });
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

/** Falling counts, 40 down to 6 over 26 months with a little noise (the series of the review). */
const falling = (seed: number): Point[] => {
  const r = seeded(seed);
  return months("2022-01", Array.from({ length: 26 }, (_, i) => Math.max(0, Math.round(40 - (34 * i) / 25 + r.normal() * 1.5))));
};
/** A share rising to 99.8 % over 26 months. */
const rising = (seed: number): Point[] => {
  const r = seeded(seed);
  return months("2022-01", Array.from({ length: 26 }, (_, i) => Math.min(99.8, Math.round((90 + (9.8 * i) / 25 + r.normal() * 0.4) * 10) / 10)));
};
const answer = (t: ReturnType<typeof forecastTakeaway>) => {
  expect(t.kind).toBe("answer");
  return t;
};

describe("what a Metric cannot be", () => {
  it("is 0 for an added-up count or amount that never was below it, 0 and 100 for a percentage that never left them, else nothing", () => {
    expect(forecastBounds(count, [40, 6, 0])).toEqual({ lo: 0, hi: null });
    expect(forecastBounds(count, [40, 6, -1])).toEqual({ lo: null, hi: null });
    expect(forecastBounds(share, [0, 50, 99.8])).toEqual({ lo: 0, hi: 100 });
    expect(forecastBounds(share, [-5, 50, 99.8])).toEqual({ lo: null, hi: 100 });
    expect(forecastBounds(share, [0, 50, 112])).toEqual({ lo: 0, hi: null });
    expect(forecastBounds({ ...count, format: "number", unit: "%", aggregation: "last" }, [1, 2])).toEqual({ lo: 0, hi: 100 });
    // An average, a last value or a Metric with no unit of its own says nothing about what it cannot be.
    expect(forecastBounds(free, [3, 4, 5])).toEqual({ lo: null, hi: null });
    expect(forecastBounds(count, [])).toEqual({ lo: null, hi: null });
  });
  it("cuts the band at a bound and never moves the expected value", () => {
    const band = withTakeawayBand([{ value: 2, sd: 3 }, { value: 50, sd: 3 }], { lo: 0, hi: null });
    expect(band.map((p) => [p.value, p.lo, p.hi])).toEqual([[2, 0, 2 + Z80 * 3], [50, 50 - Z80 * 3, 50 + Z80 * 3]]);
    expect(withTakeawayBand([{ value: 98, sd: 3 }], { lo: 0, hi: 100 })[0].hi).toBe(100);
    expect(withTakeawayBand([{ value: 98, sd: 3 }])[0].hi).toBe(98 + Z80 * 3);
  });
});

describe("the range and the bounds, against the reference written apart", () => {
  it("agree on a grid of values, spreads and recorded histories", () => {
    const histories = [[], [0, 5], [3, 9], [-1, 4], [0, 50, 100], [0, 50, 101], [-2, 120]];
    const kinds = [["sum", count], ["share", share], ["other", free]] as const;
    for (const [kind, m] of kinds) {
      for (const recorded of histories) {
        const ends = referenceEnds(kind, recorded);
        const bounds = forecastBounds(m, recorded);
        expect(bounds, `${kind} ${recorded}`).toEqual({ lo: ends.floor, hi: ends.ceiling });
        for (const value of [-5, -0.5, 0, 0.4, 3, 50, 99.6, 100, 100.5, 130]) {
          for (const spread of [0, 0.3, 2, 40]) {
            const want = referenceRange(value, spread, ends);
            if (want === null) expect(beyond(value, bounds), `${kind} ${recorded} ${value}`).not.toBeNull();
            else {
              expect(beyond(value, bounds)).toBeNull();
              const got = bandOf(value, spread, bounds);
              expect(got.lo).toBeCloseTo(want.low, 12);
              expect(got.hi).toBeCloseTo(want.high, 12);
            }
          }
        }
      }
    }
  });
  it("calls a step only a step if it is larger than the last digit", () => {
    expect([referenceBigEnough(1, 0), referenceBigEnough(1.01, 0), referenceBigEnough(-0.1, 1), referenceBigEnough(-0.2, 1)]).toEqual([false, true, false, true]);
  });
});

describe("a forecast of falling counts", () => {
  it("never shows a range below 0, in the sentence, the figures or the numbers, and says where it is cut", () => {
    let cut = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const t = forecastTakeaway(count, falling(seed), ctx);
      if (t.kind !== "answer") continue;
      expect(t.range!.lo, `seed ${seed}: ${t.sentence}`).toBeGreaterThanOrEqual(0);
      expect(t.figures.every((f) => f.value >= 0), t.sentence ?? "").toBe(true);
      expect(t.sentence, `seed ${seed}`).not.toMatch(/[-−]\d/);
      if (/cannot go below 0/.test(t.notes.join(" "))) cut++;
    }
    // The review's series reach the bound within the usual look ahead for a good share of the noise, so the cut is really exercised.
    expect(cut).toBeGreaterThan(20);
  });
  it("refuses, in plain words, where the expected value itself is below 0 when asked far ahead", () => {
    const t = forecastTakeaway(count, falling(7), ctx, { by: "2024-10-01" });
    expect(t.kind).toBe("refusal");
    expect(t.refusal).toMatch(/cannot go below 0/);
    expect(t.sentence).toBeNull();
  });
  it("keeps a range that does not reach 0 as it was, with no note", () => {
    const flat = months("2022-01", Array.from({ length: 24 }, (_, i) => 100 + ((i * 7) % 5)));
    const t = answer(forecastTakeaway(count, flat, ctx));
    expect(t.notes.join(" ")).not.toMatch(/cannot go/);
  });
  it("keeps a Metric that may be negative as it was", () => {
    const r = seeded(3);
    const t = forecastTakeaway(free, months("2022-01", Array.from({ length: 26 }, (_, i) => Math.round(40 - 2 * i + r.normal() * 1.5))), ctx, { by: "2024-10-01" });
    expect(t.kind).toBe("answer");
    expect(t.sentence).toMatch(/[-−]/);
  });
  it("holds the range about four times in five where the values stay inside the bound (the cut removes only what cannot happen)", () => {
    // The same process the review used: a level that falls with noise, next value drawn from it, kept at 0 or above, as a count is.
    let inside = 0;
    let tried = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = seeded(1000 + seed);
      const level = (i: number) => 60 - 2.2 * i;
      const values = Array.from({ length: 24 }, (_, i) => Math.max(0, Math.round(level(i) + r.normal() * 3)));
      const next = Math.round(level(24) + r.normal() * 3);
      const t = forecastTakeaway(count, months("2022-01", values), ctx, { by: "2024-01-01" });
      if (t.kind !== "answer" || next < 0) continue;
      tried++;
      if (next >= t.range!.lo && next <= t.range!.hi) inside++;
    }
    expect(tried).toBeGreaterThan(150);
    expect(inside / tried).toBeGreaterThan(0.72);
    expect(inside / tried).toBeLessThan(0.92);
  });
});

describe("a forecast of a share", () => {
  it("never expects more than 100 % or shows a range above it, and says where it is cut", () => {
    let cut = 0;
    let refused = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const t = forecastTakeaway(share, rising(seed), ctx);
      if (t.kind !== "answer") {
        refused++;
        expect(t.refusal).toMatch(/cannot go above 100/);
        continue;
      }
      expect(t.range!.hi, `seed ${seed}: ${t.sentence}`).toBeLessThanOrEqual(100);
      expect(t.range!.lo).toBeGreaterThanOrEqual(0);
      if (/cannot go above 100/.test(t.notes.join(" "))) cut++;
    }
    expect(cut + refused).toBeGreaterThan(30);
  });
});

describe("the straight falling line that was said to have changed level", () => {
  it("is not said to have changed its level when a step is only the rounding of the values", () => {
    let said = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = seeded(seed);
      // 40 down to 6, each value rounded to a whole number, nothing else on it.
      const n = 24 + (seed % 7) + (r.uniform() < 0 ? 1 : 0);
      const line = months("2022-01", Array.from({ length: n }, (_, i) => Math.round(40 - (34 * i) / (n - 1))));
      const t = forecastTakeaway(count, line, ctx);
      if (t.kind === "answer" && t.cautions.some((c) => /level of .* changed/.test(c))) said++;
    }
    expect(said).toBe(0);
  });
  it("still finds a step that is large against the line's own scatter", () => {
    const r = seeded(5);
    const values = Array.from({ length: 30 }, (_, i) => Math.round((i < 15 ? 100 : 160) + r.normal() * 3));
    expect(levelShift(months("2022-01", values), "month")?.big).toBe(true);
  });
});
