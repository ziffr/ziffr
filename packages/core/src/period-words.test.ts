// Period words (spec 0077, ticket #1558): each word on a fixed day, across week, month, shifted quarter and year
// boundaries, and the refusal for a unit that is not the Metric's Period.
import { describe, expect, it } from "vitest";
import { isPeriodWord, PERIOD_WORDS, resolvePeriodWord, type PeriodWord } from "./period-words";
import { JANUARY, type YearStart } from "./periods";
import type { Period } from "./types";

const day = (word: PeriodWord, span: Period, today: string, yearStart: YearStart = JANUARY) => {
  const r = resolvePeriodWord(word, span, today, yearStart);
  return r.ok ? r.period : `not a ${r.unit} Metric`;
};

describe("a period word on a fixed day", () => {
  it("counts days", () => {
    expect(day("today", "day", "2027-03-01")).toBe("2027-03-01");
    expect(day("yesterday", "day", "2027-03-01")).toBe("2027-02-28");
    expect(day("current", "day", "2027-01-01")).toBe("2027-01-01");
    expect(day("last", "day", "2027-01-01")).toBe("2026-12-31");
  });

  it("counts ISO weeks, which begin on a Monday and cross the year", () => {
    // 2027-01-03 is a Sunday: still the week that began in 2026.
    expect(day("this_week", "week", "2027-01-03")).toBe("2026-12-28");
    expect(day("last_week", "week", "2027-01-03")).toBe("2026-12-21");
    expect(day("last", "week", "2027-01-04")).toBe("2026-12-28");
    expect(day("current", "week", "2027-01-04")).toBe("2027-01-04");
  });

  it("counts months", () => {
    expect(day("this_month", "month", "2027-01-31")).toBe("2027-01-01");
    expect(day("last_month", "month", "2027-01-31")).toBe("2026-12-01");
    expect(day("last", "month", "2027-03-31")).toBe("2027-02-01");
  });

  it("starts quarters from the Workspace's year start", () => {
    // A year that starts in February: the quarters begin in February, May, August and November.
    expect(day("this_quarter", "quarter", "2027-01-15", 2)).toBe("2026-11-01");
    expect(day("last_quarter", "quarter", "2027-01-15", 2)).toBe("2026-08-01");
    expect(day("current", "quarter", "2027-02-01", 2)).toBe("2027-02-01");
    expect(day("last", "quarter", "2027-02-01", 2)).toBe("2026-11-01");
    expect(day("last_quarter", "quarter", "2027-01-15")).toBe("2026-10-01");
  });

  it("starts years from the Workspace's year start", () => {
    expect(day("this_year", "year", "2027-01-01")).toBe("2027-01-01");
    expect(day("last_year", "year", "2027-01-01")).toBe("2026-01-01");
    expect(day("this_year", "year", "2027-03-31", 4)).toBe("2026-04-01");
    expect(day("last", "year", "2027-04-01", 4)).toBe("2026-04-01");
  });

  it("refuses a unit that is not the Metric's Period", () => {
    expect(resolvePeriodWord("last_week", "month", "2027-01-15", JANUARY)).toEqual({ ok: false, unit: "week" });
    expect(day("yesterday", "week", "2027-01-15")).toBe("not a day Metric");
    expect(day("this_year", "quarter", "2027-01-15")).toBe("not a year Metric");
  });
});

describe("what counts as a period word", () => {
  it("is one of the list, nothing else", () => {
    expect(PERIOD_WORDS).toHaveLength(12);
    expect(PERIOD_WORDS.every(isPeriodWord)).toBe(true);
    for (const v of ["2027-01-01", "Last", "last week", "next_week", "constructor", "toString", "", null, undefined, 1]) expect(isPeriodWord(v)).toBe(false);
  });
});
