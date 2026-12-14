import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { merge, score, shards } from "./mutation-merge.mjs";

const script = fileURLToPath(new URL("mutation-merge.mjs", import.meta.url));
const place = { start: { line: 1, column: 0 } };
const report = (path, statuses, tests) => ({
  schemaVersion: "1.0",
  files: { [path]: { language: "typescript", source: "", mutants: statuses.map((status, i) => ({ id: String(i), status, coveredBy: tests.map((_, t) => String(t)) })) } },
  testFiles: { "src/a.test.ts": { source: "", tests: tests.map((name, t) => ({ id: String(t), name, location: place })) } },
});

test("tests shared by jobs are one test, and mutants keep naming the right ones", () => {
  const merged = merge([report("src/a.ts", ["Killed"], ["one", "two"]), report("src/b.ts", ["Survived"], ["two", "three"])]);
  const names = new Map(merged.testFiles["src/a.test.ts"].tests.map((t) => [t.id, t.name]));
  assert.equal(names.size, 3);
  assert.deepEqual(merged.files["src/b.ts"].mutants[0].coveredBy.map((id) => names.get(id)), ["two", "three"]);
  assert.notEqual(merged.files["src/a.ts"].mutants[0].id, merged.files["src/b.ts"].mutants[0].id);
});

test("the score counts as Stryker's does", () => {
  assert.equal(score(report("src/a.ts", ["Killed", "Timeout", "Survived", "NoCoverage", "Ignored", "CompileError"], [])), 50);
});

test("the night fails below the pass mark and when a module has no results", () => {
  const modules = JSON.parse(readFileSync(new URL("../../packages/core/calculation-modules.json", import.meta.url), "utf8"));
  const all = shards(modules);
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [script, "--list"], { encoding: "utf8" })), all);
  const dir = mkdtempSync(join(tmpdir(), "mutation-merge-"));
  try {
    const run = (name, statusesOf, without) => {
      const from = join(dir, name);
      for (const { id, module } of all.filter((s) => s.id !== without)) {
        mkdirSync(join(from, `mutation-${id}`, "mutation"), { recursive: true });
        const json = JSON.stringify(report(module, statusesOf(id), ["one"]));
        writeFileSync(join(from, `mutation-${id}`, "mutation", "mutation.json"), json);
        writeFileSync(join(from, `mutation-${id}`, "stryker-incremental.json"), json);
      }
      const out = join(from, "out");
      const { status, stderr } = spawnSync(process.execPath, [script, from, out], { encoding: "utf8" });
      return { status, stderr, baseline: existsSync(join(out, "stryker-incremental.json")) };
    };
    // One module far below the pass mark does not fail the night while all together reach it.
    assert.deepEqual(run("good", (id) => (id === 0 ? ["Survived"] : Array(5).fill("Killed"))), { status: 0, stderr: "", baseline: true });
    const low = run("low", () => [...Array(9).fill("Killed"), "Survived"]);
    assert.equal(low.status, 1);
    assert.match(low.stderr, /90\.00 %, below 95 %/);
    const gap = run("gap", () => ["Killed"], 3);
    assert.equal(gap.status, 1);
    assert.match(gap.stderr, /No results for/);
    assert.equal(gap.baseline, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
