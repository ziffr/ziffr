import { describe, expect, it } from "vitest";
import { safeBack, withBack } from "./back-link";

describe("safeBack", () => {
  it("follows only addresses inside the Schedule", () => {
    expect(safeBack("/schedule")).toBe("/schedule");
    expect(safeBack("/schedule?q=2026-Q4&earlier=1#row-n-1")).toBe("/schedule?q=2026-Q4&earlier=1#row-n-1");
    expect(safeBack(["/schedule?q=2027-Q1"])).toBe("/schedule?q=2027-Q1");
  });
  it("refuses everything else", () => {
    for (const bad of [undefined, "", "/", "/schedulefoo", "//evil.example", "/schedule//evil.example", "https://evil.example/schedule", "/schedule\\evil", "/schedule?x=1\n", "schedule", "/metrics/a", "javascript:alert(1)"]) expect(safeBack(bad)).toBeNull();
  });
});

describe("withBack", () => {
  it("adds the way back and the row to return to", () => {
    expect(withBack("/actions/5", "/schedule?q=2026-Q4", "n-task-5")).toBe(`/actions/5?back=${encodeURIComponent("/schedule?q=2026-Q4#row-n-task-5")}`);
    expect(withBack("/schedule/submit/rev?period=2026-11-01", "/schedule", "x")).toContain("&back=");
  });
});
