// The Sales Agent's corpus: the one list of files the digest and the search index may be built from (GLOSSARY: none; this
// service has no Ziffr concepts). Published docs only: specs, ADRs, security notes, reviews and brand files must never reach a
// public model prompt, so everything here is an allow-list, narrowed to the pages docs.ziffr.net publishes (published-pages.ts) and `isAllowed` is checked again on every path (spec 0099).
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pagePath } from "./published-pages.ts";

/** Patterns, relative to the repository root, of the files a visitor may be answered from. `*` is one path segment, `**` any depth. */
export const ALLOW_LIST: readonly string[] = [
  "docs/user-guide/*.md",
  "docs/guides/*.md",
  "docs/reference/*.md",
  "docs/automations/**/*.md",
  "GLOSSARY.md",
  "packages/*/README.md",
];

/** Words that must never appear in a corpus path, whatever the allow-list says (a second wall). */
const FORBIDDEN_PARTS = ["security", "specs", "adr", "reviews", "brand", "changelog", "node_modules"];

/** Turns one allow-list pattern into a regular expression over a slash-separated path. */
function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "(?:.+/)?").replace(/\*/g, "[^/]+");
  return new RegExp(`^${escaped}$`);
}

const COMPILED = ALLOW_LIST.map(patternToRegExp);

/** True when a repository-relative path (slash separated) is on the allow-list and has no forbidden part. */
export function isAllowed(path: string): boolean {
  const p = path.split(sep).join("/");
  if (p.startsWith("/") || p.split("/").includes("..")) return false;
  const lower = p.toLowerCase();
  if (FORBIDDEN_PARTS.some((w) => lower.includes(w))) return false;
  // Published means a page on docs.ziffr.net: a file the site does not show (some reference pages, internal guides) stays out of the digest and the index.
  return COMPILED.some((re) => re.test(p)) && pagePath(p) !== null;
}

/** Every allowed markdown file under the repository root, as sorted repository-relative paths. */
export function listCorpus(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join("/");
      if (statSync(full).isDirectory()) {
        if (rel.startsWith("docs/") || rel === "docs" || rel === "packages" || /^packages\/[^/]+$/.test(rel)) walk(full);
      } else if (isAllowed(rel)) found.push(rel);
    }
  };
  walk(root);
  return found.sort();
}
