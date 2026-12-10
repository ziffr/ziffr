// Change point (spec 0041, issue 2497; GLOSSARY: Analysis): how often it calls a change in series that have none, before and after it allows for
// carry-over, on seeded generated series, and how often it still finds the changes that are there. "Before" is the plain chance rule computed
// here from the kept share, n and the dates tried; "after" is `found`. The ceilings and floors sit just beyond what was measured on 1,000 to 2,000 seeded series a cell (docs/guides/methods.md has the table).
import { describe, expect, it } from "vitest";
import { series } from "../test/reference/methods-fixture";
import { changePoint, ONE_IN, ONE_LINE_WEIGHT } from "./change-point";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
type Gen = (n: number, r: () => number) => number[];
const ar = (phi: number, base: number) => (n: number, r: () => number) => {
  let e = 0;
  return Array.from({ length: n }, () => base + (e = phi * e + normal(r)));
};
const none: Record<string, Gen> = {
  "white noise with a gentle trend": (n, r) => Array.from({ length: n }, (_, i) => 100 + 0.2 * i + normal(r)),
  "random walk": (n, r) => {
    let v = 100;
    return Array.from({ length: n }, () => (v += normal(r)));
  },
  "carry-over 0.8": ar(0.8, 100),
  "carry-over 0.5": ar(0.5, 100),
  "season of 12 with a trend": (n, r) => Array.from({ length: n }, (_, i) => 100 + 0.5 * i + 5 * Math.sin((2 * Math.PI * i) / 12) + normal(r)),
  "carry-over held up by a floor at zero": (n, r) => {
    let e = 0;
    return Array.from({ length: n }, () => Math.max(0, 3 + (e = 0.6 * e + normal(r))));
  },
};
const real: Record<string, Gen> = {
  "a step of 5 spreads": (n, r) => Array.from({ length: n }, (_, i) => 100 + (i >= n / 2 ? 5 : 0) + normal(r)),
  "a step of 8 spreads": (n, r) => Array.from({ length: n }, (_, i) => 100 + (i >= n / 2 ? 8 : 0) + normal(r)),
  "a turn of 0.8 spreads a period": (n, r) => Array.from({ length: n }, (_, i) => 100 + (i >= n / 2 ? 0.8 * (i - n / 2) : 0) + normal(r)),
};

/** Share (in %) of `count` seeded series of `n` periods for which the plain chance rule and the rule with carry-over say "found". */
function rates(gen: Gen, n: number, count: number, seed: number) {
  const r = rng(seed);
  let [plain, after] = [0, 0];
  for (let s = 0; s < count; s++) {
    const res = changePoint(series(gen(n, r).map((v) => Math.round(v * 100) / 100)), "month");
    if (!res.ok) continue;
    if (res.kept !== null && (res.kept === 0 || -Math.log(res.kept) * (n - 4) > 2 * Math.log(ONE_IN * res.tries))) plain++;
    if (res.found) after++;
  }
  return { plain: (100 * plain) / count, after: (100 * after) / count };
}

describe("series with no change in them", () => {
  // Ceilings (in 100) are the measured rate plus room for the seed; the 12-period ones are measured on 1,000 series and sit at the figure the Methods guide
  // prints as its upper end, so the page never says less than the test allows. The plain bar's own rate is the proof that it was the problem.
  const ceiling: Record<string, [number, number]> = {
    "white noise with a gentle trend": [3, 3],
    "random walk": [7, 5],
    "carry-over 0.8": [7, 4],
    "carry-over 0.5": [5, 4],
    "season of 12 with a trend": [1, 1],
    "carry-over held up by a floor at zero": [5, 4],
  };
  for (const [name, gen] of Object.entries(none)) {
    for (const [at, n] of [12, 24].entries()) {
      it(`${name}, ${n} periods: found in at most ${ceiling[name][at]} of 100`, () => {
        const { after } = rates(gen, n, n === 12 ? 1000 : 300, 42 + n);
        expect(after).toBeLessThanOrEqual(ceiling[name][at]);
      });
    }
  }
  it("the plain bar called a random walk of 24 periods a change in over half of them, and carry-over 0.8 in over half", () => {
    expect(rates(none["random walk"], 24, 100, 66).plain).toBeGreaterThan(55);
    expect(rates(none["carry-over 0.8"], 24, 100, 66).plain).toBeGreaterThan(50);
  });
  it("never finds more than the plain bar did", () => {
    for (const gen of Object.values(none)) {
      const r = rates(gen, 24, 60, 7);
      expect(r.after).toBeLessThanOrEqual(r.plain);
    }
  });
});

