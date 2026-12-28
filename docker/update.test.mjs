// Run with `node --test docker/update.test.mjs`. The updater of a self-hosted Installation (docker/update.sh), run for
// real with `sh` against releases served from a folder (file://) and a stand-in for `docker` that records what it was
// asked and answers as a stack would.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = readFileSync(fileURLToPath(new URL("./update.sh", import.meta.url)), "utf8");
const folders = [];
after(() => folders.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const compose = (version, n8n = "3.7.6") => `name: ziffr
x-ziffr: &ziffr
  image: \${ZIFFR_IMAGE:-ghcr.io/ziffr/ziffr:${version}}
services:
  migrate:
    command: [node, docker/migrate.mjs]
  automation:
    image: docker.n8n.io/n8nio/n8n:${n8n}
`;

// The running version is kept in a file; `up` moves it to what compose.yml says, unless the test makes that version fail.
const fakeDocker = `#!/bin/sh
printf '%s\\n' "$*" >> "$STATE/calls"
version() { sed -n 's|.*ghcr\\.io/ziffr/ziffr:\\([0-9.]*\\)}.*|\\1|p' compose.yml; }
case "$*" in
  "compose version") ;;
  "compose ps -a -q app") echo app-id ;;
  "compose ps -q db") echo db-id ;;
  "compose ps -a -q automation") echo auto-id ;;
  inspect*) echo "ghcr.io/ziffr/ziffr:$(cat "$STATE/running")" ;;
  "compose config --images") echo "\${FAKE_IMAGE:-ghcr.io/ziffr/ziffr:$(version)}" ;;
  "compose config --services") printf 'app\\ndb\\n'; [ -z "\${FAKE_AUTOMATION:-}" ] || echo automation ;;
  *" config -q") [ -z "\${FAKE_BAD_CONFIG:-}" ] || exit 1 ;;
  *pg_dump*) [ -z "\${FAKE_DUMP_FAILS:-}" ] || exit 1; echo dump ;;
  *pg_restore*) cat > /dev/null ;;
  run*) tar czf - -C "$STATE" running ;;
  "compose logs migrate") [ -z "\${FAKE_AHEAD:-}" ] || echo "Remote migration versions not found in local migrations directory." ;;
  "compose up -d --wait"*)
    # A database that is ahead stops the older release's migrate step for as long as it runs.
    [ -z "\${FAKE_AHEAD:-}" ] || [ "$(version)" != 1.0.0 ] || ! grep -q 'docker/migrate.mjs]' compose.yml || exit 1
    [ "$(version)" != "\${FAKE_UP_FAILS:-none}" ] || exit 1
    version > "$STATE/running" ;;
esac
`;

function setup({ installed = "1.0.0", latest = "1.1.0", releases = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ziffr-update-"));
  folders.push(root);
  const [dir, bin, state, rel] = ["ziffr", "bin", "state", "releases"].map((name) => {
    mkdirSync(join(root, name));
    return join(root, name);
  });
  writeFileSync(join(bin, "docker"), fakeDocker);
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(dir, "compose.yml"), compose(installed));
  writeFileSync(join(dir, "compose.override.yml"), "# mine\n");
  writeFileSync(join(dir, "update.sh"), script);
  writeFileSync(join(state, "running"), `${installed}\n`);
  writeFileSync(join(state, "calls"), "");
  const publish = (version, files) => {
    const at = join(rel, "download", `v${version}`);
    mkdirSync(at, { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text);
  };
  for (const version of new Set([installed, latest, ...Object.keys(releases)])) {
    publish(version, releases[version] ?? { "compose.yml": compose(version) });
  }
  mkdirSync(join(rel, "latest", "download"), { recursive: true });
  writeFileSync(join(rel, "latest", "download", "compose.yml"), compose(latest));
  const run = (args = [], env = {}) => {
    const result = spawnSync("sh", ["update.sh", ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { PATH: `${bin}:${process.env.PATH}`, STATE: state, ZIFFR_RELEASE_URL: `file://${rel}`, ...env },
    });
    return { status: result.status, out: result.stdout + result.stderr };
  };
  const read = (file) => readFileSync(join(dir, file), "utf8");
  const calls = () => readFileSync(join(state, "calls"), "utf8");
  return { dir, state, run, read, calls };
}

const untouched = (s) => {
  assert.equal(s.read("compose.yml"), compose("1.0.0"));
  assert.ok(!existsSync(join(s.dir, ".update.lock")));
  assert.deepEqual(readdirSync(s.dir).filter((name) => name.startsWith(".update.")), []);
};

test("--check shows both versions and changes nothing", () => {
  const s = setup();
  const r = s.run(["--check"]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Running version: 1\.0\.0\nNewest version: {2}1\.1\.0/);
  assert.doesNotMatch(s.calls(), /pg_dump|up -d|pull/);
  untouched(s);
});

test("an update backs up first, keeps the old compose.yml and leaves the override alone", () => {
  const s = setup();
  const r = s.run();
  assert.equal(r.status, 0, r.out);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
  assert.equal(s.read("compose.yml.previous"), compose("1.0.0"));
  assert.equal(s.read("compose.override.yml"), "# mine\n");
  const [stamp] = readdirSync(join(s.dir, "backups"));
  const files = readdirSync(join(s.dir, "backups", stamp)).sort();
  assert.equal(files.length, 3);
  assert.equal(statSync(join(s.dir, "backups")).mode & 0o777, 0o700);
  for (const file of files) assert.equal(statSync(join(s.dir, "backups", stamp, file)).mode & 0o077, 0, file);
  const calls = s.calls();
  assert.ok(calls.indexOf("pg_dump") < calls.indexOf(" pull"));
  assert.ok(calls.indexOf(" pull") < calls.indexOf("up -d"));
  assert.match(calls, /-f \S*compose\.yml -f compose\.override\.yml config -q/);
  assert.match(s.run().out, /Nothing to do/);
});

test("with Automation on its data is backed up while it is stopped", () => {
  const s = setup();
  const r = s.run([], { FAKE_AUTOMATION: "1" });
  assert.equal(r.status, 0, r.out);
  const calls = s.calls();
  assert.ok(calls.indexOf("compose stop automation") < calls.indexOf("auto-id:ro"));
  assert.ok(calls.indexOf("auto-id:ro") < calls.indexOf("compose start automation"));
});

test("it never goes to an older version", () => {
  const s = setup({ releases: { "0.9.0": { "compose.yml": compose("0.9.0") } } });
  const r = s.run(["v0.9.0"]);
  assert.equal(r.status, 1);
  assert.match(r.out, /older than 1\.0\.0/);
  untouched(s);
});

test("a named version is taken instead of the newest", () => {
  const s = setup({ latest: "1.10.0", releases: { "1.2.0": { "compose.yml": compose("1.2.0") } } });
  assert.equal(s.run(["1.2.0"]).status, 0);
  assert.equal(s.read("compose.yml"), compose("1.2.0"));
});

test("a failed backup, a compose.yml Compose refuses or another image stop before anything changes", () => {
  for (const env of [{ FAKE_DUMP_FAILS: "1" }, { FAKE_BAD_CONFIG: "1" }, { FAKE_IMAGE: "ziffr:local" }]) {
    const s = setup();
    const r = s.run([], env);
    assert.equal(r.status, 1, r.out);
    assert.doesNotMatch(s.calls(), /up -d|pull/);
    untouched(s);
  }
});

test("a new version that does not start is rolled back, and the message says where the backup is", () => {
  const s = setup();
  const r = s.run([], { FAKE_UP_FAILS: "1.1.0" });
  assert.equal(r.status, 1);
  assert.match(r.out, /The update to 1\.1\.0 failed\. Ziffr 1\.0\.0 runs again/);
  assert.match(r.out, /database was not rolled back/);
  assert.match(r.out, /Backup from before the update: \S+backups\//);
  assert.equal(readFileSync(join(s.state, "running"), "utf8"), "1.0.0\n");
  untouched(s);
});

test("when the database is ahead, the old release starts without its migrate step", () => {
  const s = setup();
  const r = s.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_AHEAD: "1" });
  assert.equal(r.status, 1);
  assert.match(r.out, /Ziffr 1\.0\.0 runs again\.[\s\S]*leaves out its migrate step/);
  assert.match(s.read("compose.yml"), /command: \["true"\] # update\.sh/);
  assert.equal(readFileSync(join(s.state, "running"), "utf8"), "1.0.0\n");
  // The next update brings the step back.
  assert.equal(s.run().status, 0);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
});

test("a newer n8n that was started is named as something that cannot go back", () => {
  const s = setup({ releases: { "1.1.0": { "compose.yml": compose("1.1.0", "3.8.0") } } });
  const r = s.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_AUTOMATION: "1" });
  assert.match(r.out, /n8n cannot go back/);
});

test("a second run while one is going is refused and leaves the lock", () => {
  const s = setup();
  mkdirSync(join(s.dir, ".update.lock"));
  const r = s.run();
  assert.equal(r.status, 1);
  assert.match(r.out, /Another update is running/);
  assert.ok(existsSync(join(s.dir, ".update.lock")));
});

test("the release's own update.sh replaces this one and carries on; a broken one is not taken", () => {
  const newer = script.replace("ZIFFR_VERSION=0.0.0-dev", "ZIFFR_VERSION=1.1.0").replace('say ""\n  say "Ziffr $target', 'say "from the new script"\n  say "Ziffr $target');
  const good = setup({ releases: { "1.1.0": { "compose.yml": compose("1.1.0"), "update.sh": newer } } });
  const r = good.run();
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Took the update\.sh of 1\.1\.0[\s\S]*from the new script/);
  assert.equal(good.read("update.sh"), newer);

  const bad = setup({ releases: { "1.1.0": { "compose.yml": compose("1.1.0"), "update.sh": newer.slice(0, 400) } } });
  const cut = bad.run();
  assert.equal(cut.status, 0, cut.out);
  assert.match(cut.out, /could not be checked/);
  assert.equal(bad.read("update.sh"), script);
});
