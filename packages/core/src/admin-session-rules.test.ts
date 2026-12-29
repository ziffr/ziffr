import { describe, expect, it } from "vitest";
import { ADMIN_SESSION_IDLE_MINUTES, ADMIN_SESSION_MAX_HOURS, sessionIdOf, sessionVerdictAllows, signedInAtOf, signInIsRecent } from "./admin-session-rules";

describe("admin session rules", () => {
  it("names the limits of the spec", () => {
    expect(ADMIN_SESSION_MAX_HOURS).toBe(8);
    expect(ADMIN_SESSION_IDLE_MINUTES).toBe(60);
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

describe("when a session was signed in", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const seconds = (minutes: number) => Math.floor((now - minutes * 60_000) / 1000);
  it("is read from the sign-in entry, never from a code or a refresh", () => {
    expect(signedInAtOf([{ method: "totp", timestamp: seconds(0) }, { method: "token_refresh", timestamp: seconds(0) }])).toBeNull();
    expect(signedInAtOf(undefined)).toBeNull();
    expect(signedInAtOf([{ method: "totp", timestamp: seconds(0) }, { method: "otp", timestamp: seconds(30) }])).toBe(new Date(seconds(30) * 1000).toISOString());
  });
  it("is recent for 8 hours, and never on a missing, unreadable or future time", () => {
    const at = (hours: number) => ({ signedInAt: new Date(now - hours * 3_600_000).toISOString() });
    expect(signInIsRecent(at(7.9), now)).toBe(true);
    expect(signInIsRecent(at(8.1), now)).toBe(false);
    expect(signInIsRecent(at(-1), now)).toBe(false);
    expect(signInIsRecent(null, now)).toBe(false);
    expect(signInIsRecent({ signedInAt: "soon" }, now)).toBe(false);
  });
});
