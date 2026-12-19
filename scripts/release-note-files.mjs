// Which changed files make a release note necessary (ADR 0004, .changeset/README.md). Tests, test fixtures, docs, specs,
// CI and agent settings, and changes that only touch comments need none; every other file counts. Used by
// .github/scripts/release-note-present.sh, which CI and `pnpm precheck` both run.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const IGNORED_PATH = [
  /^(docs|\.github|\.claude|\.vale|\.changeset)\//,
  /^[^/]+\.md$/,
  /\.test\.(ts|tsx|mjs|js)$/,
  /(^|\/)(test|tests|__tests__|e2e|__fixtures__|fixtures)\//,
  /^apps\/web\/phone\/.*\.spec\.ts$/,
  // Developer eval files of the Ask Ziffr dialog and its like: run by hand, never shipped to people.
  /^ee\/[^/]+\/src\/evals-[^/]*\.ts$/,
  // An Extension's README is documentation; the release-note check itself is repository tooling.
  /^ee\/[^/]+\/README\.md$/,
  /^scripts\/release-note-files(\.test)?\.mjs$/,
  // The Sales Agent (spec 0099) is not released or deployed yet; remove this line when it goes live, so its changes get notes.
  /^apps\/agent\//,
];

// The lockfile needs no note on its own, but only when the rest of the change is exempt too (for example the Sales Agent's own
// dependencies): a lockfile that rides along with a released package's change must not hide that change's missing note.
const LOCKFILE = /^pnpm-lock\.yaml$/;

/** True when a file needs no release note by its path alone: tests, fixtures, docs, specs, CI, agent settings. */
export function ignoredByPath(file) {
  return IGNORED_PATH.some((re) => re.test(file));
}

const COMMENT_STYLE = [
  [/\.(ts|tsx|js|mjs|cjs)$/, /^\s*(\/\/|\/\*|\*|\*\/)/],
  [/\.(sh|bash)$/, /^\s*#/],
  [/\.sql$/, /^\s*(--|\/\*|\*|\*\/)/],
];

/** True when every added or removed line of a zero-context diff is blank or a comment, for the file kinds we can tell. */
export function onlyComments(file, diff) {
  const style = COMMENT_STYLE.find(([re]) => re.test(file));
  if (!style) return false;
  const lines = diff.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
  return lines.length > 0 && lines.every((l) => l.slice(1).trim() === "" || style[1].test(l.slice(1)));
}

/** The changed files that need a release note. `diffOf` gives one file's zero-context diff. */
export function needingReleaseNote(files, diffOf) {
  const exempt = (f) => ignoredByPath(f) || onlyComments(f, diffOf(f));
  const others = files.filter((f) => !LOCKFILE.test(f));
  // The lockfile is exempt only when every other changed file is exempt as well (and a lockfile alone is not a released change).
  const lockfileFree = others.every(exempt);
  return files.filter((f) => (LOCKFILE.test(f) ? !lockfileFree : !exempt(f)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const range = `${process.argv[2]}...HEAD`;
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28 });
  const files = git("diff", "--name-only", "--diff-filter=ACMRD", range).split("\n").filter(Boolean);
  const diffOf = (f) => git("diff", "-U0", range, "--", f);
  console.log(needingReleaseNote(files, diffOf).join("\n"));
}
