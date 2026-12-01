// What the two false-discovery simulations of the Heads-ups that move together share (spec 0041, ticket 13; GLOSSARY: Heads-up):
// the seeded series and the scan of a Workspace of them. Used by methods/heads-up-simulation.test.ts and
// methods/heads-up-pair-simulation.test.ts, two files so that their runs go side by side.
import { headsUpsFrom } from "../../methods/heads-up";
import { scanPairs } from "../../methods/pair-scan";

// The full size (100 runs of each kind, 20 of each planted case) runs in the `numbers` job (NUMBERS_RUNS of 1,000 or more); a plain
// test run, which has a time limit, uses a quicker size. The runs are seeded, so each size gives the same answer every time: the
// quick one is the first runs of the full one, and its thresholds were read off those runs, not chosen to be luck-proof.
export const FULL = Number(process.env.NUMBERS_RUNS) >= 1000;
export const RUNS = FULL ? 100 : 20;
export const PLANT = FULL ? 20 : 6;
const ctx = { style: "1,234.5" as const };

function rng(state: number) {
  let a = state;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const normalsOf = (state: number) => { const r = rng(state); return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); };
const month = (k: number) => new Date(Date.UTC(2020, k, 1)).toISOString().slice(0, 10);

type Family = (n: number, z: () => number) => number[];
export const FAMILIES: Record<string, Family> = {
  white: (n, z) => Array.from({ length: n }, () => 100 + 10 * z()),
  walk: (n, z) => { let v = 100; return Array.from({ length: n }, () => (v += z())); },
  drift: (n, z) => { let v = 100; return Array.from({ length: n }, () => (v += 1 + z())); },
  ar5: (n, z) => { let v = 0; return Array.from({ length: n }, () => (v = 0.5 * v + z())); },
  ar9: (n, z) => { let v = 0; return Array.from({ length: n }, () => (v = 0.9 * v + z())); },
  ar97: (n, z) => { let v = 0; return Array.from({ length: n }, () => (v = 0.97 * v + z())); },
  trendAr: (n, z) => { let v = 0; return Array.from({ length: n }, (_, k) => 2 * k + (v = 0.7 * v + 3 * z())); },
  growth: (n, z) => { let v = 0; return Array.from({ length: n }, (_, k) => 50 * 1.02 ** k + (v = 0.5 * v + z())); },
  ma3: (n, z) => { const w = Array.from({ length: n + 2 }, z); return Array.from({ length: n }, (_, k) => (w[k] + w[k + 1] + w[k + 2]) / 3); },
  ma12: (n, z) => { const w = Array.from({ length: n + 11 }, z); return Array.from({ length: n }, (_, k) => w.slice(k, k + 12).reduce((s, x) => s + x, 0) / 12); },
  // A running total of a running total: its changes are a random walk, the worst case for a correlation of changes.
  twice: (n, z) => { let v = 100; let d = 0; return Array.from({ length: n }, () => (v += d += 0.3 * z())); },
};
export const SCENARIOS: Record<string, string[]> = {
  "independent noise": ["white"],
  "trends and random walks": ["walk", "drift", "trendAr", "growth", "white"],
  "autocorrelated noise": ["ar5", "ar9", "ar97", "ma3", "ma12", "twice"],
};

const points = (values: number[]) => values.map((v, k) => ({ period: month(k), value: Math.round(v * 100) / 100 }));
export const metricsOf = (count: number) => Array.from({ length: count }, (_, i) => ({ id: i + 1, period: "month" as const }));
const today = (n: number) => month(n + 1);

/** The Heads-ups for a Workspace of these series, as a person who sees every Metric gets them. */
export function headsUpsFor(series: Map<number, number[]>, n: number) {
  const metrics = metricsOf(series.size);
  const rows = scanPairs(metrics, (id) => points(series.get(id)!), () => false, today(n), 1);
  return { rows, ups: headsUpsFrom(rows, new Map(metrics.map((m) => [m.id, `Metric ${m.id}`])), ctx) };
}
