// What a Feed's batch must look like before it reaches the core (spec 0110 ticket H2; GLOSSARY: Feed): not numbers, made-up
// days and too many items are all refused whole. No database.
import { describe, expect, it } from "vitest";
import { NOT_NUMBERS } from "../../../../../../packages/core/src/test/feed-fixtures";
import { FeedBatch } from "./schemas";

const item = (over: Record<string, unknown> = {}) => ({ metric: "visits", period: "2026-01-01", value: 1, ...over });

describe("a Feed's batch", () => {
  it("takes plain numbers, however big or small", () => {
    for (const value of [0, -1, 1e15, 1e-9, 0.1 + 0.2, 123456.123456789]) expect(FeedBatch.safeParse({ items: [item({ value })] }).success, String(value)).toBe(true);
  });
  it("is refused whole for a value that is not a number", () => {
    for (const value of NOT_NUMBERS) expect(FeedBatch.safeParse({ items: [item(), item({ value })] }).success, String(value)).toBe(false);
  });
  it("is refused whole for a made-up day (a real month with an impossible day is the core's to refuse, see feed-extreme.db.test.ts)", () => {
    for (const period of ["2025-13-45", "not a day"]) expect(FeedBatch.safeParse({ items: [item({ period })] }).success, period).toBe(false);
  });
  it("holds 1 to 500 items", () => {
    expect(FeedBatch.safeParse({ items: [] }).success).toBe(false);
    expect(FeedBatch.safeParse({ items: Array.from({ length: 500 }, () => item()) }).success).toBe(true);
    for (const n of [501, 100_000]) expect(FeedBatch.safeParse({ items: Array.from({ length: n }, () => item()) }).success).toBe(false);
  });
});
