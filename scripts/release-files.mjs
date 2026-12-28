#!/usr/bin/env node
// The Docker files a release attaches (spec 0015, ADR 0014): docker/compose.yml, docker/install.sh, docker/dev-stack.sh, docker/update.sh and docker/restore.sh with the
// release's version written in, so `releases/latest/download/compose.yml` starts exactly that image. restore.sh names no version and is attached as it is, so an operator restores with
// the script of the release they run, not whatever main holds now. The copies on
// main name a placeholder and are never changed by a release. Usage: node scripts/release-files.mjs 0.12.0 <folder>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setDockerVersion } from "./release-lib.mjs";

const [version, out] = process.argv.slice(2);
if (!out) throw new Error("Give the version and the folder to write to.");
mkdirSync(out, { recursive: true });
for (const file of ["docker/compose.yml", "docker/install.sh", "docker/dev-stack.sh", "docker/update.sh"]) {
  writeFileSync(join(out, basename(file)), setDockerVersion(readFileSync(file, "utf8"), version), { mode: 0o644 });
}
writeFileSync(join(out, "restore.sh"), readFileSync("docker/restore.sh"), { mode: 0o644 });
