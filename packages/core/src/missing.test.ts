// What was missing and held values (GLOSSARY: Approval, Rating, Closing Snapshot; spec 0139).
import { describe, expect, it, vi } from "vitest";
import { gatherMissing } from "./missing";
import { NOT_APPLICABLE } from "./rating-reader";
import { getLatestObservations } from "./workspace-data";

vi.mock("./fiscal-year", () => ({ yearStartOf: async () => 1 }));
vi.mock("./schedule", () => ({ askedOnMetrics: async () => ({ asked: [] }) }));
// The loader answers without held values: here only the first Rating's "Not applicable" counts.
vi.mock("./workspace-data", () => ({ allRows: vi.fn(), getLatestObservations: vi.fn(async () => [{ metric_id: 1, period_start: "2026-10-01", value: -1 }]) }));

describe("what is missing of a Rating", () => {
  it("takes Not applicable from the loader only, so an answer sent back stays missing", async () => {
    expect(NOT_APPLICABLE).toBe(-1);
    const rating = (id: number) => ({ id, kind: "rating", period: "month", formula: null, archived_at: null, created_at: "2026-01-01" }) as never;
    const kept = await gatherMissing("ws", { metrics: [rating(1), rating(2)], p: { start: "2026-10-01", end: "2026-10-31" } as never, today: "2026-11-05", stands: () => "out", questions: false });
    expect(kept.values.map((v) => v.m)).toEqual([2]);
    expect(vi.mocked(getLatestObservations).mock.calls[0][1]).not.toHaveProperty("withHeld");
  });
});
