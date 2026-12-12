// The width of an 80 % range, read from how the Method itself missed (GLOSSARY: Takeaway, Method; spec 0041). Pure.
//
// A forecast's model spread assumes one thing about the misses (that Holt's or Holt-Winters' own model is the process that made the
// series). Measured on made-up series, a range worked out that way holds about 9 in 10 where the series is a straight line plus
// noise (heavy-tailed or not) and about 7 in 10 on a random walk or a series that carries over from the last period (#2498, #2538), and no single multiplier is
// right for both. So the range is read from the misses of the same Method on the same series instead: from every period at least
// WARM_UP values in, the value `h` periods on is forecast from what was known then and set against what came. The range for `h` periods
// ahead is the size of the miss that 4 in 5 of those misses did not exceed (split-conformal: the ⌈4 (m + 1) / 5⌉-th smallest of m
// misses, which holds a next miss of the same kind at least 4 times in 5 when the misses are exchangeable). No distribution is assumed,
// so heavy tails and outliers need no special case. With fewer than MIN_MISSES such misses the model spread is kept.
import { nearest, minus, plus, times, type Fraction } from "../exact";
import type { HoltStep } from "../forecast";
import type { SeasonalFit } from "./holt-winters";
import { Z80 } from "./normal-curve";

/** The values a Method must have seen before a forecast from that point counts as a test of it: the first few steps of an exponential smoothing are start-up, not typical. */
export const WARM_UP = 8;

/** Fewer misses than this and the 4-in-5 point of them is the largest, which says nothing: the model's own spread is kept. */
export const MIN_MISSES = 4;

const size = (a: Fraction): number => Math.abs(nearest(a));
const whole = (n: number): Fraction => ({ num: BigInt(n), den: BigInt(1) });

/** The size of the miss that at least 4 in 5 of `sizes` stay within: the ⌈4 (m + 1) / 5⌉-th smallest of m, or null where m is below MIN_MISSES. */
export function fourInFive(sizes: readonly number[]): number | null {
  const m = sizes.length;
  if (m < MIN_MISSES) return null;
  // ⌈4 (m + 1) / 5⌉ in whole numbers.
  const rank = Math.floor((4 * (m + 1) + 4) / 5);
  return [...sizes].sort((a, b) => a - b)[rank - 1];
}

/** The sizes of the misses of Holt's forecast `h` periods ahead, made from each point from WARM_UP values on (`steps` of `holtFit`, `ys` its values). */
export function holtMisses(ys: readonly Fraction[], steps: readonly HoltStep[], h: number): number[] {
  const out: number[] = [];
  for (const s of steps) {
    if (s.index < WARM_UP || s.index + h > ys.length) continue;
    out.push(size(minus(ys[s.index + h - 1], plus(s.level, times(whole(h), s.trend)))));
  }
  return out;
}

/** The same for the seasonal Method, from the third season on (its first two are what it starts from); a period with no value is not a test. */
export function seasonalMisses(fit: SeasonalFit, h: number): number[] {
  const out: number[] = [];
  for (const s of fit.steps) {
    const y = fit.cell.get(s.index + h - 1);
    if (s.index < 2 * fit.season || y === undefined || h > fit.season) continue;
    out.push(size(minus(y, plus(plus(s.level, times(whole(h), s.trend)), s.ahead[h - 1]))));
  }
  return out;
}

/**
 * The spreads the 80 % ranges are made with, one per period ahead: where the misses allow it, the 4-in-5 miss divided by `Z80` (so that
 * `Z80` spreads either side is the 4-in-5 miss), never smaller than the one before (a range does not narrow as it looks further); else the model's own, also where the 4-in-5 miss is 0 and the model's is not.
 */
export function calibratedSpreads(modelSd: readonly number[], missesAt: (h: number) => number[]): number[] {
  let before = 0;
  return modelSd.map((model, i) => {
    const miss = fourInFive(missesAt(i + 1));
    // No misses to read, or all of them zero while the model still has a spread (a jump after a flat run): the model's own, never a range of nothing.
    const read = miss === null || (miss === 0 && model > 0) ? model : miss / Z80;
    // A range does not narrow as it looks further, the model's own included.
    before = Math.max(before, read);
    return before;
  });
}
