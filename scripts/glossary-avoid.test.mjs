// The Avoid-word warning (scripts/glossary-avoid.mjs): finds Avoid words of glossary terms in added text only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addedLines, findAvoid, mdText, parseAvoid, tsxTexts } from "./glossary-avoid.mjs";

const glossary = [
  "**Takeaway**:",
  "The one sentence a result says.",
  "_Avoid_: Answer, insight, verdict (in the UI), Summary of the whole page",
  "**Group**:",
  "People in a set.",
  "_Avoid_: Team, Group sum",
  "**Summary**:",
  "A short text.",
].join("\n");

test("Avoid lists become rows; prose, long phrases, ignored words and other terms' names are skipped", () => {
  const rows = parseAvoid(glossary, new Set(["team"]));
  assert.deepEqual(rows.map((r) => `${r.term}/${r.avoid}`), ["Takeaway/Answer", "Takeaway/insight", "Takeaway/verdict", "Group/Group sum"]);
});

test("whole word, any case, by term and word", () => {
  const rows = parseAvoid(glossary);
  const added = [{ file: "apps/web/src/a.tsx", line: 7, text: '<button>Remove this answer</button>' }, { file: "apps/web/src/a.tsx", line: 8, text: "<p>Answers are kept</p>" }];
  const hits = findAvoid(added, rows);
  assert.deepEqual(hits.map((h) => [h.file, h.line, h.term, h.avoid]), [["apps/web/src/a.tsx", 7, "Takeaway", "Answer"]]);
});

test("comments, imports, class names and test files are not text", () => {
  assert.deepEqual(tsxTexts("  // remove this answer from the list"), []);
  assert.deepEqual(tsxTexts('import { answer } from "./the answer";'), []);
  assert.deepEqual(tsxTexts('<div className="flex items-center gap-2">'), []);
  assert.deepEqual(tsxTexts('const t = "Remove this answer";'), ["Remove this answer"]);
  const rows = parseAvoid(glossary);
  assert.deepEqual(findAvoid([{ file: "apps/web/src/a.test.tsx", line: 1, text: "<p>Remove this answer</p>" }], rows), []);
});

test("Markdown: code spans, link targets and fenced blocks are not prose", () => {
  assert.equal(mdText("Use `answer` at [x](http://a/answer) now"), "Use   at [x] now");
  const diff = ["+++ b/docs/user-guide/a.md", "@@ -0,0 +4,3 @@", "+```", "+an answer in code", "+```"].join("\n");
  assert.deepEqual(addedLines(diff), []);
});

test("added lines carry their file and line number", () => {
  const diff = ["+++ b/apps/web/src/a.tsx", "@@ -1,0 +10,2 @@", "+<p>one</p>", "+<p>two</p>"].join("\n");
  assert.deepEqual(addedLines(diff).map((a) => a.line), [10, 11]);
});
