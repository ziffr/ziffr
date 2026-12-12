// The short path for small documentation changes (CONTRIBUTING.md, "CI"): one decision, read from the diff itself and never
// from a label, shared by CI (.github/scripts/ci-scope.mjs, which loads THIS file from the base branch so a pull request
// cannot loosen its own rules) and the pre-push check (scripts/verify-pr.sh). The answer is yes only when the change is small,
// every file is a Markdown document on the ALLOW-LIST, and nothing in it could run. Anything that touches code, screen text
// included, takes the normal path. It fails closed: any doubt is `short: false`. Only a pull request may use it; a push to
// main and the merge queue never ask. Use: node scripts/short-path.mjs <base> [--worktree]  (prints JSON {short, reason, ...}).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const MAX_LINES = 60;
export const MAX_FILES = 8;

// ALLOW-LIST: the glossary, the readmes, the docs folders (not the generated reference, not the automations that code
// imports) and the release notes. Markdown only.
export const ALLOW = [/^(README|GLOSSARY)\.md$/, /^packages\/[^/]+\/README\.md$/, /^docs\/(?!automations\/|reference\/).+\.md$/, /^\.changeset\/[^/]+\.md$/];

// DENY, by path (checked first so the reason names the real danger): the database, the pipeline, the scripts, the image,
// the paid code, manifests, lockfiles, generated reference and anything the core imports as data.
export const DENY_PATHS = [
  /^(supabase|\.github|scripts|docker|ee)\//,
  /^docs\/(reference|automations)\//,
  /(^|\/)package\.json$/,
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/,
  /\.(ts|tsx|mjs|js|json|sql|sh|yml|yaml|css)$/,
];

// DENY, by content: an added line of a document that a page of the guide would turn into something that runs.
export const DENY_LINES = /<script|<iframe|<object|<embed|<form|<style|javascript:|vbscript:|data:text\/html|\son\w+\s*=/i;

const matches = (patterns, value) => patterns.some((p) => p.test(value));
const no = (reason, extra = {}) => ({ short: false, reason, ...extra });

/**
 * Decide from a parsed diff: `entries` is [{path, status, oldMode, newMode, added, removed, binary, addedLines}], `untracked`
 * the files not yet committed. Pure, so the tests can feed it cases without a repository.
 */
export function decideEntries(entries, untracked = []) {
  if (untracked.length) return no(`untracked files (${untracked.slice(0, 3).join(", ")}): commit them first, then ask again`);
  if (entries.length === 0) return no("no changed files");
  if (entries.length > MAX_FILES) return no(`${entries.length} files changed, the short path takes at most ${MAX_FILES}`);
  const lines = entries.reduce((sum, e) => sum + e.added + e.removed, 0);
  if (lines > MAX_LINES) return no(`${lines} changed lines, the short path takes at most ${MAX_LINES}`, { lines });
  for (const e of entries) {
    if (e.binary) return no(`${e.path} is a binary file`);
    if (matches(DENY_PATHS, e.path)) return no(`${e.path} is on the deny list (code, database, pipeline, scripts, manifests, lockfiles, generated or imported data)`);
    if (!matches(ALLOW, e.path)) return no(`${e.path} is not on the allow-list (Markdown documents, glossary, readmes, release notes)`);
    if (!["A", "M"].includes(e.status)) return no(`${e.path} is ${e.status === "D" ? "deleted" : "changed in a way (" + e.status + ")"} the short path does not take`);
    if (e.oldMode !== e.newMode && e.oldMode !== "000000") return no(`${e.path} changes its file mode`);
    if (e.newMode !== "100644") return no(`${e.path} is not a plain file (mode ${e.newMode})`);
    const bad = e.addedLines.find((l) => DENY_LINES.test(l));
    if (bad) return no(`${e.path} adds markup that could run in the guide: ${bad.trim().slice(0, 60)}`);
  }
  return { short: true, reason: `${entries.length} file(s), ${lines} changed line(s), only Markdown documents on the allow-list`, files: entries.map((e) => e.path), lines };
}

const git = (cwd, args) => execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd, encoding: "utf8", maxBuffer: 1 << 26 });

/** Read the diff against `base` (`base...HEAD`, or with `worktree` the working tree too) and decide. Any error means no. */
export function shortPath(base, { cwd = process.cwd(), worktree = false } = {}) {
  try {
    const range = worktree ? [base] : [`${base}...HEAD`];
    const common = ["diff", "--no-renames", "--no-ext-diff", "--no-textconv"];
    const raw = git(cwd, [...common, "--raw", "-z", ...range]).split("\0");
    const entries = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const m = /^:(\d+) (\d+) \w+ \w+ (\w)\d*$/.exec(raw[i]);
      if (!m) return no(`a diff line could not be read: ${raw[i].slice(0, 40)}`);
      entries.push({ path: raw[i + 1], oldMode: m[1], newMode: m[2], status: m[3], added: 0, removed: 0, binary: false, addedLines: [] });
    }
    for (const rec of git(cwd, [...common, "--numstat", "-z", ...range]).split("\0").filter(Boolean)) {
      const [a, r, ...p] = rec.split("\t");
      const e = entries.find((x) => x.path === p.join("\t"));
      if (!e) continue;
      if (a === "-" || r === "-") e.binary = true;
      else {
        e.added = Number(a);
        e.removed = Number(r);
      }
    }
    // The patch is read only when the cheap checks passed, so a huge or binary diff is refused before it is read.
    const small = entries.length <= MAX_FILES && entries.reduce((s, e) => s + e.added + e.removed, 0) <= MAX_LINES;
    if (small) {
      for (const e of entries.filter((x) => !x.binary)) {
        let inHunk = false;
        for (const line of git(cwd, [...common, "-U0", ...range, "--", e.path]).split("\n")) {
          if (line.startsWith("@@")) inHunk = true;
          else if (inHunk && line.startsWith("+")) e.addedLines.push(line.slice(1));
        }
      }
    }
    const untracked = worktree ? git(cwd, ["ls-files", "-o", "--exclude-standard"]).split("\n").filter(Boolean) : [];
    return decideEntries(entries, untracked);
  } catch (error) {
    return no(`the diff could not be read (${String(error.message).split("\n")[0]})`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  console.log(JSON.stringify(shortPath(args.find((a) => !a.startsWith("--")) || "origin/main", { worktree: args.includes("--worktree") })));
}
