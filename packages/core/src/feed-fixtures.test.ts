// The shape of the extreme-Feed fixtures (spec 0110 ticket H2; GLOSSARY: Feed, Period Figure): every set fits one call, the
// shuffled set is a shuffle of the plain one, and the oracle's sums are exact. No database.
import { describe, expect, it } from "vitest";
import { FEED_BATCH_MAX } from "./feeds";
import { FEED_FIXTURES, figureAfter, SHUFFLE_ORIGINAL } from "./test/feed-fixtures";

describe("Feed fixtures", () => {
  it("fit one call and have a name each", () => {
    for (const f of FEED_FIXTURES) { expect(f.values.length).toBeGreaterThan(0); expect(f.values.length).toBeLessThanOrEqual(FEED_BATCH_MAX); }
    expect(new Set(FEED_FIXTURES.map((f) => f.name)).size).toBe(FEED_FIXTURES.length);
    expect(FEED_FIXTURES.some((f) => f.values.length === FEED_BATCH_MAX)).toBe(true);
  });
  it("the shuffled set holds the same values as the plain order, in another order", () => {
    const shuffled = FEED_FIXTURES.find((f) => f.name === "shuffled")!.values;
    expect([...shuffled].sort((a, b) => a - b)).toEqual([...SHUFFLE_ORIGINAL].sort((a, b) => a - b));
    expect(shuffled).not.toEqual(SHUFFLE_ORIGINAL);
    expect(figureAfter("add", shuffled)).toBe(figureAfter("add", SHUFFLE_ORIGINAL));
  });
  it("the oracle adds exactly", () => {
    expect(figureAfter("add", FEED_FIXTURES.find((f) => f.name === "many decimals")!.values)).toBe(2.277777);
    expect(figureAfter("overwrite", [1, 2, 3])).toBe(3);
    expect(figureAfter("reject", [1, 2, 3])).toBe(1);
  });
});
