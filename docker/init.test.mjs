// The settings docker/init.mjs writes for each service (spec 0015): the files the services of a self-hosted
// Installation read. The script runs as it is, on a folder of its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Only the image's init service runs as root; here the change of owner is left out.
const noChown = "data:text/javascript,import fs from 'node:fs'; import m from 'node:module'; fs.chownSync = () => {}; m.syncBuiltinESMExports();";

function migrateSettings(env) {
  const dir = mkdtempSync(join(tmpdir(), "ziffr-init-"));
  try {
    const run = spawnSync(process.execPath, ["--import", noChown, fileURLToPath(new URL("./init.mjs", import.meta.url))], { env: { PATH: process.env.PATH, ZIFFR_KEYS_DIR: dir, ...env }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return readFileSync(join(dir, "migrate.env"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the job that fills the demo is told where nothing may fill it", () => {
  const settings = migrateSettings({ ZIFFR_DEMO: "0", ZIFFR_SHOWCASE_ONLY: "1" });
  assert.match(settings, /export ZIFFR_SHOWCASE_ONLY=.?1/);
  assert.match(settings, /export ZIFFR_DEMO=.?0/);
  assert.doesNotMatch(migrateSettings({ ZIFFR_DEMO: "0" }), /ZIFFR_SHOWCASE_ONLY/);
});
