import assert from "node:assert/strict";
import { test } from "node:test";
import { refused } from "./docs-only-changes.mjs";

const raw = (...changes) => changes.map(([mode, path]) => `:100644 ${mode} aaaaaaa bbbbbbb M\0${path}\0`).join("");

test("documentation text, pictures and deletions pass", () => {
  assert.deepEqual(refused(raw(["100644", "docs/user-guide/01-start.md"], ["100644", "docs/brand/mark.png"], ["000000", "docs/guides/old.md"], ["100644", "README.md"], ["100644", "packages/sdk/README.md"])), []);
});

test("code, scripts, workflows, links and executables are refused", () => {
  const changes = [["100644", "apps/docs/scripts/sync.mjs"], ["100644", "docs/automations/flow.mjs"], ["100644", ".github/workflows/docs.yml"], ["100644", "packages/sdk/src/index.ts"], ["120000", "docs/guides/link.md"], ["100755", "docs/guides/run.md"]];
  assert.deepEqual(refused(raw(...changes)), changes.map(([, path]) => path));
});

test("nothing changed passes", () => {
  assert.deepEqual(refused(""), []);
});
