// A Rating's value written as its Step label in lists and cards.
import { describe, expect, it } from "vitest";
import { ratingValueWords } from "./rating-words";

const m = { kind: "rating", polarity: "higher", scale: [{ label: "Low", value: 1 }, { label: "High", value: 2 }] };
describe("ratingValueWords", () => {
  it("writes the Step label, Not applicable in words, and nothing for a number", () => {
    expect(ratingValueWords(m, 2)).toBe("High");
    expect(ratingValueWords(m, -1)).toBe("Not applicable");
    expect(ratingValueWords({ ...m, kind: "number" }, 2)).toBeNull();
  });
});
