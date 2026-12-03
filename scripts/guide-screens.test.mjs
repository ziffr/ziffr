// The user guide describes every screen (docs/user-guide/README.md): runs with `pnpm test`, so a new page without a
// chapter, or a chapter naming files that are gone, fails like any other test.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { badAllow, labelsOf, missingLabels } from "./guide-labels.mjs";
import { noGuideReason } from "./guide-reason.mjs";
import { badNotScreens, chaptersToUpdate, commentOnlyDiff, coveredChanges, coversOf, globToRegExp, readChapters, screensOf, staleScreens, uncoveredPages } from "./guide-screens.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("path patterns", () => {
  assert.ok(globToRegExp("apps/web/src/app/metrics/**").test("apps/web/src/app/metrics/[slug]/page.tsx"));
  assert.ok(globToRegExp("apps/web/src/components/dashboard-*.tsx").test("apps/web/src/components/dashboard-view.tsx"));
  assert.ok(!globToRegExp("apps/web/src/components/dashboard-*.tsx").test("apps/web/src/components/x/dashboard-view.tsx"));
  assert.ok(!globToRegExp("apps/web/src/app/metrics/**").test("apps/web/src/app/metrics-actions.ts"));
});

test("a chapter's screens line", () => {
  assert.deepEqual(screensOf("<!-- part: x -->\n<!-- screens: a/**, b.tsx,\n  c/*.tsx -->\n# T"), ["a/**", "b.tsx", "c/*.tsx"]);
  assert.deepEqual(screensOf("# No screens"), []);
});

test("a changed screen asks for its chapter, unless the chapter changed too", () => {
  const chapters = [{ file: "docs/user-guide/10-metrics.md", screens: ["apps/web/src/app/metrics/**"] }];
  assert.deepEqual(chaptersToUpdate(["apps/web/src/app/metrics/page.tsx"], chapters),
    [{ chapter: "docs/user-guide/10-metrics.md", files: ["apps/web/src/app/metrics/page.tsx"] }]);
  assert.deepEqual(chaptersToUpdate(["apps/web/src/app/metrics/page.tsx", "docs/user-guide/10-metrics.md"], chapters), []);
  assert.deepEqual(chaptersToUpdate(["apps/web/src/app/metrics/page.test.tsx"], chapters), []);
});

test("every page of the app is described in the user guide", () => {
  const missing = uncoveredPages(root);
  assert.deepEqual(missing, [], `No chapter of docs/user-guide names these pages in its "<!-- screens: … -->" line:\n${missing.join("\n")}\nDescribe them in a chapter, or list them with a kind and reason in scripts/guide-not-screens.json.`);
});

test("the list of pages that are no screen is in order", () => {
  const bad = badNotScreens(root);
  assert.deepEqual(bad, [], `scripts/guide-not-screens.json:\n${bad.join("\n")}`);
});

test("every path a chapter names still exists", () => {
  const stale = staleScreens(root);
  assert.deepEqual(stale, [], `These paths in the guide's "<!-- screens: … -->" lines match no file:\n${stale.join("\n")}`);
});

test("chapters exist", () => {
  assert.ok(readChapters(root).some((c) => c.screens.length), "No chapter names any screens.");
});

test("every chapter says what it covers, and what it names exists", () => {
  const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n");
  const glossary = readFileSync(`${root}/GLOSSARY.md`, "utf8");
  const problems = readChapters(root).flatMap((c) => [
    ...(c.covers.paths.length ? [] : [`${c.file}: no "<!-- covers: … -->" line`]),
    ...c.covers.paths.filter((g) => !files.some((f) => globToRegExp(g).test(f))).map((g) => `${c.file}: ${g} matches no file`),
    ...c.covers.terms.filter((t) => !glossary.includes(`\n**${t}**`)).map((t) => `${c.file}: "${t}" is no GLOSSARY term`),
  ]);
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("covers lines", () => {
  assert.deepEqual(coversOf("<!-- covers: a/**, b.ts; terms: Metric, Pack -->"), { paths: ["a/**", "b.ts"], terms: ["Metric", "Pack"] });
  assert.deepEqual(coversOf("# T"), { paths: [], terms: [] });
  const chapters = [{ file: "c.md", covers: { paths: ["a/**"], terms: ["Metric"] } }];
  const got = coveredChanges(chapters, () => ["a/x.ts", "a/x.test.ts", "b.ts"], () => "+ **Metric**: new words");
  assert.deepEqual(got, [{ chapter: "c.md", files: ["a/x.ts"], terms: ["Metric"] }]);
  assert.deepEqual(coveredChanges(chapters, () => [], () => ""), []);
});

test("the labels a chapter names are in the app", () => {
  const missing = missingLabels(root);
  assert.deepEqual(missing, [], `Labels the guide names that are in no string of the app:\n${missing.join("\n")}\nFix the chapter, or list a label that is built from parts, with a reason, in scripts/guide-labels-allow.json.`);
  assert.deepEqual(badAllow(root), []);
});

test("label extraction is conservative", () => {
  const md = "<!-- x -->\nChoose **Save draft** or the \"Settings\" tab. `**code**`\n\n**Lead-in.** A sentence with **Open → Share** in it.\n- **List term**: text\n| **Cell** | x |";
  assert.deepEqual(labelsOf(md).sort(), ["Open", "Save draft", "Settings", "Share"]);
});

test("no-guide-change reason is found anywhere, in any case, with 2 words", () => {
  assert.equal(noGuideReason("Refactor.\n\nNo guide change: only moves code between files"), "only moves code between files");
  assert.equal(noGuideReason("- no guide change: spec only"), "spec only");
  assert.equal(noGuideReason("Done. > NO-GUIDE-CHANGE: tooling here"), "tooling here");
  assert.equal(noGuideReason("x", ["fix\n\nNo guide change: behind the scenes"]), "behind the scenes");
  assert.equal(noGuideReason("No guide change: one"), null);
  assert.equal(noGuideReason("No guide change:"), null);
  assert.equal(noGuideReason(null, undefined, "nothing"), null);
});

test("tests, generated files and comment-only changes ask for no chapter", () => {
  const chapters = [{ file: "docs/user-guide/10-metrics.md", screens: ["apps/web/src/app/metrics/**"] }];
  assert.deepEqual(chaptersToUpdate(["apps/web/src/app/metrics/generated/x.ts", "apps/web/src/app/metrics/a.spec.ts", "apps/web/src/app/metrics/b.gen.ts"], chapters), []);
  assert.deepEqual(chaptersToUpdate(["apps/web/src/app/metrics/page.tsx"], chapters, () => true), []);
  assert.ok(commentOnlyDiff("--- a\n+++ b\n@@ -1 +1 @@\n-// old\n+// new why\n+"));
  assert.ok(!commentOnlyDiff("@@ -1 +1 @@\n-const a = 1;\n+const a = 2;"));
});
