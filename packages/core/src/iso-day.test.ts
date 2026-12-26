import { format } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isoDay } from "./iso-day";

afterEach(() => {
  vi.unstubAllEnvs();
});

const theirs = (d: Date) => format(d, "yyyy-MM-dd");

describe("isoDay writes what date-fns writes", () => {
  // Zones with a summer time, a half-hour shift, a skipped day (Apia, 30 December 2011) and both extremes.
  const zones = ["UTC", "Europe/Berlin", "America/Sao_Paulo", "Australia/Lord_Howe", "Pacific/Apia", "Pacific/Kiritimati", "Etc/GMT+12"];

  it.each(zones)("for every day from 1999 to 2032 at both ends of the day, in %s", (zone) => {
    vi.stubEnv("TZ", zone);
    const wrong: string[] = [];
    for (let i = 0; i < 34 * 366; i++) {
      for (const d of [new Date(1999, 0, 1 + i), new Date(1999, 0, 1 + i, 23, 59, 59, 999)]) {
        if (isoDay(d) !== theirs(d)) wrong.push(d.toISOString());
      }
    }
    expect(wrong).toEqual([]);
  });

  it("reads the same instant by the zone in force at the call", () => {
    const instant = new Date("2026-03-01T23:30:00Z");
    vi.stubEnv("TZ", "UTC");
    expect(isoDay(instant)).toBe("2026-03-01");
    vi.stubEnv("TZ", "Europe/Berlin");
    expect(isoDay(instant)).toBe("2026-03-02");
  });

  it("for years of any length and before year 1", () => {
    vi.stubEnv("TZ", "UTC");
    for (const year of [-10000, -44, -1, 0, 1, 9, 99, 100, 999, 1000, 9999, 10000, 275000]) {
      const d = new Date(Date.UTC(2000, 5, 15));
      d.setUTCFullYear(year);
      expect(isoDay(d)).toBe(theirs(d));
    }
  });

  it("refuses a Date that is no day, as date-fns does", () => {
    expect(() => theirs(new Date("x"))).toThrow(RangeError);
    expect(() => isoDay(new Date("x"))).toThrow(new RangeError("Invalid time value"));
  });
});
