// Control chart figures (spec 0117): suitability, the marks and the stretch.
import { describe, expect, it } from "vitest";
import type { TakeawayContext } from "../takeaways/takeaway";
import { CONTROL_MAX_POINTS, CONTROL_RESTRICTIONS, controlFigures } from "./control-chart";

const ctx: TakeawayContext = { style: "1,234.5" };
const month = (i: number) => `2024-${String((i % 12) + 1).padStart(2, "0")}-01`.replace(/^2024/, String(2020 + Math.floor(i / 12)));
const series = (values: number[]) => values.map((value, i) => ({ period: month(i), value }));
const wavy = (n: number) => Array.from({ length: n }, (_, i) => 100 + ((i * 7) % 11));

describe("controlFigures", () => {
  it("says so instead of drawing with fewer than 8 values", () => {
    const r = controlFigures("Visits", series([1, 2, 3, 4, 5]), "month", ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.why.join(" ")).toContain("5 of 8");
      expect(r.restrictions).toBe(CONTROL_RESTRICTIONS);
    }
  });

  it("marks only the values outside the usual range, below and above", () => {
    const values = [...wavy(20), 300, -100].map((v, i) => (i === 21 ? -100 : v));
    const r = controlFigures("Visits", series(values), "month", ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const out = r.points.filter((p) => p.outside);
      expect(out.map((p) => p.outside)).toContain("above");
      expect(out.map((p) => p.outside)).toContain("below");
      for (const p of r.points) expect(p.outside === null).toBe(p.value >= r.range.low && p.value <= r.range.high);
    }
  });

  it("keeps the latest 24 points and counts the earlier ones", () => {
    const r = controlFigures("Visits", series(wavy(30)), "month", ctx);
    expect(r.ok && r.points.length).toBe(CONTROL_MAX_POINTS);
    expect(r.ok && r.earlier).toBe(6);
  });

  it("shades the stretch from the change point to the latest period, and nothing where none is found", () => {
    const step = [...Array(12).fill(0).map((_, i) => 100 + (i % 2)), ...Array(12).fill(0).map((_, i) => 200 + (i % 2))];
    const a = controlFigures("Visits", series(step), "month", ctx);
    expect(a.ok && a.stretch).not.toBeNull();
    if (a.ok && a.stretch) expect(a.stretch.to).toBe(month(23));
    const b = controlFigures("Visits", series(wavy(24)), "month", ctx);
    expect(b.ok && b.stretch).toBeNull();
  });
});
