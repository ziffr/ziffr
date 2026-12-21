import { describe, expect, it } from "vitest";
import { axisName } from "./pair-axes";

describe("the names on the axes of a chart of two Metrics", () => {
  it("says it is the change where changes are plotted", () => {
    expect(axisName({ name: "Cost", unit: "€" }, true)).toBe("Change in Cost");
    expect(axisName({ name: "Cost", unit: "€" }, false)).toBe("Cost");
  });
  it("adds a long unit, which the ticks leave out", () => {
    expect(axisName({ name: "Cost", unit: "hours" }, true)).toBe("Change in Cost (hours)");
  });
});
