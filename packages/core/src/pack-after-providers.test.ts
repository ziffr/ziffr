import { describe, expect, it } from "vitest";
import type { PackAfter } from "./pack-after";
import { unasked, unprovided } from "./pack-after-providers";

describe("who provides, after a Pack's set-up", () => {
  it("says a system's number is missing nobody, but keeps it choosable until something fills it", () => {
    const metric = (id: number, entry: object | null) => ({ id, provided: true, mine: true, entry });
    const after = {
      metrics: [metric(1, { comesFrom: "system" }), metric(2, { comesFrom: "system", submitters: ["lead"] }), metric(3, {}), metric(4, null), metric(5, { comesFrom: "system" })],
      // A Feed fills the last one.
      submitters: [{ metric: 5, person: "feed", standIn: null }],
    } as unknown as PackAfter;
    expect(unasked(after).map((m) => m.id)).toEqual([2, 3, 4]);
    expect(unprovided(after).map((m) => m.id)).toEqual([1, 2, 3, 4]);
  });
});
