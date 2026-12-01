// Writes the generated files of the design tokens and the copies of the brand files, or with --check fails when they are
// not what their sources give (stale, edited by hand, missing or left over). Needs nothing installed, so the quick checks
// can run it.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_COPIES, BRAND_NOTE } from "./brand.mjs";
import { build } from "./build.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.join(root, "../..");
const tokens = JSON.parse(readFileSync(path.join(root, "tokens.json"), "utf8"));
/** Every file this script owns, by its path in the package. @type {Map<string, Buffer>} */
const files = new Map();
for (const [name, text] of Object.entries(build(tokens))) files.set(`generated/${name}`, Buffer.from(text));
for (const [name, source] of Object.entries(BRAND_COPIES)) files.set(`brand/${name}`, readFileSync(path.join(repo, source)));
const there = ["generated", "brand"].filter((dir) => existsSync(path.join(root, dir))).flatMap((dir) =>
  readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name))));
const leftOver = there.filter((name) => !files.has(name) && name !== `brand/${BRAND_NOTE}`);
const stale = [...files].filter(([name, data]) => !there.includes(name) || !readFileSync(path.join(root, name)).equals(data)).map(([name]) => name);

if (process.argv.includes("--check")) {
  const wrong = [...stale, ...leftOver];
  if (wrong.length) {
    console.error(`Generated design tokens or brand copies are out of date: ${wrong.map((name) => `packages/design-tokens/${name}`).join(", ")}\nNever change these files: change packages/design-tokens/tokens.json or the brand file's source (packages/design-tokens/scripts/brand.mjs), then run: pnpm --filter @ziffr/design-tokens generate`);
    process.exit(1);
  }
  console.log("Design tokens: generated files and brand copies are up to date.");
} else {
  for (const name of leftOver) rmSync(path.join(root, name));
  for (const name of stale) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), /** @type {Buffer} */ (files.get(name)));
  }
  console.log(`Design tokens: ${stale.length} file(s) written, ${leftOver.length} removed.`);
}
