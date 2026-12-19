// The release-note check ignores tests, docs and comment-only changes but stays strict for the rest.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ignoredByPath, needingReleaseNote, onlyComments } from "./release-note-files.mjs";

test("paths that need no release note", () => {
  for (const f of ["packages/core/src/api-workflow-run.db.test.ts", "apps/web/src/x.test.tsx", "scripts/a.test.mjs", "apps/web/e2e/a.ts", "apps/web/phone/view-link.spec.ts",
    "packages/core/__tests__/a.ts", "packages/core/test/fixtures/a.json", "docs/specs/0001.md", "AGENTS.md", ".github/workflows/ci.yml", "ee/ask-ziffr/src/evals-dialog.ts", "ee/ask-ziffr/src/evals-dialog-run.ts"]) assert.ok(ignoredByPath(f), f);
});

test("paths that still need one", () => {
  for (const f of ["packages/core/src/metrics.ts", "packages/sdk/README.md", "apps/web/src/app/page.tsx", "supabase/migrations/1.sql", "ee/ask-ziffr/src/loop.ts", "package.json", "pnpm-lock.yaml"]) assert.ok(!ignoredByPath(f), f);
});

test("comment-only diffs", () => {
  assert.ok(onlyComments("a.ts", "@@\n-// old\n+// new\n+\n+ * more"));
  assert.ok(!onlyComments("a.ts", "@@\n-// old\n+const x = 1;"));
  assert.ok(!onlyComments("a.json", "@@\n+// x"));
  assert.ok(!onlyComments("a.ts", ""));
});

test("only real changes are listed", () => {
  const diffs = { "a.ts": "+// c", "b.ts": "+let x = 1;", "c.test.ts": "+let y" };
  assert.deepEqual(needingReleaseNote(Object.keys(diffs), (f) => diffs[f]), ["b.ts"]);
});

test("the lockfile needs no note only when every other changed file is exempt too", () => {
  const diffs = { "pnpm-lock.yaml": "+x", "apps/agent/src/a.ts": "+let a = 1;", "packages/core/src/b.ts": "+let b = 1;", "docs/a.md": "+x" };
  const need = (files) => needingReleaseNote(files, (f) => diffs[f]);
  assert.deepEqual(need(["pnpm-lock.yaml", "apps/agent/src/a.ts", "docs/a.md"]), []);
  assert.deepEqual(need(["pnpm-lock.yaml"]), []);
  assert.deepEqual(need(["pnpm-lock.yaml", "apps/agent/src/a.ts", "packages/core/src/b.ts"]), ["pnpm-lock.yaml", "packages/core/src/b.ts"]);
});
