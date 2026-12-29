// Before and after, claim rates (GLOSSARY: Analysis, Takeaway): the seeded simulation the claim-rate tests share. No test of its own.
import type { Span } from "../periods";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import type { Point } from "../types";
import { afterDateTakeaway } from "../methods/before-after";

const RUNS = 1000;
const ctx: TakeawayContext = { style: "1,234.5" };
const unit: ValueUnit = { unit: "", unit_position: "after", decimals: 1 };

// A small seeded generator (mulberry32) and normal noise by Box-Muller: the same runs on every machine.
function noise(seed: number): () => number {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

/** `n` periods of a level of 100 with a cosine season whose peak falls in a random period of the year (of `length` periods: 12, 4, 52, or 7 for days), a
 * straight trend of `trend` a period, noise of 2 that carries over by `phi`, and the last `after` periods moved by `shift` %. */
function make(span: Span, n: number, amplitude: number, after: number, shift: number, seed: number, phi = 0, trend = 0): Point[] {
  const next = noise(seed);
  const length = span === "month" ? 12 : span === "quarter" ? 4 : span === "week" ? 52 : 7;
  const peak = Math.floor(((next() * 1e6) % length + length) % length);
  let miss = 0;
  return Array.from({ length: n }, (_, i) => {
    const at = span === "week" ? Date.UTC(2024, 0, 1) + i * 7 * 864e5 : span === "day" ? Date.UTC(2024, 0, 1) + i * 864e5 : Date.UTC(2024, span === "month" ? i : i * 3, 1);
    miss = phi * miss + 2 * next();
    const value = 100 * (i >= n - after ? 1 + shift / 100 : 1) + trend * i + amplitude * Math.cos((2 * Math.PI * (i - peak)) / length) + miss;
    return { period: new Date(at).toISOString().slice(0, 10), value: Math.round(value * 10) / 10 };
  });
}

/** The share of runs whose Takeaway says a change (the sentence names the 1 in 20 of the bar). */
export function said(span: Span, n: number, amplitude: number, after: number, shift: number, phi = 0, trend = 0): number {
  let claims = 0;
  for (let run = 0; run < RUNS; run++) {
    const points = make(span, n, amplitude, after, shift, 9000 + run * 13 + (n - after) * 101 + after * 7 + amplitude * 31, phi, trend);
    const t = afterDateTakeaway("Sales", points, span, points[n - after].period, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
  }
  return claims / RUNS;
}
