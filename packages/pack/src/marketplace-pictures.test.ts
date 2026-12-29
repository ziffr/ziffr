// The pictures a listing names and the signed download of the Marketplace contract (spec 0143).
import { describe, expect, it } from "vitest";
import { checkMarketplaceAnswer, DOWNLOAD_FORMAT, listedExtras, MARKETPLACE_CONTRACT } from "./marketplace.js";

describe("the pictures of a listing", () => {
  it("takes paths under the Marketplace's address and drops every other one", () => {
    const good = [{ path: "shots/finance-phone.webp", alt: "Finance: on a phone", phone: true }, { path: "pictures/12" }];
    const bad = ["https://evil.example/x.png", "//evil.example/x.png", "/pictures/1", "pictures/../v1", "shots/a.svg", "pictures/0", 7, null].map((path) => ({ path }));
    expect(listedExtras({ icon: "packs/ziffr/saas-metrics/logo?version=2.9.0", screenshots: [...bad, ...good] })).toEqual({ icon: "packs/ziffr/saas-metrics/logo?version=2.9.0", screenshots: good });
    expect(listedExtras({ icon: "https://evil.example/x.png", screenshots: "shots/a.webp" })).toEqual({});
  });

  it("holds the number of screenshots and drops words it does not take", () => {
    const many = Array.from({ length: MARKETPLACE_CONTRACT.screenshots + 3 }, (_, n) => ({ path: `pictures/${n + 1}`, alt: "see https://example.com\u0000", phone: "yes", extra: 1 }));
    const { screenshots } = listedExtras({ screenshots: many });
    expect(screenshots).toHaveLength(MARKETPLACE_CONTRACT.screenshots);
    expect(Object.keys(screenshots![0]!)).toEqual(["path"]);
  });
});

describe("a signed download", () => {
  it("is held to its format and to the checks of a version answer", () => {
    const said = (value: object) => checkMarketplaceAnswer("download", JSON.stringify(value));
    expect(said({ file: "{}", statement: "{}", signature: `${"A".repeat(86)}==` }).ok).toBe(false);
    const read = said({ format: DOWNLOAD_FORMAT, file: "{}", statement: "{}", signature: `${"A".repeat(86)}==` });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.problems.map((p) => p.path)).toContain("file");
  });
});
