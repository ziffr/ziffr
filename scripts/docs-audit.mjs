#!/usr/bin/env node
// A cheap docs audit before a release (ticket #571, part 6): which user guide chapters describe screens that changed
// since the last release tag, and were not touched since. A person reads each listed chapter next to the release notes
// (`node scripts/next-release.mjs`) and fixes it or opens a ticket. Changes nothing. Needs the full git history.
import { execFileSync } from "node:child_process";
import { previousTag } from "./next-release.mjs";
import { noGuideReason } from "./guide-reason.mjs";
import { chaptersToUpdate, coveredChanges, readChapters } from "./guide-screens.mjs";

const since = previousTag();
const changed = execFileSync("git", ["diff", "--name-only", `${since}..HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
// chaptersToUpdate drops a chapter that changed too, which is what is wanted: those were kept up to date.
const stale = chaptersToUpdate(changed, readChapters("."));
console.log(`Docs audit since ${since}: ${stale.length} chapter(s) describe changed screens and did not change.\n`);
for (const s of stale) console.log(`- [ ] ${s.chapter}\n${s.files.map((f) => `      ${f}`).join("\n")}`);
if (stale.length) console.log("\nRead each chapter beside the release notes; fix it, or open a ticket for what is left.");

// Chapters that name the code they describe in a `covers:` line (concept chapters too): report one whose covered code or
// GLOSSARY terms changed since the chapter last changed. Not a failure: a person reads the chapter and decides.
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const lastChange = (file) => git("log", "-1", "--format=%H", "--", file).trim();
const drift = coveredChanges(
  readChapters("."),
  (file) => { const h = lastChange(file); return h ? git("diff", "--name-only", `${h}..HEAD`).split("\n").filter(Boolean) : []; },
  (file) => { const h = lastChange(file); return h ? git("diff", "-U0", `${h}..HEAD`, "--", "GLOSSARY.md") : ""; },
);
console.log(`\nChapters whose covered code or terms changed since the chapter last changed: ${drift.length}.`);
for (const d of drift) console.log(`- [ ] ${d.chapter}\n${[...d.files, ...d.terms.map((t) => `GLOSSARY term ${t}`)].slice(0, 12).map((f) => `      ${f}`).join("\n")}`);

// Pull requests that skipped the guide with the label no-guide-change, each with the one-line reason it had to give.
try {
  const prs = JSON.parse(execFileSync("gh", ["pr", "list", "--state", "merged", "--label", "no-guide-change", "--search", `merged:>=${git("log", "-1", "--format=%cs", since).trim()}`, "--json", "number,title,body", "--limit", "200"], { encoding: "utf8" }));
  console.log(`\nPull requests since ${since} that used no-guide-change: ${prs.length}.`);
  for (const p of prs) console.log(`- #${p.number} ${p.title}\n      ${noGuideReason(p.body) ?? "(no reason given)"}`);
} catch {
  console.log("\nPull requests that used no-guide-change: not listed (needs the gh tool signed in).");
}
