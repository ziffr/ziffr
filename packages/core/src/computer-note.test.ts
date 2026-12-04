// The computer line a message adds above a link to the Workflows page.
import { describe, expect, it } from "vitest";
import { NEEDS_COMPUTER, withComputerNote } from "./computer-note";

describe("withComputerNote", () => {
  it("puts the line after the text, as its own paragraph", () => {
    expect(withComputerNote("Close: locked.")).toBe(`Close: locked.\n\n${NEEDS_COMPUTER}`);
  });
  it("uses plain words and a Screen Link's offer", () => {
    expect(NEEDS_COMPUTER).toMatch(/computer/);
    expect(NEEDS_COMPUTER).toMatch(/email you the link/);
  });
});
