// Overdue board rules (spec 0126; GLOSSARY: Overdue board): the groups by day, the order, the words, and the count a Snapshot keeps.
import { describe, expect, it } from "vitest";
import { arrange, BOARD_MAX, daysBetween, frozenCount, groupOf, isDay, lateWords, type BoardRow } from "./overdue-board-rules";

const row = (id: number, due: string, group: BoardRow["group"], name = `M${id}`): BoardRow => ({ key: `${id}:x`, metricId: id, slug: name, name, start: "2026-10-01", period: "Oct", due, group, days: 1, owner: null, owedBy: [], canAsk: false });

describe("groupOf", () => {
  it("sorts a Due Date against the day given", () => {
    expect(groupOf("2026-11-18", "2026-11-19")).toBe("overdue");
    expect(groupOf("2026-11-19", "2026-11-19")).toBe("today");
    expect(groupOf("2026-11-26", "2026-11-19")).toBe("soon");
    expect(groupOf("2026-11-27", "2026-11-19")).toBeNull();
  });
  it("says nothing when a day is not a real day", () => {
    expect(groupOf("2026-02-30", "2026-11-19")).toBeNull();
    expect(groupOf("2026-11-19", "tomorrow")).toBeNull();
    expect(isDay("2026-11-19")).toBe(true);
    expect(daysBetween("2026-11-19", "2026-11-22")).toBe(3);
  });
});

describe("arrange and lateWords", () => {
  it("puts the most late first, groups them and counts what is cut", () => {
    const rows = [row(1, "2026-11-25", "soon"), row(2, "2026-11-10", "overdue"), row(3, "2026-11-19", "today")];
    const f = arrange(rows);
    expect(f.overdue.map((r) => r.metricId)).toEqual([2]);
    expect(f.dueToday.map((r) => r.metricId)).toEqual([3]);
    expect(f.soon.map((r) => r.metricId)).toEqual([1]);
    const many = Array.from({ length: BOARD_MAX + 5 }, (_, i) => row(i + 1, "2026-11-10", "overdue"));
    const cut = arrange(many);
    expect(cut.overdue).toHaveLength(BOARD_MAX);
    expect(cut.more).toBe(5);
  });
  it("writes lateness in words", () => {
    expect(lateWords({ group: "overdue", days: 3 })).toBe("3 days late");
    expect(lateWords({ group: "overdue", days: 1 })).toBe("1 day late");
    expect(lateWords({ group: "today", days: 0 })).toBe("due today");
    expect(lateWords({ group: "soon", days: 2 })).toBe("due in 2 days");
  });
});

describe("frozenCount", () => {
  const m = { id: 1, slug: "a", period: "month", kind: "number", archived_at: null, formula: null } as never;
  it("counts a Metric lacking its latest finished period on the page's own day", () => {
    expect(frozenCount([m], { a: [{ period: "2026-10-01", value: 1 }] }, undefined, "2026-11-19", 1)).toEqual({ late: 0, of: 1 });
    expect(frozenCount([m], { a: [] }, undefined, "2026-11-19", 1)).toEqual({ late: 1, of: 1 });
    expect(frozenCount([m], { a: [] }, { 1: ["2026-10-01"] }, "2026-11-19", 1)).toEqual({ late: 0, of: 1 });
  });
  it("fails safe without a real day", () => {
    expect(frozenCount([m], { a: [] }, undefined, undefined, 1)).toBeNull();
    expect(frozenCount([m], { a: [] }, undefined, "soon", 1)).toBeNull();
  });
});
