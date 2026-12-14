// The newest release, read from the repository's release tags when the docs site is built (ticket #2458), so no page
// can name a stale one and nobody types a version by hand. A tag is made only by the Release workflow (ADR 0014).
// It reads git and nothing else; the answer is a number, a date and the link to the notes, never anything about a reader.
import { execFileSync } from "node:child_process";

const GITHUB = "https://github.com/ziffr/ziffr";

/** Runs git in `cwd` and returns its trimmed output, or "" when git cannot answer (no tags, shallow copy, no git). */
function git(cwd, ...args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/** The release tag names in `names`, newest first; only the exact shape vX.Y.Z counts (never a pre-release or other tag). */
export function releaseTags(names) {
  const key = (t) => t.slice(1).split(".").map(Number);
  return names.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
}

/** The newest release as { version, date, notes }, or null when the repository has no release tag to read. */
export function currentRelease(repo) {
  const tag = releaseTags(git(repo, "tag", "--list", "v*").split("\n"))[0];
  if (!tag) return null;
  const date = git(repo, "for-each-ref", "--format=%(creatordate:short)", `refs/tags/${tag}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { version: tag.slice(1), date, notes: `${GITHUB}/releases/tag/${tag}` };
}

/** The line the pages show, in Markdown; "" where no release is known, so a build without tags says nothing rather than something wrong. */
export function releaseLine(release) {
  return release ? `**Current release: ${release.version}**, released ${release.date}. [Release notes](${release.notes}).` : "";
}
