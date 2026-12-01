// The guard against tracked files that .gitignore ignores (#1624), tried in a repository of its own.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { trackedIgnored } from "./ignored-not-tracked.mjs";

test("a tracked file that .gitignore ignores is named until it is untracked", () => {
  const dir = mkdtempSync(join(tmpdir(), "ignored-"));
  // GIT_DIR and its like, as a Git hook sets them, would point these commands at another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const git = (...args) => execFileSync("git", args, { cwd: dir, env, stdio: "pipe" });
  const kept = { ...process.env };
  for (const k of Object.keys(process.env)) if (k.startsWith("GIT_")) delete process.env[k];
  try {
    git("init", "-q");
    writeFileSync(join(dir, ".gitignore"), "built.json\n");
    writeFileSync(join(dir, "built.json"), "{}");
    writeFileSync(join(dir, "source.md"), "text");
    git("add", ".gitignore", "source.md");
    assert.deepEqual(trackedIgnored(dir), []);
    git("add", "--force", "built.json");
    assert.deepEqual(trackedIgnored(dir), ["built.json"]);
    git("rm", "-q", "--cached", "built.json");
    assert.deepEqual(trackedIgnored(dir), []);
  } finally {
    Object.assign(process.env, kept);
    rmSync(dir, { recursive: true, force: true });
  }
});
