import { describe, expect, it } from "vitest";
import type { PackAfter } from "./pack-after";
import { unprovided } from "./pack-after-providers";

describe("who provides, after a Pack's set-up", () => {
  it("leaves out a number a system sends, unless the Pack names a Position for it", () => {
    const metric = (id: number, entry: object | null) => ({ id, provided: true, mine: true, entry });
    const after = {
      metrics: [metric(1, { comesFrom: "system" }), metric(2, { comesFrom: "system", submitters: ["lead"] }), metric(3, {}), metric(4, null)],
      submitters: [],
    } as unknown as PackAfter;
    expect(unprovided(after).map((m) => m.id)).toEqual([2, 3, 4]);
  });
});
