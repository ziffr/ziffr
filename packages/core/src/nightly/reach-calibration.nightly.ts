// Calibration of the reach chance (GLOSSARY: Target Range, Takeaway; spec 0041, Method "Reach chance"): when the Method says "x in 10"
// that a Metric reaches its Target, does it reach it about x times in 10? Series are made by a known model; the Method forecasts from the
// first 36 values; a Target is set at a spread of distances from the forecast; the chance the Method gives is put in tenths and each tenth
// is compared with the share of series that really reached the Target. Two models: the one the forecast assumes (a level and a trend with
// misses, so a fault is the Method's) and a random walk (where the range is known to be a little narrow: a wrong-model case).
// Tolerance: each bin's observed share within max(10 points, 3 standard errors) of the mean chance the Method gave in it. The seed is printed.
import { describe, expect, it } from "vitest";
import { bestForecast } from "../methods/forecast-choice";
import { reachChance } from "../methods/reach-chance";
import { KNOWN_CALIBRATION_FAULTS } from "./known-faults";
import { drawsOf, monthly, report, SEED } from "./sim";

const SERIES = Number(process.env.NIGHTLY_RUNS) ? Number(process.env.NIGHTLY_RUNS) * 4 : 4000;
const TARGETS = 5;
const N = 36;
const cents = (v: number) => Math.round(v * 100) / 100;

type Model = { name: string; make: (n: number, d: ReturnType<typeof drawsOf>) => number[] };
const MODELS: Model[] = [
  // The model of the forecast: l ← l + b + α·e, b ← b + α·β·e (the smoothing of holt-winters.ts and forecast.ts), normal misses.
  { name: "level and trend with misses (the forecast's own model)", make: (n, d) => {
    let [level, trend] = [50, 2];
    return Array.from({ length: n }, () => { const e = 3 * d.z(); const y = level + trend + e; [level, trend] = [level + trend + 0.5 * e, trend + 0.15 * e]; return cents(y); });
  } },
  { name: "random walk (a wrong model)", make: (n, d) => { let v = 100; return Array.from({ length: n }, () => cents((v += 3 * d.z()))); } },
];

type Bin = { n: number; chance: number; reached: number };
const lines: string[] = [];
const failures: string[] = [];

describe("the reach chance says x in 10 and x in 10 happen", () => {
  for (const model of MODELS) for (const h of [1, 3]) {
    it(`${model.name}, ${h} ahead`, () => {
      const bins: Bin[] = Array.from({ length: 10 }, () => ({ n: 0, chance: 0, reached: 0 }));
      const d = drawsOf(SEED * 7 + h * 101 + model.name.length);
      for (let i = 0; i < SERIES; i++) {
        const values = model.make(N + h, d);
        const best = bestForecast(monthly(values.slice(0, N)), "month", 12, { horizon: 3 });
        if (!best) continue;
        const p = best.points[h - 1];
        for (let t = 0; t < TARGETS; t++) {
          // A Target "at least this much" at a distance from the forecast from 2.5 spreads below it to 2.5 above, so every tenth gets cases.
          const min = p.value + (d.u() * 5 - 2.5) * p.sd;
          const chance = reachChance({ value: p.value, sd: p.sd }, { min, max: null });
          if (chance === null) continue;
          const bin = bins[Math.min(9, Math.floor(chance * 10))];
          bin.n++;
          bin.chance += chance;
          if (values[N + h - 1] >= min) bin.reached++;
        }
      }
      lines.push(`#### ${model.name}, ${h} ahead`, "", "| Said | Cases | Mean chance said | Reached | Difference | State |", "|---|---|---|---|---|---|");
      for (const [k, b] of bins.entries()) {
        if (b.n < 30) { lines.push(`| ${k} in 10 | ${b.n} | | | | too few cases, not judged |`); continue; }
        const [said, seen] = [b.chance / b.n, b.reached / b.n];
        const tolerance = Math.max(0.1, 3 * Math.sqrt((said * (1 - said)) / b.n));
        const out = Math.abs(seen - said) > tolerance;
        lines.push(`| ${k} in 10 | ${b.n} | ${(said * 100).toFixed(1)} % | ${(seen * 100).toFixed(1)} % | ${((seen - said) * 100).toFixed(1)} points | ${out ? "OUT (tolerance " + (tolerance * 100).toFixed(0) + ")" : "ok"} |`);
        if (out) failures.push(`${model.name}, ${h} ahead, ${k} in 10: said ${(said * 100).toFixed(1)} %, reached ${(seen * 100).toFixed(1)} %`);
      }
      lines.push("");
    });
  }
  it("every tenth is within tolerance, or belongs to a known fault", () => {
    report([`### Reach chance against what happened`, "", `Seed ${SEED}, ${SERIES} series and ${TARGETS} Targets each. To reproduce: NIGHTLY_SEED=${SEED}.`, "", ...lines].join("\n"));
    const known = KNOWN_CALIBRATION_FAULTS.map((f) => f.why);
    const unexplained = failures.filter((f) => !KNOWN_CALIBRATION_FAULTS.some((k) => f.startsWith(k.kind ?? "\u0000")));
    expect(unexplained).toEqual([]);
    const stale = KNOWN_CALIBRATION_FAULTS.filter((k) => !failures.some((f) => f.startsWith(k.kind ?? "\u0000")));
    expect(stale.map((k) => `known fault #${k.issue} (${known.join("; ")}) no longer shows: remove it from known-faults.ts`)).toEqual([]);
  });
});
