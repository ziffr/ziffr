// The check that no two migrations share a version: no duplicate passes, a duplicate fails naming both files, a badly named file fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve(import.meta.dirname, "migrations-unique-version.sh");

function run(files) {
  const repo = mkdtempSync(join(tmpdir(), "mig-"));
  mkdirSync(join(repo, "supabase/migrations"), { recursive: true });
  for (const f of files) writeFileSync(join(repo, "supabase/migrations", f), "select 1;\n");
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "-A"], { cwd: repo });
  const r = spawnSync("bash", [script], { cwd: repo, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("unique versions pass", () => {
  const r = run(["20270101000000_first.sql", "20270102000000_second.sql"]);
  assert.equal(r.code, 0, r.out);
});

test("a shared version fails and names both files", () => {
  const r = run(["20270102000000_second.sql", "20270102000000_third.sql", "20270103000000_fourth.sql"]);
  assert.equal(r.code, 1);
  assert.match(r.out, /20270102000000_second\.sql/);
  assert.match(r.out, /20270102000000_third\.sql/);
  assert.doesNotMatch(r.out, /20270103000000_fourth/);
});

test("a badly named file fails", () => {
  for (const name of ["2027041_short.sql", "add_things.sql", "20270416100000.sql"]) {
    const r = run([name]);
    assert.equal(r.code, 1, name);
    assert.ok(r.out.includes(name), r.out);
  }
});
