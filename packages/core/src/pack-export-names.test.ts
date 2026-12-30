// The name check of Export as Pack on its own (spec 0058; GLOSSARY: Pack): keys made from names are made again.
import { describe, expect, it } from "vitest";
import { checkNames, wordsIn } from "./pack-export-names";
import type { Pack } from "./pack";

describe("keys made from a name", () => {
  it("loses a multi-word name and a name written without its accents", () => {
    const pack = { id: "northwind/joerg", contents: { metrics: [{ key: "steering-circle-revenue" }, { key: "muller-notes" }, { key: "j-rg-cost" }, { key: "very-long-name-of-a-metric-for-vanto" }] } } as unknown as Pack;
    checkNames(pack, { exact: ["Steering Circle", "Müller", "Jörg", "Vantongeren"], any: [] }, {}, true);
    expect(pack.contents.metrics!.map((m) => m.key)).toEqual(["revenue", "notes", "cost", "very-long-name-of-a-metric-for"]);
  });

  it("finds a name in the Starter Kit's address", () => {
    const pack = { id: "northwind/steering-circle", contents: {} } as unknown as Pack;
    expect(checkNames(pack, { exact: ["Steering Circle"], any: [] }, {}, true).map((h) => h.words)).toEqual([["Steering Circle"]]);
  });

  it("are never made again for someone who may not be told every name", () => {
    const pack = { id: "northwind/x", contents: { metrics: [{ key: "quarter-close" }] } } as unknown as Pack;
    checkNames(pack, { exact: [], any: ["quarter-close"], hidden: new Set(["quarter-close"]) });
    expect(pack.contents.metrics!.map((m) => m.key)).toEqual(["quarter-close"]);
  });

  it("finds a hidden word again for someone who may not be told of it, whatever they call no person", () => {
    const pack = { id: "northwind/x", summary: "About Vantongeren", contents: {} } as unknown as Pack;
    const hits = checkNames(pack, { exact: [], any: ["vantongeren"], hidden: new Set(["vantongeren"]) }, { notPeople: ["Vantongeren"] });
    expect(hits).toMatchObject([{ restricted: true, words: [] }]);
  });
});

describe("a stored phone number", () => {
  const words = { exact: [], any: ["+4915112345678"], hidden: new Set(["+4915112345678"]) };

  it("is found however its digits are spaced", () => {
    for (const written of ["+4915112345678", "+49 151 1234 5678", "+49.151.123.45678", "+49-151-12345678", "+49 151/12 34 56 78", "+49 (151) 1234-5678", "+49 [151] 12345678", "+49 (0) 151 12345678", "49 151 12345678"])
      expect(wordsIn(`Call ${written} today`, words), written).toEqual(["+4915112345678"]);
  });

  it("is not found in another or a longer number", () => {
    for (const other of ["+49 151 1234 5679", "14915112345678", "+49 151 1234, 5678"])
      expect(wordsIn(other, words), other).toEqual([]);
  });

  it("is found after other figures, and reads a hostile text quickly", () => {
    expect(wordsIn("In 2026 49 151 1234 5678 was called", words)).toEqual(["+4915112345678"]);
    const zeros = { exact: [], any: ["+49000000000000"] };
    const before = Date.now();
    expect(wordsIn(`+49 ${"0".repeat(20_000)}x ${"(0)".repeat(7_000)}x ${"0 ".repeat(10_000)}x`, zeros)).toEqual([]);
    expect(wordsIn(`+49 ${"(0) ".repeat(5_000)}000000000000`, zeros)).toEqual(["+49000000000000"]);
    expect(Date.now() - before).toBeLessThan(2_000);
  });

  it("stays hidden when written another way", () => {
    const pack = { id: "northwind/x", summary: "Call +49 151 1234 5678", contents: {} } as unknown as Pack;
    expect(checkNames(pack, words, { notPeople: ["+49 151 1234 5678"] })).toMatchObject([{ restricted: true, words: [] }]);
  });
});
