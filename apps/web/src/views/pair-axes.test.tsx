import { describe, expect, it } from "vitest";
import { axisName } from "./pair-axes";

describe("the names on the axes of a chart of two Metrics", () => {
  it("is the Metric's name alone", () => {
    expect(axisName({ name: "Cost", unit: "€" })).toBe("Cost");
  });
  it("adds a long unit, which the ticks leave out", () => {
    expect(axisName({ name: "Cost", unit: "hours" })).toBe("Cost (hours)");
  });
});
