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
    image: docker.n8n.io/n8nio/n8n:${n8n}@sha256:${"a".repeat(64)}
`;

// The running version is kept in a file; `up` moves it to what compose.yml says, unless the test makes that version fail.
// The state of each service is what `up` left behind.
const fakeDocker = `#!/bin/sh
printf '%s\\n' "$*" >> "$STATE/calls"
version() { sed -n 's|.*ghcr\\.io/ziffr/ziffr:\\([0-9.]*\\)[@}].*|\\1|p' compose.yml | head -n 1; }
interrupt() { [ "$1" != "\${FAKE_INTERRUPT:-none}" ] || { kill -TERM "$PPID"; exit 1; }; }
case "$*" in
  "compose version") ;;
  "compose ps -a -q app") echo app-id ;;
  "compose ps -q db") echo db-id ;;
  "compose ps -a -q automation") echo auto-id ;;
  "compose ps -a --format"*)
    printf 'db|running|healthy|0\\nproxy|running||0\\n'
    if [ -s "$STATE/migrating" ]; then
      n=$(cat "$STATE/migrating")
      echo "migrate|running||0"
      if [ "$n" -gt 1 ]; then echo $((n - 1)) > "$STATE/migrating"; else rm "$STATE/migrating"; version > "$STATE/running"; fi
    else
      echo "migrate|exited||$(cat "$STATE/migrate" 2> /dev/null || echo 0)"
    fi
    echo "app|running|$(cat "$STATE/app" 2> /dev/null || echo healthy)|0"
    [ -z "\${FAKE_SICK:-}" ] || echo "$FAKE_SICK|running|unhealthy|0" ;;
  inspect*) echo "ghcr.io/ziffr/ziffr:$(cat "$STATE/running")" ;;
  "compose config --images") echo "\${FAKE_IMAGE:-ghcr.io/ziffr/ziffr:$(version)}" ;;
  "compose config --services") printf 'app\\ndb\\n'; [ -z "\${FAKE_AUTOMATION:-}" ] || echo automation ;;
  "compose pull") [ -z "\${FAKE_PULL_FAILS:-}" ] || exit 1 ;;
  "compose config -q") [ -z "\${FAKE_BAD_CONFIG:-}" ] || exit 1 ;;
  *to_regclass*schema_floor*) [ -z "\${FAKE_FLOOR_FAILS:-}" ] || exit 1; [ -n "\${FAKE_NO_FLOOR:-}" ] && echo f || echo t ;;
  *"min_app_version from"*) echo "\${FAKE_FLOOR:-0.0.0}" ;;
  *psql*) echo "\${FAKE_DB_BYTES:-1000}" ;;
  *pg_dump*) interrupt dump; [ -z "\${FAKE_DUMP_FAILS:-}" ] || exit 1; echo dump ;;
  *pg_restore*) cat > /dev/null; [ -z "\${FAKE_DUMP_BROKEN:-}" ] || exit 1 ;;
  "compose exec -T db tar"*) tar czf - -C "$STATE" running ;;
  "cp auto-id:"*) tar cf - -C "$STATE" running ;;
  "compose logs migrate") [ -z "\${FAKE_AHEAD:-}" ] || echo "Remote migration versions not found in local migrations directory." ;;
  "compose up -d --wait"*)
    interrupt "$(version)"
    # A database that is ahead stops the older release's migrate step for as long as it runs.
    if { [ -n "\${FAKE_AHEAD:-}" ] && [ "$(version)" = 1.0.0 ] && grep -q 'docker/migrate.mjs]' compose.yml; } ||
      [ "$(version)" = "\${FAKE_UP_FAILS:-none}" ]; then echo 1 > "$STATE/migrate"; exit 1; fi
    echo 0 > "$STATE/migrate"
    # A migration that outlasts the wait: still running when up gives up.
    if [ -n "\${FAKE_SLOW:-}" ] && [ "$(version)" != 1.0.0 ]; then echo 2 > "$STATE/migrating"; exit 1; fi
    version > "$STATE/running"
    if [ "$(version)" = "\${FAKE_APP_SICK:-none}" ]; then echo unhealthy > "$STATE/app"; exit 1; fi
    echo healthy > "$STATE/app"
    # A sick optional service makes up fail although Ziffr itself started.
    [ -z "\${FAKE_SICK:-}" ] || exit 1 ;;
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
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\n");
  chmodSync(join(bin, "sleep"), 0o755);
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
  // Checked under its own name, as `up` reads it: override and settings included.
  assert.match(calls, /^compose config -q$/m);
  // The keys and their backup never pass through another image.
  assert.doesNotMatch(calls, /^run |alpine/m);
  assert.match(calls, /exec -T db tar czf - -C \/keys \./);
  assert.match(calls, /exec -T db pg_restore -f \/dev\/null/);
  assert.match(s.run().out, /Nothing to do/);
});

