// The calibrated range (range-calibration.ts): the 4-in-5 point of the Method's own misses, against the definition written out on paper
// (every prefix forecast again from scratch), and the rules around it: too few misses keep the model's spread, a range never narrows.
import { describe, expect, it } from "vitest";
import { fractionOf } from "../exact";
import { holtFit } from "../forecast";
import { exactOf } from "../test/reference/exact";
import { fourInFiveOnPaper, referenceMissesAhead } from "../test/reference/forecast";
import { drawsOf, monthly } from "../nightly/sim";
import { fitHoltWinters, seasonalAhead } from "./holt-winters";
import { calibratedSpreads, fourInFive, holtMisses, MIN_MISSES, seasonalMisses, WARM_UP } from "./range-calibration";
import { Z80 } from "./normal-curve";
import { bestForecast } from "./forecast-choice";
import { shiftPeriod } from "../periods";
import { minus, nearest } from "../exact";

const series = (seed: number, n: number) => {
  const d = drawsOf(seed);
  return Array.from({ length: n }, (_, k) => Math.round((100 + 0.6 * k + 3 * d.t3()) * 100) / 100);
};

describe("the 4-in-5 point of a list of misses", () => {
  it("is the ⌈4 (m + 1) / 5⌉-th smallest, and none below four misses", () => {
    expect(fourInFive([])).toBeNull();
    expect(fourInFive([1, 2, 3])).toBeNull();
    expect(fourInFive([4, 1, 3, 2])).toBe(4); // m = 4: ⌈4⌉ = 4th
    expect(fourInFive([5, 1, 4, 2, 3])).toBe(5); // m = 5: ⌈4.8⌉ = 5th
    expect(fourInFive([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(8); // m = 9: ⌈8⌉ = 8th
    expect(fourInFive([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])).toBe(9); // m = 10: ⌈8.8⌉ = 9th
    expect(fourInFive([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19])).toBe(16); // m = 19: ⌈16⌉ = 16th
    expect(MIN_MISSES).toBe(4);
  });
  it("agrees with counting on paper, for every length from 4 to 60, and does not reorder what it is given", () => {
    const d = drawsOf(77);
    for (let m = 4; m <= 60; m++) {
      const sizes = Array.from({ length: m }, () => Math.abs(d.t3()));
      const copy = [...sizes];
      expect(fourInFive(sizes), `m = ${m}`).toBe(fourInFiveOnPaper(sizes));
      expect(sizes).toEqual(copy);
    }
  });
});

describe("the misses of Holt's forecast h periods ahead", () => {
  it("are those of forecasting every prefix again from scratch, for 1 to 6 periods ahead (30 series)", () => {
    for (let s = 0; s < 30; s++) {
      const values = series(1000 + s, 14 + (s % 20));
      const ys = values.map((v) => fractionOf(v));
      const { steps } = holtFit(ys);
      for (let h = 1; h <= 6; h++) {
        expect(holtMisses(ys, steps, h), `series ${s}, h ${h}`).toEqual(referenceMissesAhead(values.map(exactOf), h, WARM_UP));
      }
    }
  });
  it("count exactly the periods from the eighth value on that have a value h on", () => {
    const values = series(5, 20);
    const ys = values.map((v) => fractionOf(v));
    const { steps } = holtFit(ys);
    // Origins 8..(20 − h): 13 − h of them.
    for (let h = 1; h <= 6; h++) expect(holtMisses(ys, steps, h)).toHaveLength(13 - h);
    expect(holtMisses(ys.slice(0, 8), holtFit(ys.slice(0, 8)).steps, 1)).toEqual([]);
  });
});

describe("the misses of the seasonal forecast h periods ahead", () => {
  it("are those of fitting every prefix again from scratch, from the third season on (3 series, 3 seasons of 6)", () => {
    for (let s = 0; s < 3; s++) {
      const d = drawsOf(300 + s);
      const values = Array.from({ length: 30 }, (_, k) => Math.round((50 + 0.4 * k + 6 * Math.sin((2 * Math.PI * k) / 6) + 2 * d.z()) * 100) / 100);
      const fit = fitHoltWinters(monthly(values), "month", 6);
      if (!fit.ok) throw new Error("the fit must run");
      for (let h = 1; h <= 6; h++) {
        const want: number[] = [];
        for (let prefix = 12; prefix + h <= values.length; prefix++) {
          const earlier = fitHoltWinters(monthly(values.slice(0, prefix)), "month", 6);
          if (!earlier.ok) throw new Error("the prefix must run");
          want.push(Math.abs(nearest(minus(fractionOf(values[prefix + h - 1]), seasonalAhead(earlier.fit, h)))));
        }
        expect(seasonalMisses(fit.fit, h), `series ${s}, h ${h}`).toEqual(want);
      }
    }
  });
  it("count no period with no value, and nothing more than a season ahead", () => {
    const values = Array.from({ length: 30 }, (_, k) => 50 + k + (k % 6));
    const points = monthly(values).filter((_, k) => k !== 20);
    const fit = fitHoltWinters(points, "month", 6);
    if (!fit.ok) throw new Error("the fit must run");
    // Origins 12..29 for one ahead: 18; the one whose target is the missing period (index 20) is no test.
    expect(seasonalMisses(fit.fit, 1)).toHaveLength(17);
    expect(seasonalMisses(fit.fit, 7)).toEqual([]);
  });
});

describe("the spreads of the ranges", () => {
  it("are the 4-in-5 miss over Z80, so Z80 spreads either side is that miss", () => {
    const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const [spread] = calibratedSpreads([100], () => sizes);
    expect(Z80 * spread).toBeCloseTo(8, 12);
  });
  it("keep the model's own where there are fewer than four misses, and never narrow as the range looks further", () => {
    const model = [10, 11, 12, 13];
    const misses: Record<number, number[]> = { 1: [5, 5, 5, 5], 2: [1, 1, 1, 1], 3: [2, 2, 2], 4: [20, 20, 20, 20] };
    const out = calibratedSpreads(model, (h) => misses[h]);
    expect(out[0]).toBeCloseTo(5 / Z80, 12);
    expect(out[1]).toBeCloseTo(5 / Z80, 12); // 1 / Z80 would narrow
    expect(out[2]).toBe(12); // too few: the model's
    expect(out[3]).toBeCloseTo(20 / Z80, 12);
  });
  it("never narrow where the model's own is the smaller of two distances", () => {
    const out = calibratedSpreads([1, 2], (h) => (h === 1 ? [8, 8, 8, 8] : [1, 1]));
    expect(out[0]).toBeCloseTo(8 / Z80, 12);
    expect(out[1]).toBeCloseTo(8 / Z80, 12);
  });
  it("keep the model's where every miss is 0 but the model has a spread, and 0 where it has none", () => {
    expect(calibratedSpreads([5.6, 6], () => [0, 0, 0, 0, 0])).toEqual([5.6, 6]);
    expect(calibratedSpreads([0, 0], () => [0, 0, 0, 0])).toEqual([0, 0]);
  });
  it("gives a range for 29 values of 100 and then 130, not a range of nothing", () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ period: shiftPeriod("2021-01-01", "month", i), value: i === 29 ? 130 : 100 }));
    const best = bestForecast(pts, "month", 12, { seasonal: false })!;
    for (const p of best.points) expect(p.sd).toBeGreaterThan(0);
    expect(best.points.map((p) => p.sd)).toEqual(best.points.map((p) => p.modelSd));
  });
});
