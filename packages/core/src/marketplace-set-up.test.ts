// The gate before the first request to the Marketplace (spec 0070): a read that fails counts as not finished.
import { describe, expect, it, vi } from "vitest";
import { marketplaceSetUpFinished } from "./marketplace-set-up";

const answer = vi.hoisted(() => ({ value: {} as unknown }));
vi.mock("./db", () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => { if (answer.value instanceof Error) throw answer.value; return answer.value; } }) }) }) }) }));

describe("set-up is finished", () => {
  it("answers false when the state cannot be read", async () => {
    answer.value = { data: null, error: { code: "57P01" } };
    expect(await marketplaceSetUpFinished()).toBe(false);
    answer.value = new Error("database down");
    expect(await marketplaceSetUpFinished()).toBe(false);
  });

  it("answers true once the step is finished", async () => {
    answer.value = { data: { setup_finished_at: "2026-01-01T00:00:00Z" }, error: null };
    expect(await marketplaceSetUpFinished()).toBe(true);
  });
});
