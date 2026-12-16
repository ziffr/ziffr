import { describe, expect, it } from "vitest";
import { agoText, periodText } from "./export-list";

const now = Date.parse("2026-12-16T12:00:00Z");
describe("the words beside a Metric in the export list", () => {
  it("says how long ago a value was loaded", () => {
    expect(agoText("2026-12-16T11:59:40Z", now)).toBe("just now");
    expect(agoText("2026-12-16T11:55:00Z", now)).toBe("5 minutes ago");
    expect(agoText("2026-12-16T11:00:00Z", now)).toBe("1 hour ago");
    expect(agoText("2026-12-13T12:00:00Z", now)).toBe("3 days ago");
    expect(agoText("2026-09-16T12:00:00Z", now)).toBe("3 months ago");
    expect(agoText("2024-12-16T12:00:00Z", now)).toBe("2 years ago");
  });
  it("never says a time in the future or from nothing", () => {
    expect(agoText("2027-01-01T00:00:00Z", now)).toBe("just now");
    expect(agoText(null, now)).toBeNull();
    expect(agoText("nonsense", now)).toBeNull();
  });
  it("writes a month as year and month and other periods as a date", () => {
    expect(periodText("2026-11-01")).toBe("2026-11");
    expect(periodText("2026-11-16")).toBe("2026-11-16");
    expect(periodText(null)).toBeNull();
    expect(periodText("x")).toBeNull();
  });
});
