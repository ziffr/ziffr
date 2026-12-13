// The setup card read: a failed read hides the card, a refusal stays quiet (GLOSSARY: Metric).
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import type { Actor } from "@ziffr/core/actor";
import { readSetupOrNull } from "./metric-setup-read";

const actor = {} as Actor;
afterEach(() => vi.restoreAllMocks());

describe("readSetupOrNull", () => {
  it("returns the setup when the read works", async () => {
    const setup = { lines: [], next_step: null } as never;
    expect(await readSetupOrNull(actor, 7, async () => setup)).toBe(setup);
  });

  it("returns null and logs once, with the Metric id only, when the read fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readSetupOrNull(actor, 7, async () => { throw new Error("boom"); })).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain("Metric 7");
  });

  it("returns null without logging when the person may not read it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readSetupOrNull(actor, 7, async () => { throw new Forbidden(); })).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});
