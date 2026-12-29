// The files a release attaches (spec 0015), written for real into an empty folder, as release.yml does.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

const workflow = readFileSync(join(root, ".github/workflows/release.yml"), "utf8");

test("every file release.yml attaches is written, with the release's version in it", () => {
  const out = mkdtempSync(join(tmpdir(), "ziffr-release-"));
  try {
    execFileSync(process.execPath, ["scripts/release-files.mjs", "9.8.7", out, join(out, "no-signers")], { cwd: root });
    // release.json and its signature are attached only for a signed release.
    const attached = [...workflow.matchAll(/\$RUNNER_TEMP\/files\/([\w.-]+)/g)].map((m) => m[1]).filter((f) => !f.startsWith("release.json"));
    assert.deepEqual(readdirSync(out).sort(), [...new Set(attached)].sort());
    const read = (file) => readFileSync(join(out, file), "utf8");
    for (const file of ["install.sh", "dev-stack.sh", "update.sh"]) assert.match(read(file), /^ZIFFR_VERSION=9\.8\.7$/m);
    for (const file of ["install.sh", "dev-stack.sh", "update.sh"]) assert.match(read(file), /^ZIFFR_RELEASE_KEY=""$/m);
    for (const file of ["compose.yml", "dev-stack.sh"]) assert.match(read(file), /ghcr\.io\/ziffr\/ziffr:9\.8\.7/);
    // The placeholder stays in the test for a source checkout: it is what tells a released copy from one.
    assert.match(read("dev-stack.sh"), /"\$ZIFFR_VERSION" != 0\.0\.0-dev/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("with a public key committed, the scripts carry it and release.json names what the signing job signs", () => {
  const out = mkdtempSync(join(tmpdir(), "ziffr-release-"));
  try {
    execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", join(out, "key")]);
    const key = readFileSync(join(out, "key.pub"), "utf8").split(" ").slice(0, 2).join(" ");
    writeFileSync(join(out, "signers"), `ziffr-release ${key}\n`);
    const files = join(out, "files");
    execFileSync(process.execPath, ["scripts/release-files.mjs", "9.8.7", files, join(out, "signers")], { cwd: root });
    const read = (file) => readFileSync(join(files, file), "utf8");
    for (const file of ["install.sh", "dev-stack.sh", "update.sh"]) assert.ok(read(file).includes(`\nZIFFR_RELEASE_KEY="${key}"\n`), file);
    const release = JSON.parse(read("release.json"));
    assert.equal(release.version, "9.8.7");
    assert.equal(release.commit, execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim());
    assert.deepEqual(Object.keys(release.files), readdirSync(files).filter((f) => f !== "release.json").sort());
    for (const [name, hash] of Object.entries(release.files)) assert.equal(hash, createHash("sha256").update(read(name)).digest("hex"), name);
    // The signing job checks these lines as they stand.
    assert.match(read("release.json"), /^ {2}"version": "9\.8\.7",$/m);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the signing job uses no action, downloads nothing and no job holds a key", () => {
  const job = workflow.match(/^  sign:\n[\s\S]*?(?=^  release:)/m)[0];
  assert.match(job, /environment: release-signing/);
  assert.match(job, /id-token: write/);
  assert.match(job, /audience=ziffr-signer/);
  assert.match(job, /\/v1\/sign\/release/);
  assert.doesNotMatch(job, /\buses:|\bwget\b|\bgh |\bnpm\b|\bnode\b|git clone/);
  assert.doesNotMatch(workflow, /SIGNING_KEY/);
});

test("the released compose.yml pins the image by digest, and update.sh still reads its version", () => {
  const dir = mkdtempSync(join(tmpdir(), "ziffr-pin-"));
  const digest = `sha256:${"a".repeat(64)}`;
  execFileSync(process.execPath, ["scripts/release-files.mjs", "9.8.7", dir, "none"], { env: { ...process.env, ZIFFR_IMAGE_DIGEST: digest } });
  const compose = join(dir, "compose.yml");
  assert.match(readFileSync(compose, "utf8"), new RegExp(`ZIFFR_IMAGE:-ghcr\\.io/ziffr/ziffr:9\\.8\\.7@${digest}\\}`));
  const script = readFileSync("docker/update.sh", "utf8");
  const read = (name) => execFileSync("sh", ["-c", `${script.match(new RegExp(`^${name}\\(\\).*$`, "m"))[0]}\n${name} "$1"`, "sh", compose], { encoding: "utf8" }).trim();
  assert.equal(read("file_version"), "9.8.7");
  assert.equal(read("file_image"), `ghcr.io/ziffr/ziffr:9.8.7@${digest}`);
  // What the update.sh of releases before the pin looks for.
  const before = execFileSync("sed", ["-n", "s|^ *image: *\\${ZIFFR_IMAGE:-ghcr\\.io/ziffr/ziffr:\\([0-9]*\\.[0-9]*\\.[0-9]*\\)}.*|\\1|p", compose], { encoding: "utf8" });
  assert.equal(before.trim(), "9.8.7");
  rmSync(dir, { recursive: true, force: true });
});

test("the files job signs with both the signer's address and the public key or neither, and fails with one", () => {
  const workflow = readFileSync(".github/workflows/release.yml", "utf8");
  const step = workflow.slice(workflow.indexOf("      - id: write\n"), workflow.indexOf("  # Its OIDC token is what"));
  const script = step.slice(step.indexOf("run: |\n") + "run: |\n".length).replace(/^ {10}/gm, "");
  const run = (signing, key) => {
    const dir = mkdtempSync(join(tmpdir(), "ziffr-files-job-"));
    mkdirSync(join(dir, "docker"));
    if (key) writeFileSync(join(dir, "docker/release-signers"), "key\n");
    // node is replaced: only which signers file the step hands on matters here.
    const r = spawnSync("bash", ["-ec", `node() { echo "signers=$4"; }\n${script}`], {
      cwd: dir, encoding: "utf8",
      env: { PATH: process.env.PATH, SIGNING: String(signing), RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, "out"), VERSION: "9.8.7" },
    });
    rmSync(dir, { recursive: true, force: true });
    return r;
  };
  assert.match(run(false, false).stdout, /signers=none/);
  assert.match(run(true, true).stdout, /signers=docker\/release-signers/);
  for (const r of [run(true, false), run(false, true)]) {
    assert.equal(r.status, 1);
    assert.match(r.stdout, /or neither/);
  }
});
