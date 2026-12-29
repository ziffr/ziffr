// The rows of a Breakdown that fit a Finding (GLOSSARY: Finding, Breakdown): none past the box, none lost in silence.
import { describe, expect, it } from "vitest";
import { fitRows, middle, splitLabel } from "./row-fit";
import { mergeSteps } from "./story-panels";

const rows = [36, 30, 15, 9, 6, 4];

describe("fitRows", () => {
  it("draws every row when all fit", () => {
    expect(fitRows(rows, 6)).toEqual({ shown: rows, rest: [] });
  });
  it("keeps one line for the rest and loses no row", () => {
    for (let room = 0; room < 6; room++) {
      const { shown, rest } = fitRows(rows, room);
      expect(shown.length).toBeLessThanOrEqual(Math.max(0, room - 1));
      expect([...shown, ...rest].sort((a, b) => b - a)).toEqual(rows);
    }
  });
  it("keeps the highlighted row, counts a taller row as more lines, and stops at the most", () => {
    expect(fitRows(rows, 3, { keep: (r) => r === 4 }).shown).toEqual([36, 4]);
    expect(fitRows(rows, 4, { cost: (r) => (r === 36 ? 2 : 1) }).shown).toEqual([36, 30]);
    expect(fitRows(rows, 100, { max: 4 })).toEqual({ shown: [36, 30, 15, 9], rest: [6, 4] });
  });
});

describe("long labels", () => {
  it("stay apart when they start alike", () => {
    const a = "/ziffr/ziffr/actions/workflows/release.yml", b = "/ziffr/ziffr/actions/workflows/ci.yml";
    expect(middle(a, 14)).not.toBe(middle(b, 14));
    expect(middle(a, 14)).toHaveLength(14);
    expect(splitLabel(a).join("")).toBe(a);
    expect(splitLabel(a)[1]).toContain("release.yml");
  });
});

describe("mergeSteps", () => {
  const walk = (values: number[]) => {
    let at = 0;
    const steps = values.map((v, i) => ({ key: String(i), label: `r${i}`, start: at, end: (at += v), kind: v >= 0 ? ("up" as const) : ("down" as const) }));
    return [...steps, { key: "e", label: "Total", start: 0, end: at, kind: "total" as const }];
  };
  it("sums the smallest steps into one and still ends at the total", () => {
    const out = mergeSteps(walk([36, -30, 2, 15, 1, 1]), 5);
    expect(out.map((s) => s.label)).toEqual(["r0", "r1", "r3", "3 more", "Total"]);
    expect(out.at(-2)!.end).toBe(out.at(-1)!.end);
    expect(out.at(-2)!.end - out.at(-2)!.start).toBe(4);
  });
});
