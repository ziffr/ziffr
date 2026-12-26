/** The read of the Installation Settings: readers that arrive together share one query. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn(async () => ({ data: [], error: null })));
vi.mock("./db", () => ({ db: () => ({ from: () => ({ select: () => ({ in: read }) }) }) }));

import { forgetStoredSettings, storedSettings } from "./settings-in-effect";

beforeEach(() => {
  forgetStoredSettings();
  read.mockClear();
});

describe("storedSettings", () => {
  it("asks the database once for readers that arrive together", async () => {
    await Promise.all([storedSettings(), storedSettings(), storedSettings()]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("asks again after the settings are forgotten", async () => {
    const before = storedSettings();
    forgetStoredSettings();
    await Promise.all([before, storedSettings()]);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("gives a strict reader a read of its own", async () => {
    await Promise.all([storedSettings(), storedSettings(true)]);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
