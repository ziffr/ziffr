// The shape of a Showcase secret (GLOSSARY: Showcase Visit, Showcase Partner): 32 random bytes, base64url, hashed with SHA-256.
import { describe, expect, it } from "vitest";
import { hashShowcaseSecret, looksLikeShowcaseSecret, newShowcaseSecret } from "./showcase-secret";

describe("Showcase secrets", () => {
  it("are 43 characters of base64url, never the same twice, and hashed to 64 hex characters", () => {
    const a = newShowcaseSecret();
    const b = newShowcaseSecret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(looksLikeShowcaseSecret(a)).toBe(true);
    expect(hashShowcaseSecret(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashShowcaseSecret(a)).not.toContain(a);
  });
  it("turn away anything of another shape", () => {
    for (const bad of [undefined, null, 5, "", "short", `${newShowcaseSecret()}x`, `${"a".repeat(42)}+`, `${"a".repeat(42)} `]) expect(looksLikeShowcaseSecret(bad)).toBe(false);
  });
});
