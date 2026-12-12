// The reference model of Period Figures and its generator (spec 0110 "How we prove it", ticket H1): the oracle is
// checked on its own, without a database, so that when a database run differs, the model is known to be right.
import { describe, expect, it } from "vitest";
import { AGGREGATIONS, aggregate, figureOfFolds, fold, generateOps, PeriodModel, seeded, shrinkOps, SKIPPED_FINDINGS, skippedFinding, type Op } from "./test/period-figure-harness";

describe("the reference model", () => {
  it("makes each aggregation from the live values, oldest first", () => {
    const v = [3, 1, 2, 2];
    expect(AGGREGATIONS.map((k) => aggregate(k, v))).toEqual([2, 3, 8, 2, 1, 3]);
    expect(AGGREGATIONS.map((k) => aggregate(k, []))).toEqual([null, null, null, null, null, null]);
  });

  it("has no decimal noise, whatever the order (spec 0022)", () => {
    expect(aggregate("sum", [0.1, 0.2])).toBe(0.3);
    expect(aggregate("sum", [0.2, 0.1])).toBe(0.3);
    expect(aggregate("average", [0.1, 0.2])).toBe(0.15);
    expect(aggregate("sum", Array(10).fill(0.1))).toBe(1);
    expect(aggregate("average", [1, 2])).toBe(1.5);
    expect(aggregate("average", [1, 1, 2])).toBe(4 / 3);
  });

  it("gives the same Sum, Average, Min and Max in any order", () => {
    const next = seeded(7);
    const v = Array.from({ length: 40 }, () => Math.round((next() - 0.5) * 1e6) / 1e3);
    const shuffled = [...v].sort(() => next() - 0.5);
    for (const k of ["sum", "average", "min", "max"] as const) expect(aggregate(k, shuffled)).toBe(aggregate(k, v));
  });

  it("keeps every figure when old values are folded, Average as exact sum and count", () => {
    const next = seeded(11);
    for (let run = 0; run < 100; run++) {
      const v = Array.from({ length: 2 + Math.floor(next() * 20) }, () => Math.round((next() - 0.5) * 2e4) / 100);
      // Cut the list into 1 to 4 consecutive parts, each folded.
      const cuts = [...new Set(Array.from({ length: Math.floor(next() * 4) }, () => 1 + Math.floor(next() * (v.length - 1))))].sort((a, b) => a - b);
      const parts = [0, ...cuts, v.length].slice(0, -1).map((from, i, all) => v.slice(from, [...all.slice(1), v.length][i]));
      for (const k of AGGREGATIONS) expect(figureOfFolds(k, parts.map(fold))).toBe(aggregate(k, v));
    }
  });

  it("makes the same steps for the same seed, and different ones for another", () => {
    expect(generateOps(5)).toEqual(generateOps(5));
    expect(generateOps(5)).not.toEqual(generateOps(6));
  });
});

describe("the model of a period under each Submission Rule", () => {
  const run = (rule: ConstructorParameters<typeof PeriodModel>[0], ...steps: Parameters<PeriodModel["apply"]>[0][]) => {
    const m = new PeriodModel(rule);
    const out = steps.map((s) => m.apply(s));
    return { out, figure: m.figure() };
  };
  const send = (value: number) => ({ kind: "submit" as const, value });

  it("keeps the first value under reject, the last under replace, the sum under add up, the last under keep every value", () => {
    expect(run("reject", send(1), send(2))).toEqual({ out: ["recorded", "rejected"], figure: 1 });
    expect(run("overwrite", send(1), send(2))).toEqual({ out: ["recorded", "recorded"], figure: 2 });
    expect(run("add", send(0.1), send(0.2))).toEqual({ out: ["recorded", "recorded"], figure: 0.3 });
    expect(run("keep_both", send(1), send(2))).toEqual({ out: ["recorded", "recorded"], figure: 2 });
  });

  it("undoes the latest value once, and not after a Lock", () => {
    expect(run("add", send(1), send(2), { kind: "undo" }, { kind: "undo" })).toEqual({ out: ["recorded", "recorded", "undone", "undo_refused"], figure: 1 });
    expect(run("overwrite", send(1), { kind: "lock" }, { kind: "undo" })).toEqual({ out: ["recorded", "locked", "undo_refused"], figure: 1 });
  });

  it("holds a value for a locked period as a Correction until it is accepted", () => {
    expect(run("add", send(1), { kind: "lock" }, send(2))).toEqual({ out: ["recorded", "locked", "proposed"], figure: 1 });
    expect(run("add", send(1), { kind: "lock" }, send(2), { kind: "decide", accept: true })).toEqual({ out: ["recorded", "locked", "proposed", "decided"], figure: 3 });
    expect(run("add", send(1), { kind: "lock" }, send(2), { kind: "decide", accept: false })).toEqual({ out: ["recorded", "locked", "proposed", "decided"], figure: 1 });
    expect(run("reject", send(1), { kind: "lock" }, send(2), { kind: "decide", accept: true }).figure).toBe(2);
  });
});

describe("the steps left out on purpose", () => {
  it("lists the sealed no-change Undo with its issue, and skips exactly that step", () => {
    expect(SKIPPED_FINDINGS.map((f) => [f.name, f.issue])).toEqual([["sealed-no-change-undo", "#2724"]]);
    const m = new PeriodModel("add");
    m.apply({ kind: "submit", value: 5 });
    m.apply({ kind: "submit", value: 0 });
    expect(skippedFinding(m, { kind: "undo" }, true)).toBe("sealed-no-change-undo");
    expect(skippedFinding(m, { kind: "undo" }, false)).toBeNull();
    expect(skippedFinding(m, { kind: "submit", value: 1 }, true)).toBeNull();
    const changed = new PeriodModel("add");
    changed.apply({ kind: "submit", value: 5 });
    expect(skippedFinding(changed, { kind: "undo" }, true)).toBeNull();
  });
});

describe("the shrinking of a failing sequence (the soak's)", () => {
  it("keeps only the steps the failure needs", async () => {
    const ops: Op[] = [{ kind: "submit", value: 1 }, { kind: "undo" }, { kind: "submit", value: 2 }, { kind: "lock" }, { kind: "restart" }, { kind: "submit", value: 3 }];
    // "Fails" when a Lock comes after a submit of 2.
    const fails = async (rest: readonly Op[]) => { const at = rest.findIndex((o) => o.kind === "submit" && o.value === 2); return at >= 0 && rest.slice(at).some((o) => o.kind === "lock"); };
    expect(await shrinkOps(ops, fails)).toEqual([{ kind: "submit", value: 2 }, { kind: "lock" }]);
  });
  it("makes longer sequences when asked, and the same ones as before when not", () => {
    expect(generateOps(7, { min: 30, max: 40 }).ops.length).toBeGreaterThanOrEqual(30);
    expect(generateOps(7).ops.length).toBeLessThanOrEqual(14);
  });
});
