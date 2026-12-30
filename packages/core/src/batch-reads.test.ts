import { afterEach, expect, it, vi } from "vitest";
import { BATCH_READ_MS, batchRead, withBatchReads } from "./batch-reads";

afterEach(() => vi.useRealTimers());

it("keeps a read for a short while inside a batch, then makes it again", async () => {
  vi.useFakeTimers();
  let n = 0;
  const read = () => batchRead("k", async () => ++n);
  await withBatchReads(async () => {
    expect([await read(), await read()]).toEqual([1, 1]);
    vi.advanceTimersByTime(BATCH_READ_MS);
    expect(await read()).toBe(2);
  });
  // Outside a batch nothing is kept, and one batch never sees another's rows.
  expect(await read()).toBe(3);
  expect(await withBatchReads(read)).toBe(4);
});

it("does not keep a read that failed", async () => {
  await withBatchReads(async () => {
    await expect(batchRead("k", async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect(await batchRead("k", async () => "up")).toBe("up");
  });
});
