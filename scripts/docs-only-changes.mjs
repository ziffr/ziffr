// Guards the docs-only publish (apps/docs/README.md): the branch `docs-live` may differ from the newest release tag
// only in documentation text and pictures, so publishing it builds with released code only. It does not filter what the Markdown itself holds.
// Usage: node scripts/docs-only-changes.mjs <release-tag> <commit>. Run main's copy, never the branch's own.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The paths a docs-only publish may change: Markdown and pictures under docs/, root and package READMEs. */
const ALLOWED = [/^docs\/.+\.(md|png|jpg|jpeg|webp)$/, /^[^/]+\.md$/, /^packages\/[^/]+\/README\.md$/];

/** The changed paths a docs-only publish refuses, from `git diff --raw -z --no-renames` output. */
export function refused(raw) {
  const parts = raw.split("\0").filter(Boolean);
  const bad = [];
  for (let i = 0; i < parts.length; i += 2) {
    const mode = parts[i].split(" ")[1];
    const path = parts[i + 1];
    // A plain file or a deletion only: a link could pull any file of the checkout into the site.
    const plain = mode === "100644" || mode === "000000";
    if (!plain || !ALLOWED.some((pattern) => pattern.test(path))) bad.push(path);
  }
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [tag, commit] = process.argv.slice(2);
  const raw = execFileSync("git", ["diff", "--raw", "-z", "--no-renames", tag, commit, "--"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const bad = refused(raw);
  if (bad.length) {
    console.error(`::error::A docs-only publish may change documentation only. Changed since ${tag}:\n${bad.join("\n")}`);
    process.exit(1);
  }
  console.log(`Only documentation changed since ${tag}.`);
}
