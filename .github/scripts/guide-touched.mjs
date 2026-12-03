// A pull request that changes a screen must also change the user guide's chapter that describes it
// (docs/user-guide/README.md), so the guide never tells people about options that moved or are gone. Which files a
// chapter describes is in its "<!-- screens: … -->" line. A change that alters nothing people see, such as a
// refactoring, says so with a line "No guide change: <reason>" in the pull request description or a commit message
// (the label is optional). Locally, `pnpm precheck` checks the commit messages of origin/main..HEAD.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { noGuideReason } from "../../scripts/guide-reason.mjs";
import { chaptersToUpdate, commentOnlyDiff, readChapters } from "../../scripts/guide-screens.mjs";

const base = `origin/${process.env.GITHUB_BASE_REF || "main"}`;
let labels = [];
let body = "";
try {
  const pr = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8")).pull_request;
  labels = (pr?.labels ?? []).map((l) => l.name);
  body = pr?.body ?? "";
  // The labels as they are now, not as they were when the run started: a re-run keeps its first event, so a label
  // added since would not count (the release-note check reads them the same way).
  if (pr?.number && process.env.GH_TOKEN) {
    const now = execFileSync("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/issues/${pr.number}/labels`, "--jq", ".[].name"], { encoding: "utf8" });
    labels = now.split("\n").filter(Boolean);
    body = execFileSync("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/pulls/${pr.number}`, "--jq", ".body // \"\""], { encoding: "utf8" });
  }
} catch {
  // Locally there is no pull request, so no label; if GitHub cannot be asked, the event's labels count.
}
const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
const commits = (() => { try { return execFileSync("git", ["log", `${base}..HEAD`, "--format=%B"], { encoding: "utf8" }); } catch { return ""; } })();
const reason = noGuideReason(body, commits);
const commentOnly = (f) => { try { return commentOnlyDiff(execFileSync("git", ["diff", "-U0", `${base}...HEAD`, "--", f], { encoding: "utf8" })); } catch { return false; } };
const missing = chaptersToUpdate(changed, readChapters("."), commentOnly);
if (!missing.length) {
  console.log("No screen changed without its user guide chapter.");
  process.exit(0);
}
if (reason) {
  console.log(`No guide change: ${reason}`);
  process.exit(0);
}
const files = missing.flatMap((m) => m.files.map((f) => `  ${f} (chapter ${m.chapter})`));
console.log(`These changed files are described by a user guide chapter:\n${files.join("\n")}`);
if (labels.includes("no-guide-change")) console.log("The label no-guide-change alone is not enough.");
console.log(`Fix: update ${[...new Set(missing.map((m) => m.chapter))].join(", ")}, or add the line "No guide change: <why nothing people see changed>" (2 words or more) to a commit message (git commit --allow-empty -m "No guide change: <why>") or to the pull request description; editing the description does not re-run CI, so push a commit.`);
process.exit(1);
