import { describe, expect, test } from "vitest";
import { sparklinePath } from "./sparkline";

describe("the path of the small line", () => {
  test("runs from edge to edge, the highest value at the top", () => {
    expect(sparklinePath([1, 3, 2])).toBe("M0 100L50 0L100 50");
  });
  test("a flat line runs in the middle", () => {
    expect(sparklinePath([7, 7])).toBe("M0 50L100 50");
  });
});
