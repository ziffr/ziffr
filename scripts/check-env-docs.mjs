#!/usr/bin/env node
// Environment variables (Installation settings): every ZIFFR_* name that code reads is named in a doc or listed with a reason in
// scripts/env-docs-allowlist.json, so an operator never meets a variable that nothing explains. Run by `pnpm precheck` and CI.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const NAME = /ZIFFR_[A-Z0-9_]+/g;

/** Names built from a variable part, documented once under a pattern name that must appear in a doc. */
export const PATTERNS = [
  { match: /^ZIFFR_TRIAL_LIMIT_[A-Z0-9_]+_DEFAULT$/, documented: "ZIFFR_TRIAL_LIMIT_<NAME>_DEFAULT" },
  { match: /^ZIFFR_TRIAL_LIMIT_[A-Z0-9_]+$/, documented: "ZIFFR_TRIAL_LIMIT_<NAME>" },
  { match: /^ZIFFR_LIMIT_[A-Z0-9_]+$/, documented: "ZIFFR_LIMIT_<NAME>" },
];

/** Names in a text; a name that ends in an underscore is a prefix fragment of a built name and is left out. */
export function namesIn(text) {
  return [...new Set((text.match(NAME) ?? []).filter((n) => !n.endsWith("_")))];
}

/** The names that no doc text names (directly or through a pattern) and the allowlist does not list. */
export function missingNames(codeNames, docText, allowlist) {
  // Whole names only: a doc that names ZIFFR_CLOUD_KEY does not document ZIFFR_CLOUD.
  const documented = new Set(docText.match(NAME) ?? []);
  return codeNames.filter((name) => {
    if (name in allowlist) return false;
    if (documented.has(name)) return false;
    const pattern = PATTERNS.find((p) => p.match.test(name));
    return !(pattern && new RegExp(`${pattern.documented}(?![A-Z0-9_])`).test(docText));
  });
}

// git grep, never a directory walk, so untracked secret files are not scanned.
function gitGrepFiles(paths) {
  const out = execFileSync("git", ["grep", "-lE", "ZIFFR_[A-Z0-9_]+", "--", ...paths], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  return out.split("\n").filter(Boolean);
}

function readAll(files) {
  return files.map((f) => readFileSync(root + f, "utf8")).join("\n");
}

function main() {
  const allowlist = JSON.parse(readFileSync(root + "scripts/env-docs-allowlist.json", "utf8"));
  const codeFiles = gitGrepFiles(["apps", "packages", "docker", "scripts", "supabase", "ee", ":!*.md", ":!*.mdx", ":!scripts/env-docs-allowlist.json", ":!scripts/check-env-docs.*"]);
  // Docs: the docs folder, the docker README, the docs site's own pages and every package README.
  const docFiles = gitGrepFiles(["docs", "docker/README.md", "apps/docs", "packages/*/README.md", "extensions/*/*/README.md", "README.md", "CONTRIBUTING.md"]).filter((f) =>
    /\.mdx?$/.test(f),
  );
  const codeNames = [...new Set(readAll(codeFiles).split("\n").flatMap(namesIn))].sort();
  const missing = missingNames(codeNames, readAll(docFiles), allowlist);
  const stale = Object.keys(allowlist).filter((n) => !codeNames.includes(n));
  if (missing.length === 0 && stale.length === 0) {
    console.log(`Every ZIFFR_ variable that code reads is documented or allowlisted (${codeNames.length} names).`);
    return;
  }
  if (missing.length) {
    console.error("These ZIFFR_ variables are read in code but named in no doc and not in scripts/env-docs-allowlist.json:");
    for (const n of missing) console.error(`  ${n}`);
    console.error("Operator-facing: add it to the table in docs/guides/self-hosting.md. Dev, test or eval only: add it to the allowlist with a reason.");
  }
  if (stale.length) {
    console.error("These allowlist names are no longer read in code; remove them from scripts/env-docs-allowlist.json:");
    for (const n of stale) console.error(`  ${n}`);
  }
  process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
