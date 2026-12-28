// docker/dev-stack.sh itself (ticket #3821; GLOSSARY: Automation), run in a temporary folder with stand-ins for docker
// and curl.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(`./${file}`, import.meta.url));

// What the script asks docker for. The merge job is the real one; the key job only notes that it ran.
const DOCKER = `#!/bin/sh
case "$*" in
  info) ;;
  "run "*) cat > /dev/null; printf 'hash' ;;
  *"cat /app/docker/dev-stack.mjs") cat "$JOBS" ;;
  *"exec -T app node -e "*) shift 6; job=$1; shift; exec "$NODE" -e "$job" "$@" ;;
  *"exec -T automation node -e "*) cat > /dev/null; echo key >> "$LOG"; [ -z "\${BLOCK:-}" ] || mkdir -p "$BLOCK"; printf 'kkkkkkkkkkkkkkkkkkkkkkkk' ;;
esac
`;
const CURL = `#!/bin/sh
url=""; out=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift ;; http*) url=$1 ;; esac; shift; done
echo "curl $url" >> "$LOG"
case "$url" in */compose.yml) echo "    image: docker.n8n.io/n8nio/n8n:3.7.6" > "$out" ;; *) echo 'echo downloaded >> "$LOG"' > "$out" ;; esac
`;

function stack({ version = "0.0.0-dev" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ziffr-dev-stack-"));
  const [bin, src, dir, helper, log] = ["bin", "src", "dir", "helper", "log"].map((n) => join(root, n));
  mkdirSync(bin);
  mkdirSync(src);
  for (const [name, text] of [["docker", DOCKER], ["curl", CURL]]) writeFileSync(join(bin, name), text, { mode: 0o755 });
  writeFileSync(join(src, "dev-stack.sh"), readFileSync(here("dev-stack.sh"), "utf8").replace(/^ZIFFR_VERSION=\S+$/m, `ZIFFR_VERSION=${version}`));
  // The neighbours: a compose file and an installer of their own.
  copyFileSync(here("compose.yml"), join(src, "compose.yml"));
  writeFileSync(join(src, "install.sh"), 'echo neighbour >> "$LOG"\n');
  const run = (env = {}) => spawnSync("sh", [join(src, "dev-stack.sh")], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:/usr/bin:/bin`, HOME: root, NODE: process.execPath, LOG: log, JOBS: here("dev-stack.mjs"),
      ZIFFR_DIR: dir, ZIFFR_STACK_HELPER_HOME: helper, ZIFFR_NONINTERACTIVE: "1", ZIFFR_DEV_API_KEY: "yes",
      ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD: "Secret-password-1", ...env,
    },
  });
  const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
  return { dir, helper, run, logged, done: () => rmSync(root, { recursive: true, force: true }) };
}
const mode = (path) => statSync(path).mode & 0o777;

test("the folder and the settings file are the owner's alone, again on every start", () => {
  const s = stack();
  try {
    const settingsFile = join(s.dir, ".env");
    const first = s.run();
    assert.equal(first.status, 0, first.stderr);
    assert.equal(mode(s.dir), 0o700);
    assert.equal(mode(settingsFile), 0o600);
    chmodSync(s.dir, 0o755);
    chmodSync(settingsFile, 0o644);
    assert.equal(s.run().status, 0);
    assert.equal(mode(s.dir), 0o700);
    assert.equal(mode(settingsFile), 0o600);
  } finally {
    s.done();
  }
});

test("a source checkout uses the files beside it; a released copy downloads its own", () => {
  const source = stack();
  const released = stack({ version: "9.8.7" });
  try {
    assert.equal(source.run().status, 0);
    assert.match(source.logged(), /neighbour/);
    assert.doesNotMatch(source.logged(), /curl/);
    const r = released.run();
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(released.logged(), /neighbour/);
    assert.match(released.logged(), /curl \S+\/v9\.8\.7\/compose\.yml/);
    assert.match(released.logged(), /curl \S+\/v9\.8\.7\/install\.sh/);
    assert.match(released.logged(), /downloaded/);
  } finally {
    source.done();
    released.done();
  }
});

test("no key is made when the settings could not take it", () => {
  const s = stack();
  try {
    mkdirSync(s.helper);
    writeFileSync(join(s.helper, "settings.json"), "not JSON");
    const r = s.run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /No key was made/);
    assert.doesNotMatch(s.logged(), /^key$/m);
  } finally {
    s.done();
  }
});

test("a key that was made but not written is named, with where to delete it", () => {
  const s = stack();
  try {
    // The key stand-in makes a folder where the new settings file would go.
    const r = s.run({ BLOCK: join(s.helper, "settings.json.new") });
    assert.equal(r.status, 0, r.stderr);
    assert.match(s.logged(), /^key$/m);
    assert.match(r.stdout, /delete it at http:\/\/localhost:5778, Settings, n8n API/);
    assert.doesNotMatch(r.stdout + r.stderr, /kkkkkkkk/);
  } finally {
    s.done();
  }
});
