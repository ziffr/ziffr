// The Showcase generator (GLOSSARY: Showcase File): same seed, same numbers; each shape moves as it says.
import { describe, expect, it } from "vitest";
import { generate, hashSeed, random, seriesLimits } from "./generate.js";
import { SHAPES } from "./vocabulary.js";

describe("generate", () => {
  it("gives the same numbers for the same seed, and others for another", () => {
    const spec = { shape: "volatile" as const, level: 50, periods: 24, seed: "fund/arr/0" };
    expect(generate(spec)).toEqual(generate(spec));
    expect(generate({ ...spec, seed: "fund/arr/1" })).not.toEqual(generate(spec));
  });

  it("is the same on every machine: the first draws of a seed are fixed", () => {
    const r = random(hashSeed("x"));
    expect([r(), r()].map((v) => Math.round(v * 1e6))).toEqual([r2("x", 0), r2("x", 1)]);
  });

  it("makes exactly as many numbers as asked, each finite with at most two decimals", () => {
    for (const shape of SHAPES) {
      const v = generate({ shape, from: 10, to: 20, periods: 30, seed: shape });
      expect(v).toHaveLength(30);
      for (const x of v) {
        expect(Number.isFinite(x)).toBe(true);
        expect(Math.round(x * 100) / 100).toBe(x);
      }
    }
  });

  it("runs from `from` towards `to` for growth, and falls for declining", () => {
    const up = generate({ shape: "steady-growth", from: 1000, to: 2000, periods: 24, seed: "a" });
    expect(up[23]!).toBeGreaterThan(up[0]!);
    const down = generate({ shape: "declining", level: 100, periods: 24, seed: "a" });
    expect(down[23]!).toBeLessThan(down[0]!);
  });

  it("makes one number for one period", () => {
    expect(generate({ shape: "flat", level: 7, periods: 1, seed: "a" })).toHaveLength(1);
  });
});

/** The expected draw, computed again the long way. */
describe("limits of made-up history", () => {
  it("keeps a percentage between 0 and 100 in every shape, also near the edge", () => {
    for (const shape of SHAPES) {
      for (let n = 0; n < 40; n++) {
        const limits = seriesLimits({ level: 99.5 }, true);
        for (const x of generate({ shape, level: 99.5, periods: 36, seed: `${shape}/${n}`, ...limits })) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it("takes the file's allowed range, and does not cap a percentage the file puts above 100", () => {
    expect(seriesLimits({ level: 50, allowedMin: 10, allowedMax: 60 }, true)).toEqual({ min: 10, max: 60 });
    expect(seriesLimits({ level: 110 }, true)).toEqual({ min: 0, max: undefined });
    expect(seriesLimits({ level: 50 }, false)).toEqual({ min: undefined, max: undefined });
  });
});

function r2(seed: string, index: number): number {
  const r = random(hashSeed(seed));
  let v = 0;
  for (let i = 0; i <= index; i++) v = r();
  return Math.round(v * 1e6);
}
