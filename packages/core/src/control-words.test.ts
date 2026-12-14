// The words of the control chart (spec 0117): every number is one of the figures, outside values are written with period, value and side,
// nothing is shaded in the words where no change is found, and what a refusal says comes with what the chart needs.
import { describe, expect, it } from "vitest";
import { controlWords, needsLine } from "./control-words";
import { CONTROL_RESTRICTIONS, type ControlFigures } from "./methods/control-chart";

const ok: Extract<ControlFigures, { ok: true }> = {
  ok: true,
  span: "month",
  points: [
    { period: "2026-01-01", value: 10, outside: null },
    { period: "2026-02-01", value: 90, outside: "above" },
    { period: "2026-03-01", value: 1, outside: "below" },
  ],
  earlier: 2,
  range: { low: 5, high: 50, median: 20, n: 5 },
  stretch: { from: "2026-02-01", to: "2026-03-01" },
  unmarkedBefore: "2026-02-01",
  cautions: ["a caution"],
  restrictions: CONTROL_RESTRICTIONS,
};
const write = (x: number) => `${x} €`;
const label = (p: string) => p.slice(0, 7);

describe("controlWords", () => {
  it("writes the outside values with period, value and side, the range and the shaded stretch", () => {
    const w = controlWords("Visits", "month", ok, write, label);
    if (!w.ok) throw new Error("expected words");
    expect(w.outside.map((o) => o.line)).toEqual(["2026-02: 90 €, above the usual range", "2026-03: 1 €, below the usual range"]);
    expect(w.range).toBe("Usual range 5 € to 50 €, median 20 €.");
    expect(w.stretch).toBe("Shaded: since 2026-02, where Ziffr finds the level or trend changed.");
    expect(w.unmarked).toBe("Values before 2026-02 are not marked: the usual range is worked out from the months since then.");
    expect(w.earlier).toBe("2 earlier values are not drawn; the usual range uses them.");
    expect(w.alt).toContain("Control chart of Visits by month: 3 values, from 2026-01 to 2026-03.");
    expect(w.alt).toContain("Outside the usual range: 2026-02: 90 €, above the usual range; 2026-03: 1 €, below the usual range.");
    expect(w.cautions).toEqual(["a caution"]);
    expect(w.ends).toEqual({ first: "2026-01", last: "2026-03" });
  });

  it("says nothing is shaded and nothing is outside where that is so", () => {
    const w = controlWords("Visits", "month", { ...ok, points: ok.points.map((p) => ({ ...p, outside: null })), stretch: null, unmarkedBefore: null, earlier: 0 }, write, label);
    if (!w.ok) throw new Error("expected words");
    expect(w.stretch).toBeNull();
    expect(w.earlier).toBeNull();
    expect(w.alt).toContain("No value is outside the usual range. No change found, so nothing is shaded.");
  });

  it("gives a refusal its own words and always the list of what the chart needs", () => {
    const w = controlWords("Visits", "month", { ok: false, why: ["Needs at least 8 periods of values; Visits has 5."], restrictions: CONTROL_RESTRICTIONS }, write, label);
    expect(w).toEqual({ ok: false, lines: ["Needs at least 8 periods of values; Visits has 5."], needs: needsLine(CONTROL_RESTRICTIONS) });
    expect(needsLine(CONTROL_RESTRICTIONS)).toBe("Needs: one Metric; at least 8 periods of values; values that are not all the same; few periods without a value.");
  });
});
