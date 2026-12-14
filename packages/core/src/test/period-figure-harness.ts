// Test harness for Period Figures (spec 0110 "How we prove it", ticket H1; GLOSSARY: Period Figure, In-period Aggregation,
// Undo, Correction, Lock). The plain in-memory model (the oracle), a seeded operation generator and the one small
// interface (`FigureAdapter`) behind which a path to the database sits. Today's path is the four In-period Aggregations;
// the Raw Records path plugs in behind the same interface later, and the same sequences then run against it.
import { exactTotal, fractionOf, nearest, over, plus, type Fraction } from "../exact";
import type { SubmissionRule } from "../types";

/** How a Period Figure is made from the live values of its period (spec 0110): the Metric's In-period Aggregation. */
export type Aggregation = "last" | "first" | "sum" | "average" | "min" | "max";

/** Every aggregation, for tests that run all of them. */
export const AGGREGATIONS: readonly Aggregation[] = ["last", "first", "sum", "average", "min", "max"];

/** What today's In-period Aggregations make of the live values: the figure is the first value (reject), the last (replace, keep every value) or their sum (add up). */
export const RULE_AGGREGATION: Record<SubmissionRule, Aggregation> = { reject: "first", overwrite: "last", add: "sum", keep_both: "last" };

/** The figure of the values, oldest first; null for none. Exact: the sum is worked out on the digits (spec 0022), the average is the exact sum over the exact count. */
export function aggregate(kind: Aggregation, values: readonly number[]): number | null {
  if (!values.length) return null;
  if (kind === "last") return values[values.length - 1];
  if (kind === "first") return values[0];
  if (kind === "min") return Math.min(...values);
  if (kind === "max") return Math.max(...values);
  return exactTotal(values, kind === "sum" ? 1 : values.length);
}

/** What a fold keeps of many values so that no figure changes: the first and last, the smallest and largest, the exact sum and the count. */
export type Fold = { first: number; last: number; min: number; max: number; sum: Fraction; count: number };

/** Folds values (oldest first, at least one) into one summary. */
export function fold(values: readonly number[]): Fold {
  return { first: values[0], last: values[values.length - 1], min: Math.min(...values), max: Math.max(...values), sum: values.reduce((a, v) => plus(a, fractionOf(v)), { num: BigInt(0), den: BigInt(1) }), count: values.length };
}

/** The figure of folds in time order (each made of older values than the next); Average is the exact sum over the exact count, never an average of averages. */
export function figureOfFolds(kind: Aggregation, folds: readonly Fold[]): number | null {
  if (!folds.length) return null;
  if (kind === "last") return folds[folds.length - 1].last;
  if (kind === "first") return folds[0].first;
  if (kind === "min") return Math.min(...folds.map((f) => f.min));
  if (kind === "max") return Math.max(...folds.map((f) => f.max));
  const sum = folds.reduce((a, f) => plus(a, f.sum), { num: BigInt(0), den: BigInt(1) });
  const count = folds.reduce((a, f) => a + f.count, 0);
  return nearest(kind === "sum" ? sum : over(sum, { num: BigInt(count), den: BigInt(1) }));
}

/** One step of a sequence. */
export type Op = { kind: "submit"; value: number } | { kind: "undo" } | { kind: "lock" } | { kind: "decide"; accept: boolean } | { kind: "restart" };

/** What a step did. */
export type Outcome = "recorded" | "rejected" | "proposed" | "undone" | "undo_refused" | "locked" | "decided" | "ignored" | "restarted";

/** One path to the database for one Metric and one period, seen through the steps only. The figure is read as the stored Period Figure. */
export interface FigureAdapter {
  /** Applies a step and says what it did. */
  apply(op: Op): Promise<Outcome>;
  /** The Period Figure as stored now; null when the period has no value. */
  figure(): Promise<number | null>;
}

/** The oracle: the live values of one period under one rule, and what each step must do. No database, no sealing. */
export class PeriodModel {
  private live: number[] = [];
  private pending: number[] = [];
  private locked = false;
  private undoable = false;
  private corrected = false;
  private unchangedSent = false;
  constructor(readonly rule: SubmissionRule) {}

  /** The figure the stored Period Figure must equal. */
  figure(): number | null {
    return aggregate(RULE_AGGREGATION[this.rule], this.live);
  }

  /** True while the latest recorded value was one that left the figure as it was, so that Undo is refused as "unchanged" (finding 2 of #2689). */
  get lastValueChangedNothing(): boolean { return this.unchangedSent && !this.locked && !this.corrected && this.live.length > 0; }

