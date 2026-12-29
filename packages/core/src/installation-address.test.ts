// The pure rules for network addresses in the Installation's audit: what is kept, and which hop is trusted.
import { describe, expect, it } from "vitest";
import { auditAddress, connectingAddress } from "./installation-address";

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
