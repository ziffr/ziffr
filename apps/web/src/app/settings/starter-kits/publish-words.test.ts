import { describe, expect, it } from "vitest";
import { sendSays } from "./publish-words";

describe("what the tab of a Hand-over says", () => {
  it("tells published, held, refused and a closed window apart", () => {
    const titles = [sendSays("kept", false, "published"), sendSays("kept", false, "held"), sendSays("kept", false, "refused"), sendSays("kept", true, "waiting-for-person"), sendSays("closed", true, null)].map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("offers the button again only where opening the window again helps", () => {
    expect(sendSays("kept", false, "waiting-for-person").button).toBe(false);
    expect(sendSays("kept", true, "waiting-for-person").button).toBe(true);
    expect(sendSays("kept", true, "expired").button).toBe(true);
    for (const state of ["published", "held", "refused", "waiting-for-signer", "waiting-for-release", "withdrawn"] as const) {
      expect(sendSays("kept", true, state).button).toBe(false);
    }
  });
});
