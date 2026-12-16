#!/usr/bin/env node
// The page-layout scan (spec 0121; docs/guides/phone-screens.md "Page layouts"): a page takes one of the shared layouts
// (`layout-reading`, `layout-wide`, `layout-public`, the page templates) and an overlay takes the shared sizes (Dialog
// `size`, Sheet `size`/`short`); it does not set its own max width or alignment. A ratchet: scripts/layout-scan-baseline.json
// lists what deviates today, so only NEW deviations fail. Fixing one: delete its line from the baseline
// (`node scripts/layout-scan.mjs --write` rewrites it, and refuses to add lines unless --allow-new).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const src = join(root, "apps/web/src");
const baselinePath = join(import.meta.dirname, "layout-scan-baseline.json");

// A width or alignment a page sets by hand. Text measures (`ch`, `prose`) and `--layout-*` variables are allowed.
const PAGE_RULES = [/(?:^|[\s"'`])((?:sm:|md:|lg:)?max-w-(?:xs|sm|md|lg|xl|[2-7]xl|\[\d+(?:\.\d+)?(?:rem|px)\]))(?=[\s"'`]|$)/g, /(?:^|[\s"'`])(mx-auto)(?=[\s"'`]|$)/g];
// A size an overlay sets by hand, on the tag of DialogContent / SheetContent.
const OVERLAY_RULE = /(?:^|[\s"'`])((?:sm:|md:)?(?:max-w-(?:xs|sm|md|lg|xl|[2-7]xl|\[[^\]]+\])|max-h-\[[^\]]+\]|w-\[\d+(?:\.\d+)?rem\]))(?=[\s"'`]|$)/g;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.tsx$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}

/** Every deviation as "file :: class", sorted. */
export function scan() {
  const found = new Set();
  for (const file of walk(src)) {
    const rel = relative(root, file).split("\\").join("/");
    if (rel.includes("/components/ui/") || /\.test\.tsx$/.test(rel)) continue;
    const text = readFileSync(file, "utf8");
    if (/\/app\/.*page\.tsx$/.test(rel)) {
      for (const rule of PAGE_RULES) for (const m of text.matchAll(rule)) found.add(`${rel} :: ${m[1]}`);
    }
    for (const tag of text.matchAll(/<(?:DialogContent|SheetContent)\b[^>]*>/g)) {
      for (const m of tag[0].matchAll(OVERLAY_RULE)) found.add(`${rel} :: overlay ${m[1]}`);
    }
  }
  return [...found].sort();
}

if (process.argv[1] === import.meta.filename) {
  const found = scan();
  if (process.argv.includes("--write")) {
    const old = new Set(JSON.parse(readFileSync(baselinePath, "utf8").toString()));
    const fresh = found.filter((l) => !old.has(l));
    if (fresh.length && !process.argv.includes("--allow-new")) {
      console.error(`Refusing to add to the baseline:\n${fresh.join("\n")}`);
      process.exit(1);
    }
    writeFileSync(baselinePath, `${JSON.stringify(found, null, 2)}\n`);
    process.exit(0);
  }
  const baseline = new Set(JSON.parse(readFileSync(baselinePath, "utf8")));
  const fresh = found.filter((l) => !baseline.has(l));
  if (fresh.length) {
    console.error(`New page or overlay sizes outside the shared layouts:\n${fresh.map((l) => `  ${l}`).join("\n")}\nUse layout-reading / layout-wide / layout-public or a page template, and Dialog size / Sheet size (docs/guides/phone-screens.md, "Page layouts"). Do not add to scripts/layout-scan-baseline.json.`);
    process.exit(1);
  }
  const gone = [...baseline].filter((l) => !found.includes(l));
  if (gone.length) console.log(`${gone.length} baseline line(s) are fixed: run node scripts/layout-scan.mjs --write to drop them.`);
}
