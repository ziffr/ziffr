// The pure rules of the Second Factor (spec 0084 ticket B3): the setting, what a session needs, the shape of a code and of a
// stored network address.
import { describe, expect, it } from "vitest";
import { adminMfaSetting, codeIsFresh, codeShape, secondFactorState, signInIsFresh, signedInAtOf } from "./admin-second-factor-rules";
import { auditAddress, connectingAddress } from "./installation-address";

describe("adminMfaSetting", () => {
  it("is off by default and required when asked", () => {
    expect(adminMfaSetting({})).toBe("off");
    expect(adminMfaSetting({ ZIFFR_ADMIN_MFA: "off" })).toBe("off");
    expect(adminMfaSetting({ ZIFFR_ADMIN_MFA: " Required " })).toBe("required");
  });
  it("is always required on hosted Ziffr", () => {
    expect(adminMfaSetting({ ZIFFR_CLOUD_KEY: "k".repeat(32), ZIFFR_ADMIN_MFA: "off" })).toBe("required");
    expect(adminMfaSetting({ ZIFFR_CLOUD_KEY: "short", ZIFFR_ADMIN_MFA: "off" })).toBe("off");
  });
});

describe("secondFactorState", () => {
  const t = null;
  it("opens only at aal2 where required", () => {
    expect(secondFactorState({ level: "aal2", hasFactor: true, lastVerifiedAt: t }, "required")).toBe("ok");
    expect(secondFactorState({ level: "aal1", hasFactor: true, lastVerifiedAt: t }, "required")).toBe("code");
    expect(secondFactorState({ level: "aal1", hasFactor: false, lastVerifiedAt: t }, "required")).toBe("enrol");
    expect(secondFactorState(null, "required")).toBe("enrol");
    expect(secondFactorState(undefined, "off")).toBe("ok");
  });
});

describe("codeShape", () => {
  it("takes six digits, with spaces", () => {
    expect(codeShape("123456")).toBe("123456");
    expect(codeShape("123 456")).toBe("123456");
    for (const bad of ["12345", "1234567", "12345a", "", null, 123456, "1".repeat(30)]) expect(codeShape(bad)).toBeNull();
  });
});

describe("auditAddress", () => {
  it("keeps addresses and networks, and drops everything else", () => {
    expect(auditAddress("203.0.113.7")).toBe("203.0.113.7");
    expect(auditAddress("2001:DB8::/64")).toBe("2001:db8::/64");
    expect(auditAddress("10.0.0.0/33")).toBeNull();
    expect(auditAddress("1.2.3.4, 5.6.7.8")).toBeNull();
    expect(auditAddress("1.2.3.4:80")).toBeNull();
    expect(auditAddress("example.com")).toBeNull();
    expect(auditAddress("1.2.3.4/8/8")).toBeNull();
    expect(auditAddress("x".repeat(100))).toBeNull();
    expect(auditAddress(undefined)).toBeNull();
  });
  it("takes the connecting address only from the trusted hop, never a raw header", () => {
    const h = (v: string) => ({ get: (n: string) => (n.toLowerCase() === "x-forwarded-for" ? v : null) });
    // One trusted proxy: the rightmost entry is what it saw; the entry a browser put in front is ignored.
    expect(connectingAddress(h("6.6.6.6, 203.0.113.9"), { ZIFFR_PROXY_HOPS: "1" })).toBe("203.0.113.9");
    expect(connectingAddress(h("203.0.113.9"), {})).toBeNull();
    expect(connectingAddress(h("not-an-address"), { ZIFFR_PROXY_HOPS: "1" })).toBeNull();
  });
});

describe("codeIsFresh", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const at = (minutesAgo: number) => ({ level: "aal2" as const, hasFactor: true, lastVerifiedAt: new Date(now - minutesAgo * 60_000).toISOString() });
  it("asks for nothing where the second factor is off", () => {
    expect(codeIsFresh(null, "off", now)).toBe(true);
  });
  it("accepts a code of the last 10 minutes and refuses an older one", () => {
    expect(codeIsFresh(at(0), "required", now)).toBe(true);
    expect(codeIsFresh(at(10), "required", now)).toBe(true);
    expect(codeIsFresh(at(10.1), "required", now)).toBe(true);
    expect(codeIsFresh(at(120), "required", now)).toBe(true);
    expect(codeIsFresh(at(7.9 * 60), "required", now)).toBe(true);
    expect(codeIsFresh(at(8.1 * 60), "required", now)).toBe(false);
  });
  it("never opens on a missing, unreadable, future or aal1 proof", () => {
    expect(codeIsFresh(null, "required", now)).toBe(false);
    expect(codeIsFresh({ level: "aal2", hasFactor: true, lastVerifiedAt: null }, "required", now)).toBe(false);
    expect(codeIsFresh({ level: "aal2", hasFactor: true, lastVerifiedAt: "soon" }, "required", now)).toBe(false);
    expect(codeIsFresh(at(-30), "required", now)).toBe(false);
    expect(codeIsFresh({ ...at(1), level: "aal1" }, "required", now)).toBe(false);
  });
});

describe("when a session was signed in", () => {
  const now = Date.now();
  const seconds = (minutes: number) => Math.floor((now - minutes * 60_000) / 1000);
  it("is read from the sign-in entry, never from a code or a refresh", () => {
    expect(signedInAtOf([{ method: "totp", timestamp: seconds(0) }, { method: "token_refresh", timestamp: seconds(0) }])).toBeNull();
    expect(signedInAtOf(undefined)).toBeNull();
    expect(signedInAtOf([{ method: "totp", timestamp: seconds(0) }, { method: "otp", timestamp: seconds(30) }])).toBe(new Date(seconds(30) * 1000).toISOString());
  });
  it("is fresh for 15 minutes", () => {
    const at = (minutes: number) => ({ level: "aal1" as const, hasFactor: false, lastVerifiedAt: null, signedInAt: new Date(now - minutes * 60_000).toISOString() });
    expect(signInIsFresh(at(14), now)).toBe(true);
    expect(signInIsFresh(at(16), now)).toBe(false);
    expect(signInIsFresh(at(-5), now)).toBe(false);
  });
});
