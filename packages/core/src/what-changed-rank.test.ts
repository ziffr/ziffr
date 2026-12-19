// The What changed ranking (spec 0126), pure: own history, never raw size; steady and young counted; Polarity both ways; ties; told moves not shown.
import { describe, expect, it } from "vitest";
import { isSinceDay, moveTone, rankMoves, windowStart, type RankMetric } from "./what-changed-rank";

const m = (id: number, name: string, polarity: "higher" | "lower" | "target" = "higher"): RankMetric =>
  ({ id, slug: `m-${id}`, name, period: "week", polarity, decimals: 0, unit: "", unit_position: "after" }) as RankMetric;
const day = (k: number) => new Date(Date.UTC(2026, 0, 1 + 7 * k)).toISOString().slice(0, 10);
const history = (values: number[]) => values.map((value, k) => ({ period: day(k), value }));
const base = [10, 11, 10, 12, 11, 10, 11, 12, 10, 11];
const FROM = day(base.length);

describe("rankMoves", () => {
  it("ranks by distance outside the own range, not by raw size", () => {
    const small = history([...base, 14]); // small numbers, far outside
    const big = history([1000, 1100, 1000, 1200, 1100, 1000, 1100, 1200, 1000, 1100, 1250]); // large numbers, barely outside
    const facts = rankMoves([m(1, "Big"), m(2, "Small")], new Map([[1, big], [2, small]]), { from: FROM });
    expect(facts.rows.map((r) => r.name)).toEqual(["Small", "Big"]);
    expect(facts.rows[0].direction).toBe("up");
    expect(facts.rows[0].phrase).toContain("highest");
  });
  it("counts steady and young Metrics and skips ones with no value in the window", () => {
    const facts = rankMoves([m(1, "Steady"), m(2, "Young"), m(3, "Quiet")], new Map([[1, history([...base, 11])], [2, [8, 9, 10].map((k, i) => ({ period: day(k), value: [5, 6, 20][i] }))], [3, history(base)]]), { from: FROM });
    expect(facts).toMatchObject({ rows: [], steady: 1, young: 1, more: 0, told: 0 });
  });
  it("reads Polarity both ways and leaves a target neutral", () => {
    expect(moveTone("higher", "up")).toBe("good");
    expect(moveTone("higher", "down")).toBe("bad");
    expect(moveTone("lower", "up")).toBe("bad");
    expect(moveTone("lower", "down")).toBe("good");
    expect(moveTone("target", "up")).toBe("neutral");
  });
  it("breaks ties by name then id, and does not repeat a move a Heads-up told", () => {
    const up = history([...base, 14]);
    const pts = new Map([[1, up], [2, up], [3, up]]);
    const facts = rankMoves([m(1, "Beta"), m(2, "Alpha"), m(3, "Gamma")], pts, { from: FROM, told: new Set([3]) });
    expect(facts.rows.map((r) => r.name)).toEqual(["Alpha", "Beta"]);
    expect(facts.told).toBe(1);
  });
  it("caps the rows and counts the rest", () => {
    const up = history([...base, 14]);
    const facts = rankMoves([m(1, "A"), m(2, "B")], new Map([[1, up], [2, up]]), { from: FROM, max: 1 });
    expect(facts.rows).toHaveLength(1);
    expect(facts.more).toBe(1);
  });
});

describe("windowStart", () => {
  it("is 7 days, 30 days or the chosen date", () => {
    expect(windowStart({ changeWindow: "week" }, "2026-12-19")).toBe("2026-12-12");
    expect(windowStart({ changeWindow: "month" }, "2026-12-19")).toBe("2026-11-19");
    expect(windowStart({ changeWindow: "since", changeSince: "2026-10-01" }, "2026-12-19")).toBe("2026-10-01");
  });
});

describe("isSinceDay", () => {
  it("takes real days from 2000 until today and nothing else", () => {
    expect(isSinceDay("2026-11-01", "2026-12-19")).toBe(true);
    for (const bad of ["2026-02-31", "1999-12-31", "2027-01-01", "x", 5]) expect(isSinceDay(bad, "2026-12-19")).toBe(false);
  });
});
