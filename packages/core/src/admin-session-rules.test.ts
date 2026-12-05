import { describe, expect, it } from "vitest";
import { ADMIN_SESSION_IDLE_MINUTES, ADMIN_SESSION_MAX_HOURS, sessionIdOf, sessionVerdictAllows } from "./admin-session-rules";

describe("admin session rules", () => {
  it("names the limits of the spec", () => {
    expect(ADMIN_SESSION_MAX_HOURS).toBe(8);
    expect(ADMIN_SESSION_IDLE_MINUTES).toBe(30);
  });
  it("allows only ok", () => {
    expect(sessionVerdictAllows("ok")).toBe(true);
    for (const v of ["unknown", "expired", "ended", "other_side", "", null, undefined, true, 1]) expect(sessionVerdictAllows(v)).toBe(false);
  });
  it("reads only a session id", () => {
    expect(sessionIdOf("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe("3f2504e0-4f89-41d3-9a0c-0305e82c3301");
    for (const v of ["", "x", null, 5, "3f2504e0-4f89-41d3-9a0c-0305e82c3301 ", "'; drop table x"]) expect(sessionIdOf(v)).toBeNull();
  });
});
