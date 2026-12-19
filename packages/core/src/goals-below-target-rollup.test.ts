// Below target, the roll-up (spec 0124 section 5): only Goals with a Target not met, worst first by Steps short, the rest counted and never named.
import { describe, expect, it } from "vitest";
import { rollUpBelowTarget, stepsShortWords } from "./goals-below-target-rollup";
import { SCALE_PRESETS } from "./rating-presets";

const scale = SCALE_PRESETS["1-5"].steps;
type Opts = { polarity?: "higher" | "lower"; min?: number | null; max?: number | null; scale?: unknown };
const rating = (id: number, name: string, o: Opts = {}) => ({ id, slug: `r${id}`, name, polarity: o.polarity ?? "higher", target_min: o.min ?? null, target_max: o.max ?? null, scale: o.scale ?? scale });
const at = (value: number) => [{ period: "2026-12", value }];

describe("rollUpBelowTarget", () => {
  it("lists only Goals below their Target, worst first by Steps short, and counts the rest", () => {
    const facts = rollUpBelowTarget(
      [rating(1, "Delivery", { min: 4 }), rating(2, "Hiring", { min: 4 }), rating(3, "Quality", { min: 4 }), rating(4, "Morale"), rating(5, "Safety"), rating(6, "Support", { min: 4 })],
      { r1: at(5), r2: at(1), r3: at(3), r4: at(2), r5: at(5), r6: at(4) },
    );
    expect(facts.rows.map((r) => [r.name, r.stepsShort])).toEqual([["Hiring", 3], ["Quality", 1]]);
    expect(facts).toMatchObject({ below: 2, met: 2, noTarget: 2, more: 0, left: { notApplicable: 0, noCheckIn: 0 } });
    expect(facts.rows[0]).toMatchObject({ current: 1, target: 4, nowWords: expect.any(String), targetWords: expect.any(String) });
  });
  it("counts Steps on the Scale turned round for lower is better", () => {
    const facts = rollUpBelowTarget([rating(1, "Open issues", { polarity: "lower", max: 2 })], { r1: at(5) });
    expect(facts.rows.map((r) => r.stepsShort)).toEqual([3]);
    expect(rollUpBelowTarget([rating(1, "Open issues", { polarity: "lower", max: 2 })], { r1: at(2) }).met).toBe(1);
  });
  it("leaves out Not applicable and no check-in, and says how many", () => {
    const facts = rollUpBelowTarget([rating(1, "A", { min: 4 }), rating(2, "B", { min: 4 }), rating(3, "C", { min: 4 })], { r1: [{ period: "2026-11", value: 1 }, { period: "2026-12", value: -1 }], r2: [], r3: at(1) });
    expect(facts.rows.map((r) => r.name)).toEqual(["C"]);
    expect(facts.left).toEqual({ notApplicable: 1, noCheckIn: 1 });
  });
  it("lists the cap and tells the rest as a number, counting every Goal below", () => {
    const many = Array.from({ length: 5 }, (_, i) => rating(i + 1, `G${i}`, { min: 5 }));
    const facts = rollUpBelowTarget(many, Object.fromEntries(many.map((m) => [m.slug, at(1)])), 0, 3);
    expect(facts.rows).toHaveLength(3);
    expect(facts).toMatchObject({ below: 5, more: 2 });
  });
  it("treats a Target whose Step is not on the Scale as no Target, and fits a 12-Step Scale", () => {
    expect(rollUpBelowTarget([rating(1, "X", { min: 9 })], { r1: at(1) }).noTarget).toBe(1);
    const twelve = Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
    const facts = rollUpBelowTarget([rating(1, "Long", { min: 10, scale: twelve })], { r1: at(4) });
    expect(facts.rows[0]).toMatchObject({ stepsShort: 6 });
    expect(facts.rows[0].scale.steps).toHaveLength(12);
  });
  it("says Steps short in words", () => {
    expect([stepsShortWords(1), stepsShortWords(2)]).toEqual(["1 Step short", "2 Steps short"]);
  });
});
