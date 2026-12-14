import { describe, expect, it } from "vitest";
import { lookAhead, lookAheadEnd, needNow, weekEnd } from "./groups";

const r = (day: string | null) => ({ day });

describe("the Schedule's look-ahead", () => {
  it("ends the week on Sunday and the look-ahead at the end of next month", () => {
    expect(weekEnd("2026-12-14")).toBe("2026-12-20");
    expect(weekEnd("2026-12-20")).toBe("2026-12-20");
    expect(lookAheadEnd("2026-12-14")).toBe("2027-01-31");
  });
  it("groups by this week, next week, the rest of the month and next month, and drops the rest", () => {
    const g = lookAhead("2026-12-14", [r(null)], [r("2026-12-14"), r("2026-12-18"), r("2026-12-21"), r("2026-12-28"), r("2027-01-04"), r("2027-02-02")]);
    expect(g.map((x) => [x.label, x.rows.length])).toEqual([["Late", 1], ["This week", 2], ["Next week", 1], ["Later in December", 1], ["January", 1]]);
  });
  it("leaves out empty groups", () => {
    expect(lookAhead("2026-12-14", [], [r("2026-12-15")]).map((x) => x.id)).toEqual(["this-week"]);
  });
  it("counts only what needs the person, not answered Questions", () => {
    const rows = [
      { group: "needs" as const, day: "2026-12-10", late: true },
      { group: "needs" as const, day: "2026-12-14", late: false },
      { group: "needs" as const, day: "2026-12-16", late: false },
      { group: "asked" as const, day: "2026-12-08", late: true },
    ];
    expect(needNow("2026-12-14", rows)).toBe(2);
  });
});
