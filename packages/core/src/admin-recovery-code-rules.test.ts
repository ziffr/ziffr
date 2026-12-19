import { describe, expect, it } from "vitest";
import { RECOVERY_CODE_COUNT, hashRecoveryCode, newRecoveryCode, recoveryCodeMatches, recoveryCodeShape } from "./admin-recovery-code-rules";

describe("recovery codes (spec 0084 B4)", () => {
  it("makes codes of 12 safe characters that differ", () => {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const c of codes) expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });
  it("reads a typed code in any case, with dashes or spaces, and nothing else", () => {
    expect(recoveryCodeShape("abcd-efgh-jkmn")).toBe("ABCDEFGHJKMN");
    expect(recoveryCodeShape(" ABCD EFGH JKMN ")).toBe("ABCDEFGHJKMN");
    expect(recoveryCodeShape("123456")).toBeNull();
    expect(recoveryCodeShape("ABCD-EFGH-JKM0")).toBeNull();
    expect(recoveryCodeShape("ABCD-EFGH-JKMNP")).toBeNull();
    expect(recoveryCodeShape(undefined)).toBeNull();
    expect(recoveryCodeShape("A".repeat(500))).toBeNull();
  });
  it("keeps a salted hash, never the code, and matches only the right one", () => {
    const a = hashRecoveryCode("ABCDEFGHJKMN");
    const b = hashRecoveryCode("ABCDEFGHJKMN");
    expect(a).not.toBe(b);
    expect(a).not.toContain("ABCDEFGHJKMN");
    expect(recoveryCodeMatches("ABCDEFGHJKMN", a)).toBe(true);
    expect(recoveryCodeMatches("ABCDEFGHJKMP", a)).toBe(false);
    expect(recoveryCodeMatches("ABCDEFGHJKMN", "garbage")).toBe(false);
    expect(recoveryCodeMatches("ABCDEFGHJKMN", "")).toBe(false);
  });
});
