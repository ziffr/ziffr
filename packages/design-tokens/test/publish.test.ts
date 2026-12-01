// What goes to npm: every import has a published counterpart, and the brand files are the repository's own, in a folder
// the trademark note covers.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pkg from "../package.json";
import { BRAND_COPIES, BRAND_NOTE } from "../scripts/brand.mjs";

const root = path.join(__dirname, "..");

describe("published package", () => {
  it("offers every import of the workspace, from folders it ships", () => {
    expect(Object.keys(pkg.publishConfig.exports)).toEqual(Object.keys(pkg.exports));
    const targets = Object.values(pkg.publishConfig.exports).flatMap((t) => (typeof t === "string" ? [t] : Object.values(t)));
    for (const target of targets) expect(pkg.files, target).toContain(target.split("/")[1]);
  });
});

describe("brand files", () => {
  it.each(Object.entries(BRAND_COPIES))("%s is the file at %s: run `pnpm --filter @ziffr/design-tokens generate`", (name, source) => {
    expect(readFileSync(path.join(root, "brand", name)).equals(readFileSync(path.join(root, "../..", source)))).toBe(true);
  });
  it("lie in their own folder with the trademark note and nothing else", () => {
    expect(readdirSync(path.join(root, "brand")).sort()).toEqual([...Object.keys(BRAND_COPIES), BRAND_NOTE].sort());
    expect(readFileSync(path.join(root, "brand", BRAND_NOTE), "utf8")).toContain("does not cover them");
  });
});
