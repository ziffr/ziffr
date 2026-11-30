// The rules of Other Names (spec 0077; GLOSSARY: Other Name), without a database.
import { describe, expect, it } from "vitest";
import { cleanOtherNames, OTHER_NAME_MAX, OTHER_NAMES_MAX, otherNamesFrom, otherNamesFromLines, storedOtherNames } from "./other-names";

describe("Other Names", () => {
  it("are trimmed, keep their order and take any language and script", () => {
    // The last two need a joining mark: a Persian word and an emoji.
    const names = ["ARR", "kcal", "Kalorien", "калории", "θερμίδες", "卡路里", "कैलोरी", "حريرة", "می‌روم", "🏃‍♀️ run"];
    expect(cleanOtherNames(names.map((n) => `  ${n} `))).toEqual({ names });
    expect(cleanOtherNames(["net\n  new   ARR"])).toEqual({ names: ["net new ARR"] });
  });

  it("leave out blanks, repeats and the Metric's own name, whatever the letters' case or width", () => {
    expect(cleanOtherNames(["", "  ", "kcal", "KCAL", "ｋｃａｌ", " CALORIES "], "Calories")).toEqual({ names: ["kcal"] });
  });

  it("are bounded in number and length, by characters and not by bytes", () => {
    const many = Array.from({ length: OTHER_NAMES_MAX }, (_, i) => `n${i}`);
    expect(cleanOtherNames(many)).toEqual({ names: many });
    expect(cleanOtherNames([...many, "one more"])).toHaveProperty("error");
    expect(cleanOtherNames(Array.from({ length: 1000 }, () => "same"))).toHaveProperty("error");
    expect(cleanOtherNames(["𠮷".repeat(OTHER_NAME_MAX)])).toHaveProperty("names");
    expect(cleanOtherNames(["a".repeat(OTHER_NAME_MAX + 1)])).toHaveProperty("error");
    expect(cleanOtherNames(["a".repeat(100_000)])).toHaveProperty("error");
  });

  it("refuse what is not a list of plain words", () => {
    for (const bad of ["kcal", null, 4, {}, [4], [null], [["kcal"]]]) expect(cleanOtherNames(bad)).toHaveProperty("error");
    for (const bad of ["a\u{202E}b", "a\u{200B}b", "a\u0000b", "a\u{E0041}b", "\u{3164}", "---"]) expect(cleanOtherNames([bad]), JSON.stringify(bad)).toHaveProperty("error");
  });

  it("are stored as one list, and a damaged stored value reads as fewer names", () => {
    expect(storedOtherNames([])).toBeNull();
    expect(otherNamesFrom(storedOtherNames(["kcal", "a, b"]))).toEqual(["kcal", "a, b"]);
    for (const bad of [null, undefined, "", "not json", "{}", "4"]) expect(otherNamesFrom(bad)).toEqual([]);
    expect(otherNamesFrom(["kcal", 4, "", "a\u{202E}b"])).toEqual(["kcal"]);
  });

  it("are written one per line in a form", () => {
    expect(otherNamesFromLines("kcal\r\n\nKalorien, gross\n  ")).toEqual(["kcal", "Kalorien, gross"]);
  });
});
