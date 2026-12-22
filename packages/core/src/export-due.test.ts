import { describe, expect, it } from "vitest";
import { lastDue } from "./export-due";

const long = new Date("2026-01-01T00:00:00Z");
const due = (s: Parameters<typeof lastDue>[0], zone: string, now: string, since = long, anchor = long) => lastDue(s, zone, new Date(now), since, anchor)?.toISOString() ?? null;

describe("lastDue", () => {
  it("is the latest passed time of day in the zone, across summer time", () => {
    const daily = { kind: "daily", hour: 6, minute: 30 } as const;
    expect(due(daily, "Europe/Berlin", "2026-06-10T04:31:00Z")).toBe("2026-06-10T04:30:00.000Z");
    expect(due(daily, "Europe/Berlin", "2026-06-10T04:29:00Z")).toBe("2026-06-09T04:30:00.000Z");
    expect(due(daily, "Europe/Berlin", "2026-12-10T05:31:00Z")).toBe("2026-12-10T05:30:00.000Z");
  });
  it("takes the top of the local hour", () => {
    expect(due({ kind: "hourly" }, "Asia/Kolkata", "2026-06-10T04:40:12.500Z")).toBe("2026-06-10T04:30:00.000Z");
  });
  it("counts every few days from the day it was made, and keeps to chosen weekdays", () => {
    const made = new Date("2026-06-01T12:00:00Z");
    expect(due({ kind: "days", every: 3, hour: 6, minute: 0 }, "UTC", "2026-06-06T07:00:00Z", made, made)).toBe("2026-06-04T06:00:00.000Z");
    expect(due({ kind: "weekdays", days: [1], hour: 6, minute: 0 }, "UTC", "2026-06-06T07:00:00Z")).toBe("2026-06-01T06:00:00.000Z");
  });
  it("is nothing before it was made or changed", () => {
    expect(due({ kind: "daily", hour: 6, minute: 0 }, "UTC", "2026-06-06T07:00:00Z", new Date("2026-06-06T06:30:00Z"))).toBeNull();
  });
});
