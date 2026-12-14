// The built Pack kit command (GLOSSARY: Pack): compiles the package the way publishing does and runs `cli.js check` in
// plain Node, so a relative import without its `.js` ending (which Node ES modules need, vitest does not) fails here.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const pkg = resolve(__dirname, "..");
const draft = resolve(pkg, "../../packs/marketplace-drafts/daily-check-in.pack.json");
const out = mkdtempSync(join(tmpdir(), "ziffr-pack-cli-"));

describe("built command line", () => {
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it("checks a draft Pack file in plain Node", () => {
    const tsc = resolve(pkg, "node_modules/typescript/bin/tsc");
    execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json", "--outDir", out], { cwd: pkg });
    const text = execFileSync(process.execPath, [join(out, "cli.js"), "check", draft], { encoding: "utf8" });
    expect(text).toContain("is a valid Pack");
  }, 120_000);
});