  /** Applies a step and returns what it must do. */
  apply(op: Op): Outcome {
    if (op.kind === "restart") return "restarted";
    if (op.kind === "lock") {
      if (this.locked) return "ignored";
      this.locked = true;
      this.undoable = false;
      return "locked";
    }
    if (op.kind === "submit") {
      if (this.locked) { this.pending.push(op.value); return "proposed"; }
      if (this.rule === "reject" && this.live.length) return "rejected";
      const before = this.figure();
      this.live.push(op.value);
      // Finding 2: today a value that leaves the stored value as it was (0 added, the same number replacing it) cannot be undone ("unchanged").
      this.undoable = !this.corrected && (this.rule === "keep_both" || this.figure() !== before);
      this.unchangedSent = !this.corrected && !this.undoable;
      return "recorded";
    }
    if (op.kind === "undo") {
      if (this.locked || !this.undoable || !this.live.length) return "undo_refused";
      this.live.pop();
      this.undoable = false;
      this.unchangedSent = false;
      return "undone";
    }
    const value = this.pending.shift();
    if (value === undefined) return "ignored";
    // An accepted Correction joins the values, except under "reject", where its figure replaces the first value.
    // Finding 1: today accepting a Correction also ends the Lock (the period goes back to "submitted"), so the next value is recorded, not proposed. Finding 3: and the period can no longer be undone ("corrected").
    if (op.accept) { this.live = this.rule === "reject" ? [value] : [...this.live, value]; this.locked = false; this.undoable = false; this.corrected = true; }
    return "decided";
  }
}

/** A small seeded generator (mulberry32): the same seed gives the same numbers on every machine. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Values that have broken adders before: zero, negatives, tiny, huge and the famous 0.1 and 0.2. */
const VALUES = [0, 1, -1, 0.1, 0.2, 0.3, 2.5, -7.25, 10, 100, 0.001, 1234567.89, 1e9, -1e9, 3.14];