describe("series with a change in them, what the allowance costs", () => {
  it("a step of 5 spreads over 60 periods is found in at least 95 of 100", () => {
    expect(rates(real["a step of 5 spreads"], 60, 100, 5).after).toBeGreaterThanOrEqual(95);
  });
  it("a turn of 0.8 spreads a period over 60 periods is found in at least 95 of 100", () => {
    expect(rates(real["a turn of 0.8 spreads a period"], 60, 100, 6).after).toBeGreaterThanOrEqual(95);
  });
  it("a step of 5 spreads over 36 periods is found in at least 80 of 100 (the plain bar: about 100)", () => {
    expect(rates(real["a step of 5 spreads"], 36, 400, 8).after).toBeGreaterThanOrEqual(80);
  });
  it("a step of 5 spreads over 24 periods is found in 52 to 68 of 100 (the plain bar: 98), and over 12 in 32 to 48", () => {
    const [at24, at12] = [rates(real["a step of 5 spreads"], 24, 400, 9).after, rates(real["a step of 5 spreads"], 12, 400, 9).after];
    expect(at24).toBeGreaterThanOrEqual(52);
    expect(at24).toBeLessThanOrEqual(68);
    expect(at12).toBeGreaterThanOrEqual(32);
    expect(at12).toBeLessThanOrEqual(48);
  });
  it("a step of 8 spreads over 12 periods is found in at least 75 of 100 (the plain bar: 98)", () => {
    expect(rates(real["a step of 8 spreads"], 12, 400, 10).after).toBeGreaterThanOrEqual(75);
  });
  // The cost the Methods guide names: one line through a bend leaves one long swing in its misses, which the allowance takes for carry-over, so
  // a turn in a short series is mostly missed (the plain bar finds it every time). This pins the measured rate; a better estimate of the carry-over
  // lifts it, and then these bounds move up on purpose (the follow-up issue).
  it("a turn of 0.8 spreads a period over 24 periods is found in 32 to 54 of 100 (the plain bar: 100), over 36 in at least 82", () => {
    const at24 = rates(real["a turn of 0.8 spreads a period"], 24, 400, 12);
    expect(at24.after).toBeGreaterThanOrEqual(32);
    expect(at24.after).toBeLessThanOrEqual(54);
    expect(at24.plain).toBeGreaterThanOrEqual(98);
    expect(rates(real["a turn of 0.8 spreads a period"], 36, 400, 13).after).toBeGreaterThanOrEqual(82);
  });
});

describe("the weight of the one-line reading", () => {
  // A fitted heuristic (see the head of change-point.ts), pinned so that a change of it is a decision.
  it("is four to one", () => expect(ONE_LINE_WEIGHT).toBe(0.8));
  it("a series that carries over reads as worth fewer periods than it has, and one that does not as all of them", () => {
    const r = rng(11);
    const walk = changePoint(series(none["random walk"](24, r).map((v) => Math.round(v * 100) / 100)), "month");
    const white = changePoint(series(Array.from({ length: 24 }, (_, i) => Math.round((100 + 0.2 * i + normal(r)) * 100) / 100)), "month");
    if (!walk.ok || !white.ok) throw new Error("no change point");
    expect(walk.effective).toBeLessThan(16);
    expect(white.effective).toBeGreaterThan(walk.effective);
    expect(white.effective).toBeLessThanOrEqual(24);
  });
  it("a noise-free step is still found, however few periods it is worth (nothing is left to miss)", () => {
    const res = changePoint(series(Array.from({ length: 12 }, (_, i) => (i < 6 ? 10 : 50) + (i % 2))), "month");
    expect(res.ok && res.found).toBe(true);
  });
});
