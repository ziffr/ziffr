import { describe, expect, it } from "vitest";
import { FORECAST_PERIODS, holdsForecast, isForecastValue, latestPeriodTaken } from "./forecasts";

describe("forecasts", () => {
  it("takes no future period unless the Metric accepts them", () => {
    expect(latestPeriodTaken({ period: "month" }, "2026-03-01")).toBe("2026-03-01");
    expect(latestPeriodTaken({ period: "month", accepts_future: false }, "2026-03-01")).toBe("2026-03-01");
  });

  it("takes up to eight periods ahead where it does", () => {
    expect(FORECAST_PERIODS).toBe(8);
    expect(latestPeriodTaken({ period: "month", accepts_future: true }, "2026-03-01")).toBe("2026-11-01");
  });

  it("is a forecast only if it was given ahead, also once its period is over", () => {
    expect(isForecastValue({ given_ahead: true })).toBe(true);
    expect(isForecastValue({ given_ahead: false })).toBe(false);
  });

  it("marks the point of a longer span that holds a forecast", () => {
    expect(holdsForecast("2026-03-01", "month", ["2026-03-01"])).toBe(true);
    expect(holdsForecast("2026-02-01", "month", ["2026-03-01"])).toBe(false);
    expect(holdsForecast("2026-01-01", "quarter", ["2026-03-01"])).toBe(true);
  });
});
