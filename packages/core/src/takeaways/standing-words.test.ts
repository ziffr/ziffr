import { describe, expect, it } from "vitest";
import { ordinal, standingChartLegend, standingChartTitle } from "./standing-words";

describe("standing words", () => {
  it("writes places", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "112th"]);
  });
  it("names the line and the shade, the shade only with a middle half", () => {
    expect(standingChartLegend("105 %", null)).toBe("The dark line is the middle (105 %).");
    expect(standingChartLegend("105 %", { lo: "98 %", hi: "112 %" })).toContain("middle half, 98 % to 112 %");
    expect(standingChartTitle("NRR", true)).toBe("NRR: each peer's place, with the middle and the middle half");
    expect(standingChartTitle("NRR", false)).toBe("NRR: each peer's place, with the middle");
  });
});
