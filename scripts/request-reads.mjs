// Reads per request (AGENTS.md rule 10a): an exported async function or `const x = async` in apps/web/src/lib that calls
// currentWorkspaceId() or currentActor() must be wrapped in React `cache(`, or say why it is not with a comment
// `// uncached: <why>` on its line or the line above (arguments differ per call, or it changes data). A layout and a page
// that both call an uncached one read the same rows twice. Ratchet: the offenders today are counted in
// scripts/request-reads-allow.json, which may only shrink; a new offender fails, a fixed one asks to lower the count.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const lib = join(root, "apps/web/src/lib");
const allowFile = join(root, "scripts/request-reads-allow.json");
const START = /^export\s+(?:async\s+function\s+(\w+)|const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\b|cache\())/;
const CALLS = /\b(?:currentWorkspaceId|currentActor)\(\)/;

const found = [];
for (const name of readdirSync(lib).filter((n) => /\.tsx?$/.test(n) && !/\.test\./.test(n))) {
  const lines = readFileSync(join(lib, name), "utf8").split("\n");
  lines.forEach((line, i) => {
    const m = START.exec(line);
    if (!m || /=\s*cache\(/.test(line)) return;
    // The body runs until the next top-level declaration.
    let end = i + 1;
    while (end < lines.length && !/^(export|function|async function|const|let|type|\/\*\*)\b/.test(lines[end])) end++;
    if (!CALLS.test(lines.slice(i, end).join("\n"))) return;
    if (/\/\/\s*uncached:/.test(line) || /\/\/\s*uncached:/.test(lines[i - 1] ?? "")) return;
    found.push(`${name}:${m[1] ?? m[2]}`);
  });
}

const allow = JSON.parse(readFileSync(allowFile, "utf8"));
const known = new Set(allow.offenders);
const fresh = found.filter((f) => !known.has(f));
const gone = allow.offenders.filter((f) => !found.includes(f));
if (process.argv.includes("--write")) {
  writeFileSync(allowFile, JSON.stringify({ offenders: found.sort() }, null, 2) + "\n");
  console.log(`Wrote ${found.length} offenders.`);
} else if (fresh.length || gone.length) {
  if (fresh.length) console.error(`Not wrapped in cache( and no "// uncached: <why>" comment (apps/web/src/lib; see docs/guides/request-reads.md):\n  ${fresh.join("\n  ")}`);
  if (gone.length) console.error(`Fixed, so remove from scripts/request-reads-allow.json (run: node scripts/request-reads.mjs --write):\n  ${gone.join("\n  ")}`);
  process.exit(1);
} else console.log(`Request reads: ${found.length} uncached readers allowed, none new.`);
