// A Feed that runs too rarely (GLOSSARY: Feed, Due Date; spec 0149): the rules of the warning.
import { describe, expect, it } from "vitest";
import { longestWait, tooRarely } from "./feed-frequency";
import type { FeedSchedule } from "./feed-schedule-rules";

const daily = { kind: "daily", at: "06:00" } as unknown as FeedSchedule;
const weekdays = (days: number[]) => ({ kind: "weekdays", days, at: "06:00" }) as unknown as FeedSchedule;
const every = (n: number) => ({ kind: "days", every: n, at: "06:00" }) as unknown as FeedSchedule;
// 2026-12-28 is a Monday.
const today = "2026-12-28";

describe("longestWait", () => {
  it("counts Monday to Friday as daily, and otherwise the widest gap", () => {
    expect(longestWait(daily)).toBe(1);
    expect(longestWait(weekdays([1, 2, 3, 4, 5]))).toBe(1);
    expect(longestWait(weekdays([1]))).toBe(7);
    expect(longestWait(weekdays([1, 4]))).toBe(4);
    expect(longestWait(every(10))).toBe(10);
  });
});

describe("tooRarely", () => {
  it("says nothing when the schedule is as frequent as the period and runs before the Due Date", () => {
    expect(tooRarely(daily, { name: "Sales", period: "day" }, "9999-12-31", today)).toBeNull();
    expect(tooRarely(weekdays([1]), { name: "Sales", period: "week" }, "2026-12-30", today)).toBeNull();
  });
  it("names the Metric, both frequencies and the fix when the schedule is less frequent than the period", () => {
    const words = tooRarely(weekdays([1]), { name: "Sales", period: "day" }, "9999-12-31", today);
    expect(words).toContain("Sales is a number for every day");
    expect(words).toContain("Run it at least as often as every day.");
    expect(words).toContain("runs Mondays at");
  });
  it("warns when the next run falls after the Due Date, and not for a Due Date already past", () => {
    expect(tooRarely(weekdays([5]), { name: "Sales", period: "week" }, "2026-12-30", today)).toContain("is due on 2026-12-30");
    expect(tooRarely(weekdays([5]), { name: "Sales", period: "week" }, "2026-12-27", today)).toBeNull();
  });
});
