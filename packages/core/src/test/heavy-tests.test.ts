// The list of heavy unit tests that a pull request without a change to calculation code skips (heavy-tests.ts).
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { calculationPaths, heavyTests, HEAVY_SECONDS } from "./heavy-tests";
import times from "./test-times.json";

describe("the heavy unit tests", () => {
  const heavy = heavyTests();

  it("are real files, slow, and calculation paths themselves", () => {
    expect(heavy.length).toBeGreaterThan(10);
    for (const file of heavy) {
      expect(existsSync(new URL(`../../${file}`, import.meta.url)), file).toBe(true);
      expect((times.unit as { files: Record<string, number> }).files[file], file).toBeGreaterThanOrEqual(HEAVY_SECONDS);
      expect(calculationPaths().some((path) => path.test(`packages/core/${file}`)), file).toBe(true);
    }
  });

  it("leave out a slow test of code that is not a calculation path", () => {
    expect(heavy).not.toContain("src/practice-relations.test.ts");
    expect(heavyTests([])).toEqual([]);
  });

  it("hold the slowest simulation", () => {
    expect(heavy).toContain("src/methods/before-after-claim-rate.test.ts");
  });
});