test("with Automation on its data is backed up while it is stopped", () => {
  const s = setup();
  const r = s.run([], { FAKE_AUTOMATION: "1" });
  assert.equal(r.status, 0, r.out);
  const calls = s.calls();
  assert.ok(calls.indexOf("compose stop automation") < calls.indexOf("cp auto-id:"));
  assert.ok(calls.indexOf("cp auto-id:") < calls.indexOf("compose start automation"));
  const [stamp] = readdirSync(join(s.dir, "backups"));
  assert.equal(readdirSync(join(s.dir, "backups", stamp)).length, 4);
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
  const cases = [
    { FAKE_DUMP_FAILS: "1" },
    { FAKE_DUMP_BROKEN: "1" },
    { FAKE_DB_BYTES: "999999999999999999" },
    { FAKE_BAD_CONFIG: "1" },
    { FAKE_IMAGE: "ziffr:local" },
    { FAKE_INTERRUPT: "dump" },
  ];
  for (const env of cases) {
    const s = setup();
    const r = s.run([], env);
    assert.ok(r.status !== 0, r.out);
    assert.doesNotMatch(s.calls(), /up -d|pull/);
    // No backup that did not pass is left to be taken for one.
    assert.deepEqual(existsSync(join(s.dir, "backups")) ? readdirSync(join(s.dir, "backups")) : [], []);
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

test("database ahead and minimum too high, or unreadable: the old release is not started without its migrate step", () => {
  for (const [env, said] of [
    [{ FAKE_FLOOR: "1.0.1" }, /needs Ziffr 1\.0\.1 or newer, so 1\.0\.0 is not started/],
    [{ FAKE_FLOOR_FAILS: "1" }, /Minimum Version could not be read/],
    [{ FAKE_FLOOR: "rubbish" }, /Minimum Version could not be read/],
  ]) {
    const s = setup();
    const r = s.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_AHEAD: "1", ...env });
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, said);
    assert.doesNotMatch(r.out, /runs again/);
    assert.equal(s.read("compose.yml"), compose("1.1.0"));
    assert.ok(existsSync(join(s.dir, ".update-in-progress")));
  }
  const old = setup();
  assert.match(old.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_AHEAD: "1", FAKE_NO_FLOOR: "1" }).out, /Ziffr 1\.0\.0 runs again/);
});

test("a second failed update does not go back to a file without migrate past a raised Minimum Version", () => {
  const s = setup({ releases: { "1.2.0": { "compose.yml": compose("1.2.0") } } });
  assert.equal(s.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_AHEAD: "1" }).status, 1);
  assert.match(s.read("compose.yml"), /command: \["true"\]/);
  const r = s.run(["1.2.0"], { FAKE_UP_FAILS: "1.2.0", FAKE_AHEAD: "1", FAKE_FLOOR: "1.0.1" });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /needs Ziffr 1\.0\.1 or newer, so 1\.0\.0 is not started/);
  assert.equal(s.read("compose.yml"), compose("1.2.0"));
  assert.equal(s.read("compose.yml.previous"), compose("1.0.0"));
});

test("a leftover marker does not keep a stale compose.yml.previous", () => {
  // Healthy on compose.yml's version, or compose.yml is not the file the marked update put there.
  for (const [target, app] of [["1.1.0", "healthy"], ["0.9.0", "unhealthy"]]) {
    const s = setup({ installed: "1.1.0", latest: "1.2.0" });
    writeFileSync(join(s.dir, "compose.yml.previous"), compose("1.0.0"));
    writeFileSync(join(s.dir, ".update-in-progress"), `${target}\n`);
    writeFileSync(join(s.state, "app"), `${app}\n`);
    assert.equal(s.run().status, 0);
    assert.equal(s.read("compose.yml.previous"), compose("1.1.0"), target);
  }
});

