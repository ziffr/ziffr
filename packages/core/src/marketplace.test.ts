// The Marketplace connection's rules (spec 0030, #278): on unless switched off, an https address outside the server's
// network, and the trusted keys by their part (spec 0059; the signatures themselves: packages/pack marketplace.test.ts).
import { describe, expect, it, vi } from "vitest";
import { marketplaceConfig, MARKETPLACE_NOT_UNDERSTOOD, marketplaceKeyProblem, marketplaceUrlProblem, MARKETPLACE_DEFAULT_URL, MARKETPLACE_PUBLIC_KEYS, trustedKeys } from "./marketplace";
import { testKeys } from "./test/marketplace-keys";

describe("the connection's settings", () => {
  it("is on unless switched off (spec 0070), and an empty value counts as unset", () => {
    expect(marketplaceConfig({}).on).toBe(true);
    expect(marketplaceConfig({ ZIFFR_MARKETPLACE: "off" }).on).toBe(false);
    for (const v of [undefined, "", "  ", "on", "1", "TRUE", " yes "]) expect(marketplaceConfig({ ZIFFR_MARKETPLACE: v }).on).toBe(true);
    for (const v of ["off", "0", "False", "no"]) expect(marketplaceConfig({ ZIFFR_MARKETPLACE: v })).toEqual({ on: false, url: null, problem: null });
    for (const v of ["disabled", '"off"', "'on'", "of", "none"]) expect(marketplaceConfig({ ZIFFR_MARKETPLACE: v })).toEqual({ on: false, url: null, problem: MARKETPLACE_NOT_UNDERSTOOD });
    expect(marketplaceConfig({ ZIFFR_MARKETPLACE: "on" }).url?.href).toBe(`${MARKETPLACE_DEFAULT_URL}/`);
    expect(marketplaceConfig({ ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: "https://packs.example.com/market" }).url?.href).toBe("https://packs.example.com/market/");
  });

  it("is off on a Showcase-only Installation, whatever is configured", () => {
    vi.stubEnv("ZIFFR_SHOWCASE_ONLY", "1");
    try {
      for (const v of [undefined, "on"]) expect(marketplaceConfig({ ZIFFR_MARKETPLACE: v })).toEqual({ on: false, url: null, problem: null });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["http://packs.example.com", "starts with https"],
    ["https://user:pw@packs.example.com", "no user"],
    ["https://packs.example.com/?x=1", "no user"],
    ["https://localhost", "inside this server's own network"],
    ["https://10.0.0.5", "inside this server's own network"],
    ["https://[::1]", "inside this server's own network"],
    ["https://169.254.169.254", "inside this server's own network"],
    ["https://intranet", "inside this server's own network"],
    ["not an address", "not an address"],
  ])("refuses %s", (url, message) => {
    expect(marketplaceUrlProblem(url, {})).toContain(message);
    expect(marketplaceConfig({ ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: url }).url).toBeNull();
  });

  it("takes an address inside the network only when the server allows it", () => {
    expect(marketplaceUrlProblem("https://localhost:8443", { ZIFFR_ALLOW_PRIVATE_MARKETPLACE: "1" })).toBeNull();
  });
});

describe("trusted keys", () => {
  const [signing, reserve] = [MARKETPLACE_PUBLIC_KEYS.filter((k) => k.part === "signing"), MARKETPLACE_PUBLIC_KEYS.filter((k) => k.part === "reserve")].map((of) => of.map((k) => k.key));
  it("ships Ziffr's signing and reserve key, two different raw Ed25519 public keys", () => {
    expect([signing.length, reserve.length]).toEqual([1, 1]);
    expect(MARKETPLACE_PUBLIC_KEYS.map((k) => Buffer.from(k.key, "base64").length)).toEqual([32, 32]);
    expect(signing[0]).not.toBe(reserve[0]);
    expect(trustedKeys({})).toEqual({ signing, reserve });
    expect(marketplaceKeyProblem({})).toBeNull();
  });
  it("reads the server's keys by their part, a key alone being a signing key", () => {
    expect(trustedKeys({ ZIFFR_MARKETPLACE_PUBLIC_KEY: " aaa , signing:bbb, reserve:ccc ,," })).toEqual({ signing: [...signing, "aaa", "bbb"], reserve: [...reserve, "ccc"] });
    // An unknown part is not a part: the whole entry is a key that no signature holds for.
    expect(trustedKeys({ ZIFFR_MARKETPLACE_PUBLIC_KEY: "root:ddd" })).toEqual({ signing: [...signing, "root:ddd"], reserve });
  });
});

describe("a key in both parts", () => {
  const [one, other] = [testKeys().publicKey, testKeys().publicKey];
  it("is said at start, and keys of their own are not", () => {
    expect(marketplaceKeyProblem({ ZIFFR_MARKETPLACE_PUBLIC_KEY: `signing:${one},reserve:${one}` })).toContain("both signing and reserve");
    expect(marketplaceKeyProblem({ ZIFFR_MARKETPLACE_PUBLIC_KEY: `${one},reserve:${one}` })).toContain("both signing and reserve");
    expect(marketplaceKeyProblem({ ZIFFR_MARKETPLACE_PUBLIC_KEY: `signing:${one},reserve:${other}` })).toBeNull();
    expect(marketplaceKeyProblem({ ZIFFR_MARKETPLACE_PUBLIC_KEY: "signing:nonsense,reserve:nonsense" })).toBeNull();
    expect(marketplaceKeyProblem({})).toBeNull();
  });
});

describe("the request itself", () => {
  // The transport's own tests (private names, redirects, size, slow answers) live with the shared module: outbound-request.test.ts.
  it("refuses a private answer unless the server allows its own network", async () => {
    const { marketplaceTransport } = await import("./marketplace");
    await expect(marketplaceTransport.request(new URL("https://127.0.0.1/v1/packs"), { method: "GET", maxBytes: 1000, env: {} })).rejects.toThrow("private address");
  });
});
