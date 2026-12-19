// Check-in status words (spec 0124 section 6): the state in words, never by colour alone, and the counts a Snapshot draws.
import { describe, expect, it } from "vitest";
import { checkInCounts, checkInWords, progressLine } from "./check-in-words";

describe("checkInWords", () => {
  const today = "2026-12-15"; // a Tuesday
  it("says what each state is", () => {
    expect(checkInWords({ state: "none", today })).toBe("no schedule");
    expect(checkInWords({ state: "done", today, doneDay: "2026-12-15" })).toBe("Done today");
    expect(checkInWords({ state: "done", today, doneDay: "2026-12-11" })).toBe("Done Fri");
    expect(checkInWords({ state: "done", today, doneDay: "2026-11-02" })).toBe("Done 2 Nov");
    expect(checkInWords({ state: "due", today, due: "2026-12-15" })).toBe("Due today");
    expect(checkInWords({ state: "due", today, due: "2026-12-16" })).toBe("Due tomorrow");
    expect(checkInWords({ state: "due", today, due: "2026-12-19" })).toBe("Due in 4 days");
    expect(checkInWords({ state: "late", today, lateDays: 1 })).toBe("1 day late");
    expect(checkInWords({ state: "late", today, lateDays: 3 })).toBe("3 days late");
  });
  it("says the progress line", () => {
    expect(progressLine(5, 7)).toBe("5 of 7 checked in this period");
    expect(progressLine(0, 0)).toBe("No Goal has a schedule yet");
  });
});

describe("checkInCounts", () => {
  it("counts the Ratings with a value in the latest period, from the series alone", () => {
    expect(checkInCounts([{ slug: "a" }, { slug: "b" }, { slug: "c" }], { a: [{ period: "2026-11", value: 1 }], b: [{ period: "2026-10", value: 1 }] })).toEqual({ total: 3, done: 1 });
    expect(checkInCounts([], {})).toEqual({ total: 0, done: 0 });
  });
});