test("a failed download after a cut-off update leaves its marker as it was", () => {
  const s = setup({ releases: { "1.2.0": { "compose.yml": compose("1.2.0") } } });
  assert.equal(s.run([], { FAKE_INTERRUPT: "1.1.0" }).status, 130);
  assert.equal(s.run(["1.2.0"], { FAKE_PULL_FAILS: "1" }).status, 1);
  assert.equal(s.read(".update-in-progress"), "1.1.0\n");
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
  assert.equal(s.read("compose.yml.previous"), compose("1.0.0"));
});

test("a stale compose.yml.previous is never gone back to", () => {
  const s = setup();
  writeFileSync(join(s.dir, "compose.yml.previous"), compose("0.8.0"));
  writeFileSync(join(s.dir, "compose.yml"), compose("1.1.0"));
  const r = s.run([], { FAKE_UP_FAILS: "1.1.0" });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /no earlier version to go back to/);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
  assert.equal(s.read("compose.yml.previous"), compose("1.1.0"));
});

test("the marker of an update in progress is gone after success, a completed rollback and a failed download", () => {
  for (const env of [{}, { FAKE_UP_FAILS: "1.1.0" }, { FAKE_PULL_FAILS: "1" }]) {
    const s = setup();
    s.run([], env);
    assert.ok(!existsSync(join(s.dir, ".update-in-progress")), JSON.stringify(env));
  }
});

test("a sick optional service is warned about and does not undo a good update", () => {
  const s = setup();
  const r = s.run([], { FAKE_SICK: "tunnel" });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Warning: not healthy before the update: tunnel[\s\S]*Backing up/);
  assert.match(r.out, /Ziffr 1\.1\.0 is running[\s\S]*Not healthy: tunnel/);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
});

test("an app that is not healthy on the new version is rolled back, and is not 'nothing to do'", () => {
  const s = setup();
  const r = s.run([], { FAKE_APP_SICK: "1.1.0" });
  assert.equal(r.status, 1);
  assert.match(r.out, /Ziffr 1\.0\.0 runs again/);
  untouched(s);

  const same = setup({ installed: "1.1.0" });
  writeFileSync(join(same.state, "app"), "unhealthy\n");
  const again = same.run();
  assert.doesNotMatch(again.out, /Nothing to do/);
  assert.match(same.calls(), /up -d/);
});

test("a migration that outlasts the wait is waited for, not rolled back", () => {
  const s = setup();
  const r = s.run([], { FAKE_SLOW: "1" });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /still being migrated[\s\S]*Ziffr 1\.1\.0 is running/);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
});

test("an interruption after the swap leaves the checked new compose.yml and says how to finish", () => {
  const s = setup();
  const r = s.run([], { FAKE_INTERRUPT: "1.1.0" });
  assert.equal(r.status, 130, r.out);
  assert.match(r.out, /docker compose up -d --wait finishes the update/);
  assert.equal(s.read("compose.yml"), compose("1.1.0"));
  assert.equal(s.read("compose.yml.previous"), compose("1.0.0"));
  assert.ok(!existsSync(join(s.dir, ".update.lock")));
  assert.ok(existsSync(join(s.dir, ".update-in-progress")));
  // Running it again finishes, and the file kept from before stays.
  assert.equal(s.run().status, 0);
  assert.equal(s.read("compose.yml.previous"), compose("1.0.0"));
});

test("an interruption while going back leaves the old compose.yml and says how to finish", () => {
  const s = setup();
  const r = s.run([], { FAKE_UP_FAILS: "1.1.0", FAKE_INTERRUPT: "1.0.0" });
  assert.equal(r.status, 130, r.out);
  assert.match(r.out, /Interrupted while going back to 1\.0\.0/);
  untouched(s);
});

test("compose.yml keeps its permissions", () => {
  const s = setup();
  chmodSync(join(s.dir, "compose.yml"), 0o640);
  assert.equal(s.run().status, 0);
  assert.equal(statSync(join(s.dir, "compose.yml")).mode & 0o777, 0o640);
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
