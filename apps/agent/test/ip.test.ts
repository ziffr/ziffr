import { describe, expect, it } from "vitest";
import { clientAddress, ipGroup } from "../src/ip.ts";

const PROXY = ["10.0.0.1"];

describe("clientAddress", () => {
  it("uses the socket address and ignores a spoofed header when the peer is not a trusted proxy", () => {
    expect(clientAddress("198.51.100.7", "1.2.3.4", [])).toBe("198.51.100.7");
    expect(clientAddress("198.51.100.7", "1.2.3.4", PROXY)).toBe("198.51.100.7");
    expect(clientAddress("198.51.100.7", "garbage", PROXY)).toBe("198.51.100.7");
  });
  it("honours the header from a trusted proxy: the right-most entry that is not a trusted proxy", () => {
    expect(clientAddress("10.0.0.1", "203.0.113.9", PROXY)).toBe("203.0.113.9");
    // The client wrote "1.2.3.4"; the proxy appended what it saw.
    expect(clientAddress("10.0.0.1", "1.2.3.4, 203.0.113.9", PROXY)).toBe("203.0.113.9");
    expect(clientAddress("10.0.0.1", "203.0.113.9, 10.0.0.1", PROXY)).toBe("203.0.113.9");
    expect(clientAddress("::ffff:10.0.0.1", ["203.0.113.9"], PROXY)).toBe("203.0.113.9");
    expect(clientAddress("10.0.0.1", undefined, PROXY)).toBe("10.0.0.1");
  });
  it("returns null for garbage so the request is refused", () => {
    expect(clientAddress("10.0.0.1", "not-an-ip", PROXY)).toBeNull();
    expect(clientAddress("10.0.0.1", "203.0.113.9, nope", PROXY)).toBeNull();
    expect(clientAddress(undefined, undefined, [])).toBeNull();
  });
  it("still groups IPv6 by /64", () => {
    const a = clientAddress("10.0.0.1", "2001:db8:1:2:aaaa::1", PROXY) as string;
    const b = clientAddress("10.0.0.1", "2001:db8:1:2:bbbb::9", PROXY) as string;
    expect(ipGroup(a)).toBe(ipGroup(b));
    expect(ipGroup(a)).not.toBe(ipGroup(clientAddress("10.0.0.1", "2001:db8:1:3::1", PROXY) as string));
  });
});
