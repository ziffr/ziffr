// The Goals heatmap grid (spec 0124 section 3; GLOSSARY: Goals heatmap): one cadence per grid, the last 8 periods, Steps in cells, Not applicable read apart.
import { describe, expect, it } from "vitest";
import { SCALE_PRESETS } from "./rating-presets";
import { HEATMAP_PERIODS, heatmapFacts } from "./goals-heatmap-rollup";

const r = (id: number, name: string, period: "week" | "month" = "week", preset: keyof typeof SCALE_PRESETS = "1-5") =>
  ({ id, slug: `r${id}`, name, polarity: "higher" as const, period, scale: SCALE_PRESETS[preset].steps });
const opts = { yearStart: { month: 1, day: 1 } as never, today: "2026-12-16" };

describe("heatmapFacts", () => {
  it("draws 8 columns of one cadence, a Step per answered cell, a dashed empty one and a Not applicable one", () => {
    const facts = heatmapFacts([r(1, "Delivery")], { r1: [{ period: "2026-12-14", value: 5 }, { period: "2026-12-07", value: 1 }] }, { r1: ["2026-11-30"] }, { ...opts, chosen: "week" });
    expect(facts.columns).toHaveLength(HEATMAP_PERIODS);
    const cells = facts.rows[0].cells;
    expect(cells).toHaveLength(HEATMAP_PERIODS);
    expect(cells.at(-1)).toMatchObject({ tone: "good", text: "5", words: expect.any(String) });
    expect(cells.at(-2)).toMatchObject({ tone: "bad", text: "1" });
    expect(cells.at(-3)).toEqual({ na: true });
    expect(cells[0]).toBeNull();
  });
  it("keeps Goals of another cadence out and counts them, so weekly and monthly never share a grid", () => {
    const facts = heatmapFacts([r(1, "Weekly one"), r(2, "Monthly one", "month")], {}, {}, { ...opts, chosen: "week" });
    expect(facts.rows.map((x) => x.name)).toEqual(["Weekly one"]);
    expect(facts.other).toBe(1);
    expect(JSON.stringify(facts)).not.toContain("Monthly one");
  });
  it("takes the commonest cadence when none is chosen, writes Y/M/N for Yes/Maybe/No, and caps rows", () => {
    const many = [r(1, "A", "month"), r(2, "B", "week", "yes-maybe-no"), r(3, "C", "week", "yes-maybe-no"), r(4, "D", "week", "yes-maybe-no")];
    const facts = heatmapFacts(many, { r2: [{ period: "2026-12-14", value: 3 }] }, {}, { ...opts, cap: 2 });
    expect(facts.period).toBe("week");
    expect(facts.rows).toHaveLength(2);
    expect(facts.more).toBe(1);
    expect(facts.other).toBe(1);
    expect(facts.rows[0].cells.at(-1)).toMatchObject({ text: expect.stringMatching(/^[YMN]$/) });
  });
});
