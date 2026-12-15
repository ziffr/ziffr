import { afterEach, describe, expect, it, vi } from "vitest";
import { ownPowerpointOn } from "./own-powerpoint-switch";

describe("ownPowerpointOn", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is on when the variable is not set", () => {
    vi.stubEnv("ZIFFR_OWN_POWERPOINT", "");
    delete process.env.ZIFFR_OWN_POWERPOINT;
    expect(ownPowerpointOn()).toBe(true);
  });
  it("is off only for the value off", () => {
    vi.stubEnv("ZIFFR_OWN_POWERPOINT", "off");
    expect(ownPowerpointOn()).toBe(false);
  });
  it("stays on for any other value", () => {
    for (const v of ["on", "1", "OFF", "false"]) {
      vi.stubEnv("ZIFFR_OWN_POWERPOINT", v);
      expect(ownPowerpointOn()).toBe(true);
    }
  });
});
