import { describe, expect, it } from "vitest";
import { valueFacts } from "./workspace-export-facts";

describe("the facts listed beside a Metric in the Workspace Export", () => {
  it("says no data for a Metric without values", () => {
    expect(valueFacts([])).toEqual({ values: 0, lastPeriod: null, lastLoadedAt: null });
  });
  it("counts the periods and names the newest period with the time it was recorded, whatever the order", () => {
    const f = valueFacts([{ period_start: "2026-03-01", created_at: "2026-04-02T08:00:00+00:00" }, { period_start: "2026-11-01", created_at: "2026-12-01T09:30:00Z" }, { period_start: "2026-05-01", created_at: null }]);
    expect(f).toEqual({ values: 3, lastPeriod: "2026-11-01", lastLoadedAt: "2026-12-01T09:30:00.000Z" });
  });
});
