// The cap on how many newest values a Metric keeps unfolded (GLOSSARY: Raw Record; spec 0110): a setting above it counts as unset.
import { describe, expect, it, vi } from "vitest";

let rows: Record<string, Record<string, unknown>> = {};
vi.mock("./db", () => ({ db: () => ({ from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[t] }) }) }) }) }) }));
import { MAX_KEEP_NEWEST, rawSettings } from "./raw-settings";
import { DEFAULT_KEEP_NEWEST } from "./raw-fold";

describe("rawSettings keep-newest cap", () => {
  it("accepts the cap and refuses what is above it", async () => {
    rows = { metrics: { raw_keep_newest: MAX_KEEP_NEWEST }, workspaces: {} };
    expect((await rawSettings("w", 1)).keepNewest).toBe(5000);
    rows = { metrics: { raw_keep_newest: 5001 }, workspaces: { raw_keep_newest: 100000 } };
    expect((await rawSettings("w", 1)).keepNewest).toBe(DEFAULT_KEEP_NEWEST);
    rows = { metrics: { raw_keep_newest: 20000 }, workspaces: { raw_keep_newest: 4000 } };
    expect((await rawSettings("w", 1)).keepNewest).toBe(4000);
  });
});
