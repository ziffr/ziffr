// docker/dev-stack.sh itself (ticket #3821; GLOSSARY: Automation), run in a temporary folder with stand-ins for docker
// and curl.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(`./${file}`, import.meta.url));

// What the script asks docker for. The merge job is the real one; the key job only notes that it ran.
const DOCKER = `#!/bin/sh
case "$*" in
  info) ;;
  "volume "*) [ -n "\${VOLUMES:-}" ] ;;
  *"exec -T app tar "*) ;;
  *"exec -T automation sh -c rm "*) tar -tf - >> "$LOG" 2> /dev/null || true ;;
  *"exec -T automation sh -c . "*) while [ "$1" != flows ]; do shift; done; echo "flows $3 $4" >> "$LOG" ;;
  "run "*) cat > /dev/null; printf 'hash' ;;
  *"cat /app/docker/dev-stack.mjs") cat "$JOBS" ;;
  *"exec -T app node -e "*) shift 6; job=$1; shift; exec "$NODE" -e "$job" "$@" ;;
  *" check http://127.0.0.1:5678") printf 'checked %s\\n' "$(cat)" >> "$LOG"; printf '%s' "\${DEAD:-}" ;;
  *"exec -T automation node -e "*) for days; do :; done; echo "days $days" >> "$LOG"; cat > /dev/null; echo key >> "$LOG"; [ -z "\${BLOCK:-}" ] || mkdir -p "$BLOCK"; printf 'kkkkkkkkkkkkkkkkkkkkkkkk' ;;
esac
`;
const CURL = `#!/bin/sh
url=""; out=""
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift ;; http*) url=$1 ;; esac; shift; done
case "$url" in http://127.0.0.1:*) case " \${BUSY:-} " in *" \${url##*:} "*) exit 0 ;; *) exit 7 ;; esac ;; esac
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
  const run = (env = {}, args = []) => spawnSync("sh", [join(src, "dev-stack.sh"), ...args], {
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

test("a key that n8n turns away is replaced on the next run, a working one is kept", () => {
  const s = stack();
  const keys = () => s.logged().split("\n").filter((l) => l === "key").length;
  try {
    const first = s.run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(s.logged(), /^days 90$/m);
    assert.equal(s.run().status, 0);
    assert.equal(keys(), 1);
    const skipped = s.run({ DEAD: "dead", ZIFFR_DEV_API_KEY: "" });
    assert.match(skipped.stdout, /has ended or was deleted[\s\S]*No key made/);
    assert.equal(keys(), 1);
    const again = s.run({ DEAD: "dead", ZIFFR_DEV_API_KEY_DAYS: "never" });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(keys(), 2);
    assert.match(s.logged(), /^days never$/m);
    assert.match(s.run({ ZIFFR_DEV_API_KEY_DAYS: "7" }).stderr, /30, 90, 365 or never/);
  } finally {
    s.done();
  }
});

test("only this stack's own dev target counts as its key, and only the key goes to Automation", () => {
  const s = stack();
  try {
    mkdirSync(s.helper);
    const file = join(s.helper, "settings.json");
    // Another n8n's "dev", and this stack's address under another name: neither is this stack's key.
    const foreign = JSON.stringify({ targets: { dev: { n8nUrl: "https://n8n.example.com", n8nApiKey: "FOREIGN" }, other: { n8nUrl: "http://localhost:5778", n8nApiKey: "OTHER" } } }, null, 2);
    writeFileSync(file, foreign);
    const r = s.run({ DEAD: "dead" });
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout, /has ended/);
    assert.match(r.stdout, /No key was made/);
    assert.doesNotMatch(s.logged(), /^(key$|checked )/m);
    assert.equal(readFileSync(file, "utf8"), foreign);
    rmSync(file);
    assert.match(s.run().stdout, /name starts with "Ziffr stack helper"/);
    assert.equal(s.run().status, 0);
    assert.match(s.logged(), /^checked k{24}$/m);
  } finally {
    s.done();
  }
});

test("a key on a server says it works over the internet and always ends", () => {
  const s = stack();
  try {
    const names = ["ziffr.example.com", "n8n.example.com"];
    assert.match(s.run({ ZIFFR_DEV_API_KEY_DAYS: "never" }, names).stderr, /needs an end date/);
    const r = s.run({}, names);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /also works over the internet/);
    assert.doesNotMatch(s.logged(), /^days never$/m);
  } finally {
    s.done();
  }
});

test("at a terminal a server offers no key without an end", () => {
  const fns = readFileSync(here("dev-stack.sh"), "utf8").match(/^choose_days\(\) \{[\s\S]*?^\}$/m)[0];
  const root = mkdtempSync(join(tmpdir(), "ziffr-dev-days-"));
  // Stand-ins: a terminal that types 4 first, then 3.
  const run = (domain) => {
    rmSync(join(root, "n"), { force: true });
    return spawnSync("sh", ["-c", `set -eu
      say() { printf '%s\\n' "$*"; }; fail() { exit 1; }; interactive() { :; }
      ask() { echo "$1" >&2; echo >> "${root}/n"; if [ "$(wc -l < "${root}/n" | tr -d ' ')" -gt 1 ]; then echo 3; else echo 4; fi; }
      ${fns}
      domain=${domain}; key_days=90; choose_days; echo "days $key_days"`], { encoding: "utf8" });
  };
  try {
    assert.match(run("").stdout, /^days never$/m);
    const server = run("ziffr.example.com");
    assert.match(server.stdout, /^days 365$/m);
    assert.match(server.stderr, /Type 1, 2 or 3\./);
    assert.doesNotMatch(server.stderr, /until you delete/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a key that was made but not written is named, with where to delete it", () => {
  const s = stack();
  try {
    // The key stand-in makes a folder where the new settings file would go.
    const r = s.run({ BLOCK: join(s.helper, "settings.json.new") });
    assert.equal(r.status, 0, r.stderr);
    assert.match(s.logged(), /^key$/m);
    assert.match(r.stdout, /Delete it at http:\/\/localhost:5778, Settings, n8n API/);
    assert.doesNotMatch(r.stdout + r.stderr, /kkkkkkkk/);
  } finally {
    s.done();
  }
});

test("on a server both names go into the settings, the ports stay public, and another name is refused later", () => {
  const s = stack();
  try {
    const names = ["ziffr.example.com", "n8n.example.com"];
    const r = s.run({ ZIFFR_SMTP_URL: "smtps://u:p@mail.example.com:465" }, names);
    assert.equal(r.status, 0, r.stderr);
    const settings = readFileSync(join(s.dir, ".env"), "utf8");
    assert.match(settings, /^ZIFFR_DOMAIN=ziffr\.example\.com$/m);
    assert.match(settings, /^ZIFFR_AUTOMATION_DOMAIN=n8n\.example\.com$/m);
    assert.match(settings, /^ZIFFR_SMTP_URL='smtps:\/\/u:p@mail\.example\.com:465'$/m);
    assert.match(settings, /^ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH='hash'$/m);
    assert.equal(existsSync(join(s.dir, "compose.override.yml")), false);
    assert.match(r.stdout, /https:\/\/n8n\.example\.com\/mcp-server\/http/);
    // Who may sign in is restricted before the addresses to connect to are told.
    assert.ok(r.stdout.indexOf("Only trusted URLs") >= 0 && r.stdout.indexOf("Only trusted URLs") < r.stdout.indexOf("/mcp-server/http"));
    assert.equal(s.run({}, names).status, 0);
    assert.match(s.run({}, ["other.example.com", "n8n.example.com"]).stderr, /another place/);
    assert.match(s.run({}, ["ziffr.example.com"]).stderr, /two host names/);
    assert.match(s.run({}, ["a.example.com", "a.example.com"]).stderr, /two host names/);
  } finally {
    s.done();
  }
});

test("who Automation is public to is kept for later starts, and a wrong word is refused", () => {
  const s = stack();
  try {
    const kept = () => readFileSync(join(s.dir, ".env"), "utf8").match(/^ZIFFR_AUTOMATION_PUBLIC=.*$/gm);
    assert.equal(s.run({ ZIFFR_AUTOMATION_PUBLIC: "hooks" }).status, 0);
    assert.deepEqual(kept(), ["ZIFFR_AUTOMATION_PUBLIC=hooks"]);
    assert.equal(s.run().status, 0);
    assert.deepEqual(kept(), ["ZIFFR_AUTOMATION_PUBLIC=hooks"]);
    assert.equal(s.run({ ZIFFR_AUTOMATION_PUBLIC: "none" }).status, 0);
    assert.deepEqual(kept(), ["ZIFFR_AUTOMATION_PUBLIC=none"]);
    assert.match(s.run({ ZIFFR_AUTOMATION_PUBLIC: "x'y" }).stderr, /all, hooks or none/);
  } finally {
    s.done();
  }
});

test("a taken port is passed over, and data without settings is refused", () => {
  const s = stack();
  const left = stack();
  try {
    assert.equal(s.run({ BUSY: "8180 5778" }).status, 0);
    const settings = readFileSync(join(s.dir, ".env"), "utf8");
    assert.match(settings, /^ZIFFR_HTTP_PORT=8181$/m);
    assert.match(settings, /^ZIFFR_AUTOMATION_PORT=5779$/m);
    assert.match(settings, /^ZIFFR_AUTOMATION_HOOKS_PORT=5781$/m);
    assert.match(left.run({ VOLUMES: "1" }).stderr, /earlier 'ziffr-dev'/);
    assert.equal(existsSync(join(left.dir, ".env")), false);
  } finally {
    s.done();
    left.done();
  }
});

test("Ziffr's automations load on every start, and a folder of your own on request", () => {
  const s = stack();
  try {
    assert.equal(s.run().status, 0);
    assert.match(s.logged(), /^flows ziffr $/m);
    const own = join(s.dir, "own");
    mkdirSync(join(own, "deeper.json"), { recursive: true });
    writeFileSync(join(own, "mine.json"), "{}");
    symlinkSync(join(s.dir, ".env"), join(own, "linked.json"));
    assert.equal(s.run({}, ["flows", own]).status, 0);
    assert.match(s.logged(), /^\.\/mine\.json$/m);
    assert.doesNotMatch(s.logged(), /linked|deeper/);
    assert.match(s.logged(), /^flows local \S+\/own$/m);
    assert.match(s.run({}, ["flows", join(s.dir, "none")]).stderr, /is not a folder/);
  } finally {
    s.done();
  }
});

test("at a terminal the password is typed twice and asked again until it fits, and is never printed", () => {
  const fns = readFileSync(here("dev-stack.sh"), "utf8").match(/^password_fault\(\) \{[\s\S]*?^ask_password\(\) \{[\s\S]*?^\}$/m)[0];
  const root = mkdtempSync(join(tmpdir(), "ziffr-dev-password-"));
  // Stand-ins: a terminal that types one line of the file "typed" per question.
  const run = (typed) => {
    writeFileSync(join(root, "typed"), typed.map((l) => `${l}\n`).join(""));
    rmSync(join(root, "n"), { force: true });
    const script = `set -eu
      say() { printf '%s\\n' "$*"; }; fail() { say "$*" >&2; exit 1; }; interactive() { :; }
      ask_secret() { echo >> "${root}/n"; sed -n "$(wc -l < "${root}/n" | tr -d ' ')p" "${root}/typed"; }
      ${fns}
      given_password=""; ask_password; [ "$password" = Good-password-1 ]`;
    return spawnSync("sh", ["-c", script], { encoding: "utf8" });
  };
  try {
    const r = run(["short", "Good-password-1", "Good-password-2", "Good-password-1", "Good-password-1"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /12 characters or more\. Try again\.\nThose two did not match\. Try again\./);
    assert.doesNotMatch(r.stdout + r.stderr, /Good-password/);
    assert.equal(run([]).status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
