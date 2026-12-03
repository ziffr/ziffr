// The cutoff rules and the secrets of the Recipient reader (spec 0081, ticket #1711): pure, no database.
import { describe, expect, it } from "vitest";
import { addressHashOf, exactAddress, exactHashOf, isSecret, listAccess, mayRead, newSecret, secretHash } from "./recipient-rules";

const row = (o: Partial<Parameters<typeof listAccess>[0][number]>) => ({ status: "active" as const, activatedAt: "2026-01-01T00:00:00Z", revokedAt: null, hiddenAt: null, ...o });

describe("what an address may see of a list", () => {
  it("sees everything while an invitation is live, pending or active", () => {
    expect(listAccess([row({ status: "pending", activatedAt: null })])).toEqual({ kind: "all" });
    expect(listAccess([row({})])).toEqual({ kind: "all" });
  });
  it("keeps the view it had until revoked, and nothing later", () => {
    const a = listAccess([row({ status: "revoked", revokedAt: "2026-02-01T00:00:00Z" })]);
    expect(a).toEqual({ kind: "until", at: "2026-02-01T00:00:00Z" });
    expect(mayRead(a, "2026-01-31T23:59:59Z")).toBe(true);
    expect(mayRead(a, "2026-02-01T00:00:01Z")).toBe(false);
  });
  it("sees nothing when everything was hidden, or when it never signed in", () => {
    expect(listAccess([row({ status: "revoked", revokedAt: "2026-02-01T00:00:00Z", hiddenAt: "2026-02-01T00:00:00Z" })])).toEqual({ kind: "none" });
    expect(listAccess([row({ status: "revoked", activatedAt: null, revokedAt: "2026-02-01T00:00:00Z" })])).toEqual({ kind: "none" });
    expect(listAccess([])).toEqual({ kind: "none" });
    expect(mayRead({ kind: "none" }, "2020-01-01T00:00:00Z")).toBe(false);
  });
  it("sees everything again after a new invitation", () => {
    expect(listAccess([row({ status: "revoked", revokedAt: "2026-02-01T00:00:00Z" }), row({ status: "pending", activatedAt: null })])).toEqual({ kind: "all" });
  });
});

describe("secrets and addresses", () => {
  it("makes secrets the checks accept, and hashes them to 64 hex characters", () => {
    const s = newSecret();
    expect(isSecret(s)).toBe(true);
    expect(isSecret(`${s}x`)).toBe(false);
    expect(isSecret(null)).toBe(false);
    expect(secretHash(s)).toMatch(/^[0-9a-f]{64}$/);
    expect(newSecret()).not.toBe(s);
  });
  it("finds one mailbox by any spelling of its address", () => {
    expect(addressHashOf("Ann@Example.com")).toBe(addressHashOf("ann@example.com"));
    expect(exactHashOf(" Ann@Example.com. ")).toBe(exactHashOf("ann@example.com"));
  });
  it("keeps a +tag as part of who a Recipient is", () => {
    expect(exactAddress("ann+news@example.com")).toBe("ann+news@example.com");
    expect(exactHashOf("ann+news@example.com")).not.toBe(exactHashOf("ann@example.com"));
    expect(addressHashOf("ann+news@example.com")).toBe(addressHashOf("ann@example.com"));
  });
});
