// The live Raw Records of a period as the fold reads them (GLOSSARY: Raw Record; spec 0110): all of them, also past the number of
// rows one answer of the database API holds, and never a part of them when a read fails.
import { describe, expect, it, vi } from "vitest";

/** A database that answers at most 1,000 rows at a time, as a self-hosted Installation's API does. */
const table = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], failFrom: Infinity }));
vi.mock("./db", () => {
  let after = 0;
  const query = {
    select: () => query, eq: () => query, order: () => query,
    gt: (_column: string, id: number) => { after = id; return query; },
    limit: async (n: number) => (after >= table.failFrom ? { data: null, error: { message: "no" } } : { data: table.rows.filter((r) => Number(r.id) > after).slice(0, Math.min(n, 1000)), error: null }),
  };
  return { db: () => ({ from: () => query }) };
});
vi.mock("./workspace-keys", () => ({ workspaceCipher: async () => null }));
vi.mock("./sealed-columns", () => ({ openRow: (_c: unknown, _t: string, row: unknown) => row }));

import { liveRawOf } from "./raw-roll-up";

const reading = (i: number) => ({ id: i + 1, value: 1, summary_part: null, feed_id: null });

describe("liveRawOf", () => {
  it("reads every reading of a period with more than one answer holds", async () => {
    table.rows = Array.from({ length: 2500 }, (_, i) => reading(i));
    table.failFrom = Infinity;
    const read = await liveRawOf("w", 1, "2026-01-01");
    expect(read.rows).toHaveLength(2500);
    expect(read.values).toHaveLength(2500);
    expect(read.rows.at(-1)?.id).toBe(2500);
  });

  it("throws when a later page cannot be read, instead of answering with a part", async () => {
    table.rows = Array.from({ length: 2500 }, (_, i) => reading(i));
    table.failFrom = 1000;
    await expect(liveRawOf("w", 1, "2026-01-01")).rejects.toThrow(/could not be read/);
  });
});
