import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { inPart, OTHER_PART, PartChecker } from "../../packages/core/mutation-part-checker.mjs";
import { merge, PARTS, score, shards } from "./mutation-merge.mjs";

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

test("every mutant is tested by exactly one part", async () => {
  for (const parts of [2, 6, 7]) {
    for (let id = 0; id < 100; id++) {
      assert.equal(Array.from({ length: parts }, (_, i) => inPart(String(id), `${i + 1}/${parts}`)).filter(Boolean).length, 1);
    }
  }
  assert.throws(() => inPart("1", "0/2"));
  assert.throws(() => inPart("1", "3/2"));
  assert.throws(() => inPart("1", ""));
  process.env.MUTATION_PART = "2/2";
  assert.deepEqual(await new PartChecker().check([{ id: "0" }, { id: "1" }]), { 0: { status: "compileError", reason: OTHER_PART }, 1: { status: "passed" } });
  delete process.env.MUTATION_PART;
  for (const [module, parts] of Object.entries(PARTS)) assert.equal(shards([module]).length, parts);
});

/** A part's report of a file with mutants at three lines: it tested those of `mine`. */
const part = (statuses, mine) => {
  const made = report("src/a.ts", statuses, []);
  made.files["src/a.ts"].mutants = made.files["src/a.ts"].mutants.map((m, i) => ({
    ...m,
    location: { start: { line: i + 1, column: 0 } },
    ...(mine.includes(i) || m.status === "Ignored" ? {} : { status: "CompileError", statusReason: OTHER_PART }),
  }));
  return made;
};

test("the parts of a module are one file, and a mutant no part or two parts tested fails", () => {
  const all = ["Killed", "Survived", "Ignored"];
  const merged = merge([part(all, [0]), part(all, [1])]);
  assert.deepEqual(merged.files["src/a.ts"].mutants.map((m) => m.status), all);
  assert.throws(() => merge([part(all, [0]), part(all, [0])]), /same mutant|no job/);
  assert.throws(() => merge([part(all, [0]), part(all, [])]), /no job/);
  assert.throws(() => merge([part(all, [0, 1]), part(all, [1])]), /same mutant/);
  assert.throws(() => merge([part(all, [0]), part(["Killed", "Survived"], [1])]), /same mutants/);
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
      for (const { id, module, part: of } of all.filter((s) => s.id !== without)) {
        mkdirSync(join(from, `mutation-${id}`, "mutation"), { recursive: true });
        // The parts of a module each report all its mutants and have tested their own.
        const statuses = statusesOf(all.find((s) => s.module === module).id);
        const made = report(module, statuses, ["one"]);
        made.files[module].mutants = made.files[module].mutants.map((m, i) => ({
          ...m,
          location: { start: { line: i + 1, column: 0 } },
          ...(of && !inPart(m.id, of) ? { status: "CompileError", statusReason: OTHER_PART } : {}),
        }));
        const json = JSON.stringify(made);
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
    const split = all.find((s) => s.part);
    const half = run("half", () => ["Killed"], split.id);
    assert.equal(half.status, 1);
    assert.match(half.stderr, new RegExp(`No results for ${split.module.replace(".", "\\.")}\\.`));
    assert.equal(half.baseline, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
