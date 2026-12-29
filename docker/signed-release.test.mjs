// The check of a signed release in install.sh, dev-stack.sh and update.sh: the same functions, run by sh against a
// release made here and signed with a throwaway key.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const work = mkdtempSync(join(tmpdir(), "ziffr-signed-"));
after(() => rmSync(work, { recursive: true, force: true }));
const functions = (file) =>
  readFileSync(new URL(file, import.meta.url), "utf8").match(/^# --- Signed releases [\s\S]*?^checked\(\) \{[\s\S]*?^\}\n/m)[0];

const newKey = (name) => {
  execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", join(work, name)]);
  return readFileSync(join(work, `${name}.pub`), "utf8").split(" ").slice(0, 2).join(" ");
};
const key = newKey("key");
newKey("stranger");

/** Runs both checks on a release of version 9.8.7 holding compose.yml, as published or changed. */
function check({ signer = "key", signedVersion = "9.8.7", served = "compose\n", publicKey = key, unsigned = false, env = {} } = {}) {
  const release = mkdtempSync(join(work, "release-"));
  const json = `${JSON.stringify({ version: signedVersion, commit: "c".repeat(40), files: { "compose.yml": createHash("sha256").update("compose\n").digest("hex") } }, null, 2)}\n`;
  writeFileSync(join(release, "release.json"), json);
  if (!unsigned) execFileSync("ssh-keygen", ["-q", "-Y", "sign", "-f", join(work, signer), "-n", "ziffr-release", join(release, "release.json")]);
  writeFileSync(join(release, "compose.yml"), served);
  const into = join(release, "into");
  mkdirSync(into);
  const script = `set -eu\nZIFFR_RELEASE_KEY="${publicKey}"\n${functions("install.sh")}signed_release "file://$1" "$2" 9.8.7 || exit 2\nchecked "$2" compose.yml "$1/compose.yml" || exit 3\n`;
  return spawnSync("sh", ["-c", script, "sh", release, into], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
}

test("takes only what the release key signed for this version, and fails closed", () => {
  assert.equal(check().status, 0);
  assert.equal(check({ signer: "stranger" }).status, 2);
  assert.equal(check({ signedVersion: "9.8.6" }).status, 2);
  assert.equal(check({ unsigned: true }).status, 2);
  assert.equal(check({ served: "changed\n" }).status, 3);
});

test("skips without a key, and says so when told to skip", () => {
  assert.equal(check({ publicKey: "", unsigned: true, served: "changed\n" }).status, 0);
  const skipped = check({ unsigned: true, env: { ZIFFR_SKIP_VERIFY: "1" } });
  assert.equal(skipped.status, 0);
  assert.match(skipped.stderr, /not checked/);
});

test("the three scripts carry the same check", () => {
  for (const file of ["dev-stack.sh", "update.sh"]) assert.equal(functions(file), functions("install.sh"), file);
});
