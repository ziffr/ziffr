import { describe, expect, it } from "vitest";
import { offeredExportLine, offeredInLinkWords, offeredLeftOutWords } from "./offered-export-words";

describe("the words around offered numbers that leave Ziffr", () => {
  it("keeps the source line and adds that the numbers may be withdrawn", () => {
    expect(offeredExportLine("Alder, Birch")).toBe("Offered by Alder, Birch · offered numbers, may be withdrawn");
  });
  it("counts what a link shows, names nothing, and says nothing for none or a bad count", () => {
    expect(offeredInLinkWords(1)).toBe("This dashboard shows 1 number offered by other Workspaces. The link shows it only where the Offer allows it.");
    expect(offeredInLinkWords(3, "deck")).toContain("This deck shows 3 numbers");
    for (const n of [0, -1, 1.5, NaN, Infinity]) expect(offeredInLinkWords(n)).toBe("");
  });
  it("says only how many slides or tiles were left out", () => {
    expect(offeredLeftOutWords(2)).toBe("2 slides left out.");
    expect(offeredLeftOutWords(1, "tile")).toBe("1 tile left out.");
    expect(offeredLeftOutWords(0)).toBe("");
  });
});
