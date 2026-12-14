// The shared parts of the nightly checks that run every Method on data its model did not make (GLOSSARY: Method, Takeaway;
// docs/guides/how-we-know-the-numbers-are-right.md): a seeded generator, the kinds of series whose assumptions fail
// (random walks, carry-over, season plus trend, heavy tails, series that cannot go below zero), the lengths, the size of a run,
// the tolerances and the table the job prints. Pure apart from reading the environment and writing the summary file.
import { appendFileSync } from "node:fs";
import type { Point } from "../types";

/** A seeded uniform generator (mulberry32): the same seed gives the same numbers on every machine. */
export function rng(state: number) {
  let a = state;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The draws a series is made from. */
export type Draw = { u: () => number; z: () => number; t3: () => number };

/** Uniform, normal (Box-Muller) and Student t with 3 degrees of freedom (a normal over the root of a chi-square over 3) draws from one seed. */
export function drawsOf(seed: number): Draw {
  const u = rng(seed);
  const z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const t3 = () => z() / Math.sqrt((z() ** 2 + z() ** 2 + z() ** 2) / 3);
  return { u, z, t3 };
}

/** The seed of this night: NIGHTLY_SEED if given (to reproduce a failure), else drawn from the clock; always printed. */
export const SEED = Number(process.env.NIGHTLY_SEED) || (Date.now() % 1_000_000) + 1;

/** How many series each cell of a table runs on: 1,000 at full size (the nightly job), less where NIGHTLY_RUNS says so. */
export const RUNS = Number(process.env.NIGHTLY_RUNS) || 1000;

/** The lengths in periods that every kind of series is run at. */
export const LENGTHS = [12, 24, 36, 60] as const;

const cents = (v: number) => Math.round(v * 100) / 100;

/** A kind of series whose model is not the one a Method assumes; `n` values of it, the first `n` of an endless process, so a forecast has later values to meet. */
export type Kind = { name: string; make: (n: number, d: Draw) => number[] };

const ar = (phi: number, scale: number, d: Draw) => {
  let v = 0;
  for (let i = 0; i < 50; i++) v = phi * v + scale * d.z();
  return () => (v = phi * v + scale * d.z());
};

/** The kinds of series: each is the same process for every Metric, drawn again and independently for each. */
export const KINDS: Kind[] = [
  { name: "random walk", make: (n, d) => { let v = 100; return Array.from({ length: n }, () => cents((v += d.z()))); } },
  { name: "carry-over 0.8", make: (n, d) => { const next = ar(0.8, 5, d); return Array.from({ length: n }, () => cents(100 + next())); } },
  { name: "season plus trend", make: (n, d) => { const phase = 2 * Math.PI * d.u(); return Array.from({ length: n }, (_, k) => cents(100 + 0.6 * k + 8 * Math.sin((2 * Math.PI * k) / 12 + phase) + 3 * d.z())); } },
  { name: "heavy tails (t, 3 df)", make: (n, d) => Array.from({ length: n }, () => cents(100 + 10 * d.t3())) },
  // A walk held at zero from below: a count or an amount that cannot be negative, often sitting on the floor.
  { name: "cannot go below zero", make: (n, d) => { let v = 6; return Array.from({ length: n }, () => cents((v = Math.max(0, v + 2 * d.z())))); } },
];

/** Monthly points from January 2020. */
export const monthly = (values: number[]): Point[] => values.map((value, k) => ({ period: new Date(Date.UTC(2020, k, 1)).toISOString().slice(0, 10), value }));

/** The ceiling for a false-alarm rate where the rule says 5 %: 7 % at full size; with fewer runs three standard errors above 5 %, so a small local run is not failed by luck. */
export const alarmCeiling = (runs: number) => Math.max(0.07, 0.05 + 3 * Math.sqrt((0.05 * 0.95) / runs));

/** The band the share of values inside a stated four-in-five range must be in: 80 % within 8 points at full size (the standard error at 1,000 runs is 1.3 points, and no Method keeps its range exactly on data it was not made for); wider with fewer runs. */
export const coverageBand = (runs: number): [number, number] => {
  const half = Math.max(0.08, 3 * Math.sqrt((0.8 * 0.2) / runs));
  return [0.8 - half, 0.8 + half];
};

/** One measured cell of a table: a Method on a kind of series at a length. */
export type Cell = { method: string; check: "false alarm" | "range coverage"; kind: string; n: number; runs: number; rate: number; ok: boolean; note?: string };

/**
 * A fault that is already known and filed: one entry for one Method on one kind of series at one number of periods (and the check, if the Method has two),
 * with the worst `rate` that was measured. While the issue is open the cell may be out of tolerance, but not worse than `rate` plus the margin of its
 * runs (`worseThan`): a new fault in the same Method shows as a cell nothing covers, or one worse than its entry. An entry whose cell falls back inside
 * the tolerance is stale and fails the job, so the entry is removed when the fix lands. `borderline` marks a rate near the edge of the tolerance,
 * where a cell may fall in or out by chance: it is never called stale.
 */
export type KnownFault = { method: string; kind: string; n: number; check?: Cell["check"]; rate: number; issue: number; why: string; borderline?: boolean };

/** A fault of the reach chance (reach-calibration.nightly.ts): the model it shows on, for the tenth that is out of tolerance. */
export type KnownCalibrationFault = { kind: string; issue: number; why: string };

const covers = (f: KnownFault, c: Cell) => f.method === c.method && f.kind === c.kind && f.n === c.n && (!f.check || f.check === c.check);

/** How far a cell may be beyond its entry's rate before it counts as a new fault: three standard errors of its runs and 2 points (6.7 points at 1,000 runs). */
const margin = (c: Cell) => 0.02 + 3 * Math.sqrt(0.25 / Math.max(c.runs, 1));

/** Whether a cell is worse than the known fault says: a false-alarm rate above it, or a range coverage farther from four in five than it. */
export const worseThan = (f: KnownFault, c: Cell) =>
  c.check === "false alarm" ? c.rate > f.rate + margin(c) : Math.abs(c.rate - 0.8) > Math.abs(f.rate - 0.8) + margin(c);

/** Splits the cells that are out of tolerance into the ones a known fault covers and the ones nothing covers or that are worse than their entry, and lists the faults that no longer show. */
export function judge(cells: Cell[], faults: KnownFault[]) {
  const bad = cells.filter((c) => !c.ok);
  const entry = (c: Cell) => faults.find((f) => covers(f, c));
  const unexplained = bad.filter((c) => { const f = entry(c); return !f || worseThan(f, c); });
  // A fault is called gone only at full size and where it is not borderline: at a reduced size, or where the true rate sits near the edge of the tolerance, a good night is chance.
  const stale = RUNS < 1000 ? [] : faults.filter((f) => !f.borderline && !bad.some((c) => covers(f, c)));
  return { unexplained, stale, expected: bad.filter((c) => !unexplained.includes(c)) };
}

/** The table of cells as Markdown, with the seed and size, for the job summary (GITHUB_STEP_SUMMARY) and the log. */
export function table(title: string, cells: Cell[], faults: KnownFault[], seed: number): string {
  const rows = cells.map((c) => {
    const known = !c.ok ? faults.find((f) => covers(f, c)) : undefined;
    const state = c.ok ? "ok" : known ? (worseThan(known, c) ? `WORSE THAN KNOWN FAULT #${known.issue} (${(known.rate * 100).toFixed(1)} %)` : `KNOWN FAULT #${known.issue}`) : "OUT OF TOLERANCE";
    return `| ${c.method} | ${c.check} | ${c.kind} | ${c.n} | ${c.runs} | ${(c.rate * 100).toFixed(1)} % | ${state}${c.note ? ` (${c.note})` : ""} |`;
  });
  return [`### ${title}`, "", `Seed ${seed}, ${cells[0]?.runs ?? 0} series per row. To reproduce: NIGHTLY_SEED=${seed}.`, "", "| Method | Check | Series | Periods | Runs | Rate | State |", "|---|---|---|---|---|---|---|", ...rows, ""].join("\n");
}

/** Writes a table to the log and, on GitHub, to the job summary. */
export function report(text: string) {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}
