#!/usr/bin/env node
// The Docker files a release attaches (spec 0015, ADR 0014): docker/compose.yml, docker/install.sh, docker/dev-stack.sh, docker/update.sh and docker/restore.sh with the
// release's version written in, so `releases/latest/download/compose.yml` starts exactly that image. restore.sh names no version and is attached as it is, so an operator restores with
// the script of the release they run, not whatever main holds now. The copies on
// main name a placeholder and are never changed by a release.
// With ZIFFR_IMAGE_DIGEST set, compose.yml pins the image to that digest.
// Once docker/release-signers holds the public key, the scripts carry that key and check what
// they download, and release.json names each file's SHA-256 for release.yml to sign.
// Usage: node scripts/release-files.mjs 0.12.0 <folder> [signers file]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pinImage, releaseKey, setDockerVersion, setReleaseKey } from "./release-lib.mjs";

const [version, out, signers = "docker/release-signers"] = process.argv.slice(2);
if (!out) throw new Error("Give the version and the folder to write to.");
mkdirSync(out, { recursive: true });
const key = existsSync(signers) ? releaseKey(readFileSync(signers, "utf8")) : "";
for (const file of ["docker/compose.yml", "docker/install.sh", "docker/dev-stack.sh", "docker/update.sh"]) {
  let text = setDockerVersion(readFileSync(file, "utf8"), version);
  const digest = process.env.ZIFFR_IMAGE_DIGEST;
  if (digest && file.endsWith("compose.yml")) text = pinImage(text, version, digest);
  if (key && file.endsWith(".sh")) text = setReleaseKey(text, key);
  writeFileSync(join(out, basename(file)), text, { mode: 0o644 });
}
writeFileSync(join(out, "restore.sh"), readFileSync("docker/restore.sh"), { mode: 0o644 });
if (key) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const names = ["compose.yml", "dev-stack.sh", "install.sh", "restore.sh", "update.sh"];
  const files = Object.fromEntries(names.map((name) => [name, createHash("sha256").update(readFileSync(join(out, name))).digest("hex")]));
  // One value on each line: the shell scripts read it without a JSON tool.
  writeFileSync(join(out, "release.json"), `${JSON.stringify({ version, commit, files }, null, 2)}\n`, { mode: 0o644 });
}
