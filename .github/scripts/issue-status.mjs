// Keeps the status of GitHub issues honest, so "open" means open:
//  - a parent issue whose sub-issues are all closed gets the label `check-and-close` (flagged, not closed: a parent's text can
//    hold work that no sub-issue covers);
//  - an issue labelled `blocked` loses the label once every issue it depends on (GitHub's "blocked by" links) is closed;
//  - the weekly run lists, in one report issue, what a person has to look at.
// Usage: node .github/scripts/issue-status.mjs [--report] [--dry-run]   (needs `gh` signed in; repository from GH_REPO)
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const FLAG = "check-and-close";
export const REPORT_TITLE = "Issue status: what needs a look";

/** What to change and what to report, from the open issues and the titles of merged pull requests. */
export function plan(issues, mergedPulls) {
  const has = (issue, label) => issue.labels.includes(label);
  const done = (issue) => issue.subIssues.total > 0 && issue.subIssues.completed === issue.subIssues.total;
  const open = new Set(issues.map((issue) => issue.number));

  const named = new Map();
  for (const pull of mergedPulls) {
    for (const [, number] of pull.title.matchAll(/#(\d+)\b/g)) {
      if (!open.has(Number(number))) continue;
      named.set(Number(number), [...(named.get(Number(number)) ?? []), pull.number]);
    }
  }

  return {
    flag: issues.filter((i) => done(i) && !has(i, FLAG)).map((i) => i.number),
    // A sub-issue added or reopened after the flag takes it off again.
    unflag: issues.filter((i) => has(i, FLAG) && !done(i)).map((i) => i.number),
    // Only issues with real links: a `blocked` label without one may be waiting for a person.
    unblock: issues.filter((i) => has(i, "blocked") && i.blockedBy.total > 0 && i.blockedBy.open === 0).map((i) => i.number),
    report: {
      finished: issues.filter(done).map((i) => i.number),
      named: [...named].map(([number, pulls]) => ({ number, pulls })).sort((a, b) => a.number - b.number),
      unlinked: issues.filter((i) => has(i, "blocked") && i.blockedBy.total === 0).map((i) => i.number),
    },
  };
}

/** The report issue's text. */
export function reportBody({ finished, named, unlinked }) {
  const section = (title, lines) => [`## ${title} (${lines.length})`, "", ...(lines.length ? lines : ["Nothing."]), ""];
  return [
    "Written every week by `.github/workflows/issue-status.yml`; edits are overwritten.",
    "",
    ...section("All sub-issues closed: check for leftovers, then close", finished.map((n) => `- #${n}`)),
    ...section(
      "Named in the title of a merged pull request, still open",
      named.map(({ number, pulls }) => `- #${number} (merged: ${pulls.map((p) => `#${p}`).join(", ")})`),
    ),
    ...section("Labelled `blocked` without a \"blocked by\" link: add the link, or say what it waits for", unlinked.map((n) => `- #${n}`)),
  ].join("\n");
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

function openIssues(repo) {
  const [owner, name] = repo.split("/");
  const query = `query($owner:String!,$name:String!,$endCursor:String){repository(owner:$owner,name:$name){
    issues(states:OPEN,first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{number title
      labels(first:20){nodes{name}} subIssuesSummary{total completed} issueDependenciesSummary{blockedBy totalBlockedBy}}}}}`;
  const out = gh("api", "graphql", "--paginate", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`,
    "--jq", ".data.repository.issues.nodes[]");
  return out.split("\n").filter(Boolean).map((line) => {
    const node = JSON.parse(line);
    return {
      number: node.number,
      title: node.title,
      labels: node.labels.nodes.map((l) => l.name),
      subIssues: node.subIssuesSummary,
      blockedBy: { open: node.issueDependenciesSummary.blockedBy, total: node.issueDependenciesSummary.totalBlockedBy },
    };
  });
}

function main(argv) {
  const dry = argv.includes("--dry-run");
  const repo = process.env.GH_REPO ?? JSON.parse(gh("repo", "view", "--json", "nameWithOwner")).nameWithOwner;
  const issues = openIssues(repo).filter((i) => i.title !== REPORT_TITLE);
  const merged = JSON.parse(gh("pr", "list", "--repo", repo, "--state", "merged", "--limit", "1500", "--json", "number,title"));
  const todo = plan(issues, merged);
  const run = (...args) => (dry ? console.log("would run: gh", args.join(" ").split("\n")[0]) : gh(...args));

  if (todo.flag.length) {
    run("label", "create", FLAG, "--repo", repo, "--force", "--color", "FBCA04", "--description", "All sub-issues closed");
  }
  for (const n of todo.flag) run("issue", "edit", `${n}`, "--repo", repo, "--add-label", FLAG);
  for (const n of todo.unflag) run("issue", "edit", `${n}`, "--repo", repo, "--remove-label", FLAG);
  for (const n of todo.unblock) run("issue", "edit", `${n}`, "--repo", repo, "--remove-label", "blocked");

  if (argv.includes("--report")) {
    const body = reportBody(todo.report);
    if (dry) return console.log(body);
    const found = JSON.parse(gh("issue", "list", "--repo", repo, "--state", "open", "--search", `in:title "${REPORT_TITLE}"`, "--json", "number,title"))
      .find((i) => i.title === REPORT_TITLE);
    if (found) run("issue", "edit", `${found.number}`, "--repo", repo, "--body", body);
    else run("issue", "create", "--repo", repo, "--title", REPORT_TITLE, "--body", body);
  }
  console.log(`flagged ${todo.flag.length}, unflagged ${todo.unflag.length}, unblocked ${todo.unblock.length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
