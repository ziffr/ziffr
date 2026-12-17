// Fails on a fixed colour in apps/web/src and packages/*/src: a hex value, rgb(), hsl() or oklch(), a white or black or palette Tailwind class, or an
// arbitrary colour class (spec 0121, ticket #3227; GLOSSARY: App Look, Theme). Screens take colours from the variables, so a new
// component that writes #fff or bg-white is caught here before it is pushed. Files on scripts/fixed-colours-allow.mjs are skipped,
// and each of those says why. Tests, generated files, test fixtures, decks and canvas files (a deck has the Theme of its own) are not scanned, nor is
// packages/design-tokens: it is where the colours are defined.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { ALLOWED } from "./fixed-colours-allow.mjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
// The app, and the source of every package except the one that defines the tokens.
const scanned = [join(root, "apps/web/src"), ...readdirSync(join(root, "packages")).filter((n) => n !== "design-tokens").map((n) => join(root, "packages", n, "src")).filter((d) => existsSync(d))];

const PATTERNS = [
  // A hex colour (#abc, #abcd, #aabbcc, #aabbccdd). A digits-only #123 or #1234 is a colour only when it opens a string, as
  // "#000" does; elsewhere it is a ticket number (#196), which a comment often carries.
  { name: "hex colour", re: /(?<![\w&])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-zA-Z_-])/g,
    ok: (m, code, at) => !/^#\d{3,4}$/.test(m) || /["'`]/.test(code[at - 1] ?? "") },
  { name: "rgb, hsl or oklch colour", re: /\b(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch)\(/g, ok: () => true },
  { name: "white or black class", re: /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|placeholder|decoration|accent|shadow|caret)-(?:white|black)(?![\w-])/g, ok: () => true },
  { name: "palette colour class", re: /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|placeholder|decoration|accent|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?![\w-])/g, ok: () => true },
  { name: "arbitrary colour class", re: /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|outline|shadow|decoration|accent)-\[(?:#|rgb|hsl|oklch)/g, ok: () => true },
];

/** Every .ts and .tsx file under a folder, skipping tests, generated files, fixtures, declaration files, decks and canvas. */
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    const rel = relative(root, full);
    if (!/\.tsx?$/.test(name) || /\.(?:test|generated)\.|\.d\.ts$/.test(name)) return [];
    if (/\/(?:test|__tests__|fixtures)\//.test(`/${rel}`)) return [];
    if (/\/(decks|canvas)\//.test(`/${rel}`)) return [];
    return [rel];
  });
}

const allowed = new Map(ALLOWED.map((entry) => [entry.path, entry.why]));
const hit = new Set();
const found = [];

for (const rel of scanned.flatMap(sourceFiles)) {
  const lines = readFileSync(join(root, rel), "utf8").split("\n");
  lines.forEach((line, i) => {
    const t = line.trimStart();
    // Comments say why, and may name tickets or words such as "#bad"; only code is checked.
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("{/*")) return;
    // A comment at the end of a code line is cut off before the check.
    const code = line.replace(/\s\/\/\s.*$/, "");
    for (const p of PATTERNS) {
      for (const m of code.matchAll(p.re)) {
        if (!p.ok(m[0], code, m.index)) continue;
        if (allowed.has(rel)) { hit.add(rel); continue; }
        found.push(`  ${rel}:${i + 1}  ${p.name}: ${m[0].trim()}`);
      }
    }
  });
}

// An allow-list entry with nothing left to allow is stale: remove it, so the list stays an honest list.
const stale = ALLOWED.filter((entry) => !hit.has(entry.path)).map((entry) => `  ${entry.path} is on the allow-list but has no fixed colour now`);
// A file that is not in the app any more is also stale.
const missing = ALLOWED.filter((entry) => { try { statSync(join(root, entry.path)); return false; } catch { return true; } })
  .map((entry) => `  ${entry.path} is on the allow-list but the file does not exist`);

if (found.length || stale.length || missing.length) {
  if (found.length) {
    console.error("Fixed colours in the app or a package. Use a variable (bg-card, text-foreground, bg-primary, text-primary-foreground,");
    console.error("border-border, chart-1..5, good, bad, target-band) or, if the colour must stay fixed, add the file to");
    console.error("scripts/fixed-colours-allow.mjs with the reason:");
    console.error(found.join("\n"));
  }
  if (stale.length || missing.length) console.error([...stale, ...missing].join("\n"));
  process.exit(1);
}
console.log(`No fixed colours in apps/web/src or packages/*/src outside the ${ALLOWED.length} allow-listed files.`);
