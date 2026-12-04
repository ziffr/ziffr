// Release Reminder rules (spec 0081): the due period and day, the lag limits, and the words.
import { describe, expect, it } from "vitest";
import { isRemindDays, isRemindEvery, reminderDueOn, reminderPeriod, reminderWords, weekBegin } from "./release-reminder-rules";

describe("reminderPeriod", () => {
  it("is not due before the 3rd working day, then names the month that ended", () => {
    // 2027-05-03 is a Monday: the 3rd working day after April ended is Thursday 2027-05-05.
    expect(reminderPeriod("month", "2027-05-04", null)?.period).toBe("2027-03-01"); // April is not due yet: the latest due one is March
    expect(reminderPeriod("month", "2027-05-04", "2027-04-20")).toBeNull();
    expect(reminderPeriod("month", "2027-05-05", null)).toEqual({ period: "2027-04-01", dueOn: "2027-05-05" });
  });
  it("uses calendar quarters, half years and years", () => {
    expect(reminderPeriod("quarter", "2027-04-10", null)?.period).toBe("2027-01-01");
    expect(reminderPeriod("quarter", "2027-05-20", null)?.period).toBe("2027-01-01");
    expect(reminderPeriod("half", "2027-07-10", null)?.period).toBe("2027-01-01");
    expect(reminderPeriod("half", "2027-12-31", null)?.period).toBe("2027-01-01");
    expect(reminderPeriod("year", "2028-01-10", null)?.period).toBe("2027-01-01");
  });
  it("starts a week on the Workspace's first day of the week, also across a year boundary", () => {
    expect(weekBegin("2027-01-01", 1)).toBe("2026-12-28"); // Friday: the Monday week began on 28 December
    expect(weekBegin("2027-01-01", 0)).toBe("2026-12-27"); // the Sunday week began a day earlier
    expect(weekBegin("2027-01-03", 0)).toBe("2027-01-03");
    expect(weekBegin("2027-01-03", 1)).toBe("2026-12-28");
    // Monday weeks: the week of 2026-12-28 ends on Sunday 2027-01-03; the 3rd working day after is Wednesday 2027-01-06.
    expect(reminderPeriod("week", "2027-01-05", "2026-12-01", 3, 1)?.period).toBe("2026-12-21");
    expect(reminderPeriod("week", "2027-01-06", null, 3, 1)).toEqual({ period: "2026-12-28", dueOn: "2027-01-06" });
  });
  it("gives a Sunday week and a Monday week different due days", () => {
    // Sunday weeks: the week of Sunday 2027-01-03 ends on Saturday 2027-01-09; lag 0 is due on Sunday 2027-01-10 (a calendar day, not a working one).
    expect(reminderPeriod("week", "2027-01-10", "2027-01-01", 0, 0)).toEqual({ period: "2027-01-03", dueOn: "2027-01-10" });
    // Monday weeks: the week of Monday 2027-01-04 ends on Sunday 2027-01-10; lag 0 is due on Monday 2027-01-11.
    expect(reminderPeriod("week", "2027-01-10", "2027-01-01", 0, 1)?.period).toBe("2026-12-28");
    expect(reminderPeriod("week", "2027-01-11", "2027-01-01", 0, 1)).toEqual({ period: "2027-01-04", dueOn: "2027-01-11" });
  });
  it("counts a lag of 0 as the day after the period ends, and takes the lag given", () => {
    expect(reminderPeriod("month", "2027-05-01", null, 0)).toEqual({ period: "2027-04-01", dueOn: "2027-05-01" });
    expect(reminderPeriod("month", "2027-04-30", null, 0)?.period).toBe("2027-03-01");
    expect(reminderDueOn("2027-04-30", 20)).toBe("2027-05-28");
    expect(reminderPeriod("month", "2027-05-27", null, 20)?.period).toBe("2027-03-01");
    expect(reminderPeriod("month", "2027-05-28", null, 20)?.period).toBe("2027-04-01");
  });
  it("never reminds for a period due before it was switched on", () => {
    expect(reminderPeriod("month", "2027-05-20", "2027-05-10")).toBeNull();
    expect(reminderPeriod("month", "2027-05-20", "2027-05-05")).not.toBeNull();
  });
  it("accepts only the five cadences", () => {
    for (const e of ["week", "month", "quarter", "half", "year"]) expect(isRemindEvery(e)).toBe(true);
    expect(isRemindEvery("day")).toBe(false);
    expect(isRemindEvery(null)).toBe(false);
  });
  it("holds the lag to 0 to 20, and to 0 to 4 for a week", () => {
    expect(isRemindDays(0, "month")).toBe(true);
    expect(isRemindDays(20, "year")).toBe(true);
    expect(isRemindDays(21, "month")).toBe(false);
    expect(isRemindDays(-1, "month")).toBe(false);
    expect(isRemindDays(2.5, "month")).toBe(false);
    expect(isRemindDays("3", "month")).toBe(false);
    expect(isRemindDays(4, "week")).toBe(true);
    expect(isRemindDays(5, "week")).toBe(false);
  });
});

describe("reminderWords", () => {
  it("names the list and Metrics and holds no number", () => {
    const w = reminderWords("Surcharges", ["Fuel", "Toll"], 2);
    expect(w.subject).toBe("Time to publish the results of Surcharges");
    expect(w.text).toContain("these 2 Metrics have new values since the last Release");
    expect(w.text).toContain("- Fuel");
  });
  it("counts the ones past the limit and speaks of one in the singular", () => {
    expect(reminderWords("L", Array.from({ length: 20 }, (_, i) => `M${i}`), 20).text).toContain("- and 5 more");
    expect(reminderWords("L", ["A"], 1).text).toContain("this Metric has a new value");
  });
});
