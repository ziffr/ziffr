// The panel of the sign-in page: hosted Ziffr only, never in a demo or at the Admin Address.
import { describe, expect, it } from "vitest";
import { showSignInPanel } from "./sign-in-panel";

const HOSTED = { ZIFFR_CLOUD_KEY: "k".repeat(32) };
const plain = { demoOnly: false, demoVisit: false, adminAddress: false };

describe("showSignInPanel", () => {
  it("shows on hosted Ziffr", () => {
    expect(showSignInPanel(plain, HOSTED)).toBe(true);
  });

  it("stays away on a self-hosted Installation, also with a key too short to count", () => {
    expect(showSignInPanel(plain, {})).toBe(false);
    expect(showSignInPanel(plain, { ZIFFR_CLOUD_KEY: "short" })).toBe(false);
  });

  it.each(["demoOnly", "demoVisit", "adminAddress"] as const)("stays away when %s, even on hosted Ziffr", (which) => {
    expect(showSignInPanel({ ...plain, [which]: true }, HOSTED)).toBe(false);
  });
});
