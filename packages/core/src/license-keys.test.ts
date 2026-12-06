// The production License key list (spec 0087 D4): the shipped entry must be a real Ed25519 key that can still sign.
import { createPublicKey } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LICENSE_KEYS } from "./license-keys";

describe("production License keys", () => {
  it("holds k1-2026-12 as a valid raw Ed25519 public key", () => {
    const entry = LICENSE_KEYS.find((k) => k.kid === "k1-2026-12");
    expect(entry).toBeDefined();
    const raw = Buffer.from(entry!.publicKey, "base64url");
    expect(raw.toString("base64url")).toBe(entry!.publicKey);
    expect(raw).toHaveLength(32);
    const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]);
    expect(createPublicKey({ key: der, format: "der", type: "spki" }).asymmetricKeyType).toBe("ed25519");
  });
  it("may still sign in the future", () => {
    for (const k of LICENSE_KEYS) expect(k.notAfter).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });
});
