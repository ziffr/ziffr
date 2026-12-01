#!/usr/bin/env node
// No file is tracked in Git while a .gitignore ignores it (#1624). Git keeps tracking such a file, so a built file comes
// back unnoticed: a branch that changed it before it was untracked meets "deleted on one side" when it merges main, keeps
// it, and from then on it conflicts in every pull request that rebuilds it. Only the repository's own .gitignore files
// count, so the answer is the same on every machine. Run from the repository root; exits 1 and names each such file.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** The files tracked in the checkout at `cwd` although one of its .gitignore files ignores them. */
export function trackedIgnored(cwd = ".") {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--ignored", "--exclude-per-directory=.gitignore"], { cwd, encoding: "utf8" });
  return [...new Set(out.split("\0").filter(Boolean))];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const bad = trackedIgnored();
  if (bad.length) {
    console.error(
      "These files are tracked in Git although .gitignore ignores them:\n" + bad.join("\n") +
      "\nUntrack each with `git rm --cached <file>`. A merge that reports one as deleted on one side: delete it, do not keep it.",
    );
    process.exit(1);
  }
}
