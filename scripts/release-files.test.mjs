// The files a release attaches (spec 0015), written for real into an empty folder, as release.yml does.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("every file release.yml attaches is written, with the release's version in it", () => {
  const out = mkdtempSync(join(tmpdir(), "ziffr-release-"));
  try {
    execFileSync(process.execPath, ["scripts/release-files.mjs", "9.8.7", out], { cwd: root });
    const workflow = readFileSync(join(root, ".github/workflows/release.yml"), "utf8");
    const attached = [...workflow.matchAll(/\$RUNNER_TEMP\/files\/([\w.-]+)/g)].map((m) => m[1]);
    assert.deepEqual(readdirSync(out).sort(), [...new Set(attached)].sort());
    const read = (file) => readFileSync(join(out, file), "utf8");
    for (const file of ["install.sh", "dev-stack.sh", "update.sh"]) assert.match(read(file), /^ZIFFR_VERSION=9\.8\.7$/m);
    for (const file of ["compose.yml", "dev-stack.sh"]) assert.match(read(file), /ghcr\.io\/ziffr\/ziffr:9\.8\.7/);
    // The placeholder stays in the test for a source checkout: it is what tells a released copy from one.
    assert.match(read("dev-stack.sh"), /"\$ZIFFR_VERSION" != 0\.0\.0-dev/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
