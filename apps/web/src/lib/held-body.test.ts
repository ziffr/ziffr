import { describe, expect, it } from "vitest";
import { heldBody, IN_PROCESS, PER_KEY, takeSlot } from "./held-body";

describe("handing out export files", () => {
  it("holds a key to its slots and the process to its own, and gives each back once", () => {
    const first = takeSlot(1)!;
    const second = takeSlot(1)!;
    expect(takeSlot(1)).toBeNull();
    first();
    first();
    const third = takeSlot(1)!;
    expect(takeSlot(1)).toBeNull();
    const others = Array.from({ length: IN_PROCESS - PER_KEY }, (_, i) => takeSlot(10 + i)!);
    expect(takeSlot(99)).toBeNull();
    for (const release of [second, third, ...others]) release();
    takeSlot(99)!();
  });

  it("keeps the slot until the last byte is read, the reader goes away or the time is up", async () => {
    let released = 0;
    const release = () => { released += 1; };
    const bytes = new Uint8Array(200_000).fill(65);
    const body = heldBody(bytes, release);
    await new Promise((r) => setTimeout(r, 5));
    expect(released).toBe(0);
    expect((await new Response(body).arrayBuffer()).byteLength).toBe(200_000);
    expect(released).toBe(1);
    await heldBody(bytes, release).cancel();
    expect(released).toBe(2);
    const gone = new AbortController();
    heldBody(bytes, release, gone.signal);
    gone.abort();
    expect(released).toBe(3);
    const slow = heldBody(bytes, release, undefined, 5);
    await expect(slow.getReader().closed).rejects.toThrow(/in time/);
    expect(released).toBe(4);
  });
});