/** The steps of one sequence for a seed: 4 to 14 steps (`steps` changes that, as the soak does), mostly values, now and then Undo, a restart, a Lock and a decision on a Correction. */
export function generateOps(seed: number, steps: { min: number; max: number } = { min: 4, max: 14 }): { rule: SubmissionRule; ops: Op[] } {
  const next = seeded(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const rules: SubmissionRule[] = ["reject", "overwrite", "add", "keep_both"];
  const ops: Op[] = [];
  for (let i = steps.min + Math.floor(next() * (steps.max - steps.min + 1)); i > 0; i--) {
    const r = next();
    ops.push(r < 0.55 ? { kind: "submit", value: pick(VALUES) } : r < 0.72 ? { kind: "undo" } : r < 0.8 ? { kind: "restart" } : r < 0.86 ? { kind: "lock" } : { kind: "decide", accept: next() < 0.6 });
  }
  return { rule: pick(rules), ops };
}

/** How many sequences a run makes and from which seed: 200 by default (PERIOD_FIGURE_RUNS raises it, as the nightly run does); PERIOD_FIGURE_SEED replays (with PERIOD_FIGURE_RUNS=1, the seed a failure printed). */
export function sequenceRun(): { runs: number; seed: number } {
  const asked = Number(process.env.PERIOD_FIGURE_SEED);
  return { runs: Number(process.env.PERIOD_FIGURE_RUNS) || 200, seed: Number.isInteger(asked) && process.env.PERIOD_FIGURE_SEED ? asked : Math.floor(Math.random() * 2 ** 31) };
}

/**
 * The shortest sequence still failing that greedy removal finds: drops halves, then quarters, down to single steps, keeping a
 * removal when `fails` says the rest still fails. `fails` runs the steps against the database, so `budget` caps the runs.
 */
export async function shrinkOps(ops: readonly Op[], fails: (ops: readonly Op[]) => Promise<boolean>, budget = 150): Promise<Op[]> {
  let best = [...ops];
  let spent = 0;
  for (let size = Math.ceil(best.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) {
    for (let at = 0; at < best.length && spent < budget; ) {
      const rest = [...best.slice(0, at), ...best.slice(at + size)];
      spent++;
      if (rest.length > 0 && (await fails(rest))) best = rest;
      else at += size;
    }
  }
  return best;
}

/** One step of a State Feed sequence (spec 0110 ticket 7): two State Feeds and a person on one Sum Metric and one period. */
export type StateOp =
  | { kind: "set"; feed: 0 | 1; values: number[] }
  | { kind: "empty"; feed: 0 | 1 }
  | { kind: "emptyUnflagged"; feed: 0 | 1 }
  | { kind: "person"; value: number }
  | { kind: "undoPerson" }
  | { kind: "correction"; value: number }
  | { kind: "rollup" }
  | { kind: "restart" };

/** What a State step did: the answer a Feed gets (recorded, unchanged, refused), or what the person's value, Undo or Correction did. */
export type StateOutcome = "recorded" | "unchanged" | "refused" | "undone" | "corrected" | "ignored";

/**
 * The oracle for State Feeds on a Sum Metric with "Feed wins over other channels" off: each Feed's newest set replaces only its own set; people's values stay; an
 * identical resend is unchanged; an empty set is refused unless flagged, and removing the only thing in the period is refused. A Correction stands for everything
 * in the period, so a Feed that had sent before has its changed sets refused. A person can Undo only their own value while it is the latest write, never after a
 * Correction, and not once the roll-up job folded it.
 */
export class FeedStateModel {
  private sets: (number[] | null)[] = [null, null];
  private last: (string | null)[] = [null, null];
  private people: number[] = [];
  private undoable = false;
  private corrected = false;
  /** The figure the stored Period Figure must equal. */
  figure(): number | null {
    const all = [...this.people, ...(this.sets[0] ?? []), ...(this.sets[1] ?? [])];
    return all.length ? aggregate("sum", all) : null;
  }
  /** Applies a step and says what it must do. */
  apply(op: StateOp): StateOutcome {
    if (op.kind === "restart") return "ignored";
    // The job leaves a period that holds a set; without one it folds the people's values, which then cannot be taken back.
    if (op.kind === "rollup") { if (this.sets.every((s) => s === null)) this.undoable = false; return "ignored"; }
    if (op.kind === "person") { this.people.push(op.value); this.undoable = !this.corrected; return "recorded"; }
    if (op.kind === "undoPerson") {
      if (!this.undoable) return "refused";
      this.people.pop(); this.undoable = false;
      return "undone";
    }
    if (op.kind === "correction") {
      if (this.figure() === null) return "ignored";
      // The corrected figure is all the period holds; what each Feed sent last is still remembered.
      this.people = [op.value]; this.sets = [null, null]; this.undoable = false; this.corrected = true;
      return "corrected";
    }
    if (op.kind === "emptyUnflagged") return "refused";
    if (op.kind === "empty") {
      if (this.sets[op.feed] === null) return "unchanged";
      if (!this.people.length && this.sets[1 - op.feed] === null) return "refused";
      this.sets[op.feed] = null; this.last[op.feed] = null; this.undoable = false;
      return "recorded";
    }
    const key = [...op.values].sort((a, b) => a - b).join(",");
    if (this.last[op.feed] === key) return "unchanged";
    // Sent before and no longer live: a Correction stands in its place.
    if (this.last[op.feed] !== null && this.sets[op.feed] === null) return "refused";
    this.sets[op.feed] = [...op.values]; this.last[op.feed] = key; this.undoable = false;
    return "recorded";
  }
}

/** The steps of one State sequence for a seed: mostly sets (small pools, so identical resends and alternations happen), now and then an empty answer, a refused empty set without the flag, a person's value (often undone right after), a Correction, a roll-up job and a restart. */
export function generateStateOps(seed: number): StateOp[] {
  const next = seeded(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const pools: number[][] = [[1, 2], [2, 1], [0.1, 0.2], [5], [-3, 0, 7.25], [1e9, -1e9, 3.14], [10, 10, 10]];
  const ops: StateOp[] = [];
  for (let i = 4 + Math.floor(next() * 11); i > 0; i--) {
    const r = next(); const feed = (next() < 0.5 ? 0 : 1) as 0 | 1;
    ops.push(r < 0.45 ? { kind: "set", feed, values: pick(pools) } : r < 0.55 ? { kind: "empty", feed } : r < 0.6 ? { kind: "emptyUnflagged", feed } : r < 0.74 ? { kind: "person", value: pick([1, 2.5, -4, 0.1, 100]) }
      : r < 0.8 ? { kind: "undoPerson" } : r < 0.86 ? { kind: "correction", value: pick([9, -2.5, 42]) } : r < 0.93 ? { kind: "rollup" } : { kind: "restart" });
    if (ops[ops.length - 1].kind === "person" && next() < 0.4) ops.push({ kind: "undoPerson" });
  }
  return ops;
}
