import { describe, expect, it } from "vitest";
import { funnelFigures, funnelListProblem, type FunnelStepInput } from "./funnel-figures";
import { dropWords, funnelWords } from "./funnel-words";

const metric = (name: string, over: Partial<{ unit: string; period: "month" | "week" }> = {}) => ({ name, unit: over.unit ?? "people", unit_position: "after" as const, decimals: 0, period: over.period ?? "month" as const });
const step = (name: string, value: number | null, over = {}): FunnelStepInput => ({ metric: metric(name, over), points: value === null ? [] : [{ period: "2026-05-01", value: 50 }, { period: "2026-06-01", value }] });
const write = (x: number) => `${x}`;

describe("funnelFigures", () => {
  it("gives each step's value, share of the first and the true drop", () => {
    const f = funnelFigures([step("Visits", 1000), step("Signups", 640), step("Paid", 120)]);
    if (!f.ok) throw new Error("not ok");
    expect(f.period).toBe("2026-06-01");
    expect(f.rows.map((r) => r.value)).toEqual([1000, 640, 120]);
    expect(f.rows.map((r) => r.share)).toEqual([1, 0.64, 0.12]);
    expect(f.rows[1].drop).toEqual({ lost: 360, pct: -0.36 });
    expect(f.rows[2].drop).toEqual({ lost: 520, pct: (120 - 640) / 640 });
    expect(f.rows[0].fill).toBe(1);
  });
  it("draws no drop for a step larger than the one before and says so", () => {
    const f = funnelFigures([step("Deals", 100), step("Won", 120)]);
    if (!f.ok) throw new Error("not ok");
    expect(f.rows[1].drop).toBeNull();
    expect(f.rows[1].largerThan).toBe("Deals");
    const w = funnelWords(f, write, "Jun 26");
    expect(w.ok && w.rows[1].note).toBe("Won is larger than Deals: not a funnel here, so no drop is drawn.");
  });
  it("leaves a step the viewer may not see out, without name or value, and works out no drop to or from it", () => {
    const f = funnelFigures([step("Visits", 1000), null, step("Trials", 410), step("Paid", 120)]);
    if (!f.ok) throw new Error("not ok");
    expect(f.hidden).toBe(1);
    expect(f.rows[1]).toEqual({ index: 1, state: "hidden", name: null, value: null, fill: null, share: null, drop: null, largerThan: null });
    expect(f.rows[2].drop).toBeNull();
    expect(f.rows[3].drop).toEqual({ lost: 290, pct: (120 - 410) / 410 });
    const text = JSON.stringify(funnelWords(f, write, "Jun 26"));
    expect(text).toContain("not available to you");
    expect(text).not.toContain("Signups");
  });
  it("refuses steps of another unit or period, saying which", () => {
    const a = funnelFigures([step("Visits", 10), step("Revenue", 5, { unit: "€" })]);
    expect(a.ok).toBe(false);
    expect(!a.ok && a.why.join(" ")).toContain("Revenue (in €, by month)");
    const b = funnelFigures([step("Visits", 10), step("Paid", 5, { period: "week" })]);
    expect(b.ok).toBe(false);
  });
  it("keeps a step with no value as 'none' and a step at 0 as a drop to 0", () => {
    const f = funnelFigures([step("Visits", 1000), step("Signups", 0), step("Trials", null), step("Paid", 0)]);
    if (!f.ok) throw new Error("not ok");
    expect(f.rows[1].drop).toEqual({ lost: 1000, pct: -1 });
    expect(f.rows[2].state).toBe("none");
    expect(f.rows[3].drop).toBeNull();
    expect(f.rows[3].fill).toBe(0);
  });
  it("has no share when the first step is 0 and no percent when the step before is 0", () => {
    const f = funnelFigures([step("Visits", 0), step("Signups", 0)]);
    if (!f.ok) throw new Error("not ok");
    expect(f.rows.map((r) => r.share)).toEqual([null, null]);
    expect(f.rows[1].drop).toEqual({ lost: 0, pct: null });
  });
  it("refuses with too few visible steps, a negative value, or no shared period", () => {
    expect(funnelFigures([step("Visits", 10), null]).ok).toBe(false);
    expect(funnelFigures([step("Visits", 10), step("Paid", -1)]).ok).toBe(false);
    const apart: FunnelStepInput[] = [{ metric: metric("A"), points: [{ period: "2026-05-01", value: 1 }] }, { metric: metric("B"), points: [{ period: "2026-06-01", value: 1 }] }];
    expect(funnelFigures(apart)).toEqual({ ok: false, why: ["No period has a value for every step yet."] });
  });
});

describe("funnelListProblem", () => {
  it("accepts 2 to 8 distinct whole numbers and nothing else", () => {
    expect(funnelListProblem([1, 2])).toBeNull();
    expect(funnelListProblem([1])).not.toBeNull();
    expect(funnelListProblem([1, 2, 3, 4, 5, 6, 7, 8, 9])).not.toBeNull();
    expect(funnelListProblem([1, 1])).not.toBeNull();
    expect(funnelListProblem([1, "2"])).not.toBeNull();
    expect(funnelListProblem([1, 1.5])).not.toBeNull();
    expect(funnelListProblem("1,2")).not.toBeNull();
  });
});

describe("dropWords", () => {
  it("writes the drop the way the spec does", () => {
    expect(dropWords({ lost: 120, pct: -0.35 }, write)).toBe("-35 %, 120 lost");
    expect(dropWords({ lost: 0, pct: 0 }, write)).toBe("no drop");
    expect(dropWords({ lost: 5, pct: null }, write)).toBe("5 lost");
  });
});
