// Writes the generated files of the design tokens, or with --check fails when they are not what tokens.json gives (stale,
// edited by hand, missing or left over). Needs nothing installed, so the quick checks can run it.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "generated");
const files = build(JSON.parse(readFileSync(path.join(root, "tokens.json"), "utf8")));
const there = existsSync(out)
  ? readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(out, path.join(e.parentPath, e.name)))
  : [];
const leftOver = there.filter((name) => !Object.hasOwn(files, name));
const stale = Object.keys(files).filter((name) => !there.includes(name) || readFileSync(path.join(out, name), "utf8") !== files[name]);

if (process.argv.includes("--check")) {
  const wrong = [...stale, ...leftOver];
  if (wrong.length) {
    console.error(`Generated design tokens are out of date: ${wrong.map((name) => `packages/design-tokens/generated/${name}`).join(", ")}\nChange packages/design-tokens/tokens.json, never these files, then run: pnpm --filter @ziffr/design-tokens generate`);
    process.exit(1);
  }
  console.log("Design tokens: generated files are up to date.");
} else {
  for (const name of leftOver) rmSync(path.join(out, name));
  for (const name of stale) {
    mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
    writeFileSync(path.join(out, name), files[name]);
  }
  console.log(`Design tokens: ${stale.length} file(s) written, ${leftOver.length} removed.`);
}
