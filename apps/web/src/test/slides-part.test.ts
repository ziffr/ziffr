// The parts of the slide check (part.ts): together they are the whole check, each design once.
import { describe, expect, it } from "vitest";

import { inPart, slidesPart } from "./slides-part";

describe("the parts of the slide check", () => {
  it("hold every design exactly once, however many designs and parts there are", () => {
    for (let parts = 1; parts <= 6; parts++) {
      for (let count = 0; count <= 20; count++) {
        const designs = Array.from({ length: count }, (_, i) => i);
        const together = Array.from({ length: parts }, (_, i) => inPart(designs, slidesPart(`${i + 1}/${parts}`))).flat();
        expect(together.sort((a, b) => a - b)).toEqual(designs);
      }
    }
  });

  it("is the whole check when none is named, and refuses what is not a part", () => {
    expect(slidesPart(undefined)).toEqual({ part: 1, parts: 1 });
    for (const wrong of ["0/3", "4/3", "1", "a/b", "1/3 "]) expect(() => slidesPart(wrong), wrong).toThrow("ZIFFR_SLIDES_PART");
  });
});
