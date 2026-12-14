// The Other Names a Pack's author writes (#2507; GLOSSARY: Other Name, Pack): cleaned by the rules of a person's own, and
// never carried by a Pack made from a Workspace.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { packOtherNames } from "./pack-other-names";

describe("packOtherNames", () => {
  it("keeps the words in order and leaves out the Metric's own name and repeats", () => {
    expect(packOtherNames(["flowers", "Florist", "FLOWERS", "Flowers and decoration"], "Flowers and decoration")).toEqual(["flowers", "Florist"]);
  });
  it("refuses what a person's own words are refused", () => {
    expect(() => packOtherNames(["x".repeat(61)], "A")).toThrow(/at most 60/);
    expect(() => packOtherNames(Array.from({ length: 11 }, (_, i) => `w${i}`), "A")).toThrow(/at most 10/);
    expect(() => packOtherNames("flowers", "A")).toThrow(/list/);
    expect(() => packOtherNames(["a‮b"], "A")).toThrow(/plain text/);
  });
});

describe("a Pack made from a Workspace", () => {
  it("writes no Other Names: the author never publishes a person's own words by accident", () => {
    expect(readFileSync(new URL("./pack-export.ts", import.meta.url), "utf8")).not.toMatch(/other_?names/i);
  });
});

describe("otherNameKey and final sigma", () => {
  it("folds a final sigma as the matcher does, so a capital-letter word clashes with its Pack-written form", async () => {
    const { otherNameKey } = await import("./other-names");
    expect(otherNameKey("ΟΔΟΣ")).toBe(otherNameKey("οδος"));
  });
});
