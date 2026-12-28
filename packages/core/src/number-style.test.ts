// The Number Style's pure rules (spec 0022, ticket #108): the four keys, a country's usual style and the example.
import { describe, expect, it, vi } from "vitest";
import { COUNTRIES } from "./workspace-profile";
import { DEFAULT_NUMBER_STYLE, effectiveNumberStyle, isNumberStyle, NUMBER_STYLES, numberStyleExample, numberStyleForCountry } from "./number-style";

describe("the Number Style", () => {
  it("is one of four keys, 1,234.5 by default", () => {
    expect(NUMBER_STYLES).toEqual(["1,234.5", "1.234,5", "1 234,5", "1'234.5"]);
    expect(DEFAULT_NUMBER_STYLE).toBe("1,234.5");
    for (const s of NUMBER_STYLES) expect(isNumberStyle(s)).toBe(true);
    for (const bad of ["1.234.5", "", null, undefined, 1, "toString", "1 234,5 "]) expect(isNumberStyle(bad)).toBe(false);
  });
  it("takes the style a country usually writes", () => {
    expect(numberStyleForCountry("DE")).toBe("1.234,5");
    expect(numberStyleForCountry("BR")).toBe("1.234,5");
    expect(numberStyleForCountry("FR")).toBe("1 234,5");
    expect(numberStyleForCountry("ZA")).toBe("1 234,5");
    expect(numberStyleForCountry("CH")).toBe("1'234.5");
    expect(numberStyleForCountry("US")).toBe("1,234.5");
    expect(numberStyleForCountry("GB")).toBe("1,234.5");
    for (const none of [null, undefined, "", "XX", "de", "constructor"]) expect(numberStyleForCountry(none)).toBe("1,234.5");
  });
  it("maps only codes from the Workspace Profile's country list", () => {
    for (const c of ["DE", "AT", "NL", "BE", "ES", "IT", "PT", "DK", "BR", "ID", "TR", "GR", "FR", "SE", "NO", "FI", "PL", "CZ", "SK", "HU", "RU", "UA", "ZA", "CH", "LI"]) {
      expect(COUNTRIES).toContain(c);
      expect(numberStyleForCountry(c)).not.toBe("1,234.5");
    }
  });
  it("keeps a chosen style over the country's", () => {
    expect(effectiveNumberStyle("1 234,5", "DE")).toBe("1 234,5");
    expect(effectiveNumberStyle(null, "DE")).toBe("1.234,5");
    expect(effectiveNumberStyle("nonsense", null)).toBe("1,234.5");
  });
  it("shows each style with an example", () => {
    expect(NUMBER_STYLES.map(numberStyleExample)).toEqual(["1,234.5 (12.5 %)", "1.234,5 (12,5 %)", "1 234,5 (12,5 %)", "1'234.5 (12.5 %)"]);
  });
});

// The tables are built when the module loads; loading it afresh inside the test is what lets a mutation run see them.
const fresh = async () => {
  vi.resetModules();
  return import("./number-style");
};

describe("the Number Style tables", () => {
  it("has the default and each style's marks", async () => {
    const { DEFAULT_NUMBER_STYLE, NUMBER_STYLE_MARKS } = await fresh();
    expect(DEFAULT_NUMBER_STYLE).toBe("1,234.5");
    expect(NUMBER_STYLE_MARKS).toEqual({
      "1,234.5": { group: ",", decimal: "." },
      "1.234,5": { group: ".", decimal: "," },
      "1 234,5": { group: " ", decimal: "," },
      "1'234.5": { group: "'", decimal: "." },
    });
  });
  it("gives every listed country its style", async () => {
    const { numberStyleForCountry } = await fresh();
    for (const c of ["DE", "AT", "NL", "BE", "ES", "IT", "PT", "DK", "BR", "ID", "TR", "GR"]) expect(numberStyleForCountry(c), c).toBe("1.234,5");
    for (const c of ["FR", "SE", "NO", "FI", "PL", "CZ", "SK", "HU", "RU", "UA", "ZA"]) expect(numberStyleForCountry(c), c).toBe("1 234,5");
    for (const c of ["CH", "LI"]) expect(numberStyleForCountry(c), c).toBe("1'234.5");
  });
});
