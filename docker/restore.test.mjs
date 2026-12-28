// Run with `node --test docker/restore.test.mjs`. The restore of a self-hosted Installation (docker/restore.sh), run
// with `sh` and a stand-in for `docker` that records what it was asked and answers as a database would.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./restore.sh", import.meta.url));
const folders = [];
after(() => folders.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const fakeDocker = `#!/bin/sh
printf '%s\\n' "$*" >> "$STATE/calls"
case "$*" in
  *to_regclass*) [ -z "\${FAKE_SQL_FAILS:-}" ] || exit 1; echo "\${FAKE_EXISTS:-t}" ;;
  *"count(*) from public.metrics") [ -z "\${FAKE_COUNT_FAILS:-}" ] || exit 1; echo "\${FAKE_METRICS:-3}" ;;
  *"count(*) from auth.users") echo "\${FAKE_USERS:-2}" ;;
  *relrowsecurity*) echo "table public metrics"; [ -n "\${FAKE_NO_RLS:-}" ] || echo "table auth users"; [ -n "\${FAKE_NO_POLICY:-}" ] || echo "policy public metrics members can read" ;;
  *"--data-only -n auth -t users"*) cat > /dev/null; echo "COPY auth.users (id) FROM stdin;"; i=0; while [ "$i" -lt "\${FAKE_DUMP_USERS:-2}" ]; do echo "u$i"; i=$((i + 1)); done; echo '\\.' ;;
  *"--data-only -n public -t metrics"*) cat > /dev/null; printf 'COPY public.metrics (id) FROM stdin;\\na\\nb\\nc\\n'; [ -n "\${FAKE_DUMP_CUT:-}" ] || echo '\\.' ;;
  *"pg_restore -l") cat > /dev/null; echo "1; 0 1 TABLE DATA auth users a"; [ -n "\${FAKE_NO_METRICS:-}" ] || echo "2; 0 2 TABLE DATA public metrics postgres"; printf '%s\\n' "3; 0 3 ROW SECURITY auth users a" "4; 0 4 ROW SECURITY public metrics postgres" "5; 3256 5 POLICY public metrics members can read postgres" ;;
  *"--clean --if-exists") cat > /dev/null; [ -z "\${FAKE_RESTORE_STATUS:-}" ] || { echo "pg_restore: error: one"; exit "$FAKE_RESTORE_STATUS"; } ;;
  *pg_dump*) [ -z "\${FAKE_DUMP_FAILS:-}" ] || exit 1; echo dump ;;
  *pg_restore*) cat > /dev/null ;;
  "compose ps --status running --services") printf 'db\\napp\\nclock\\n' ;;
  "compose ps -q db") echo db-id ;;
  inspect*) echo ziffr_db ;;
esac
`;

function run(args = [], env = {}) {
  const root = mkdtempSync(join(tmpdir(), "ziffr-restore-"));
  folders.push(root);
  const [dir, bin] = ["ziffr", "bin"].map((name) => (mkdirSync(join(root, name)), join(root, name)));
  writeFileSync(join(bin, "docker"), fakeDocker);
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(dir, "compose.yml"), "name: ziffr\n");
  writeFileSync(join(dir, "backup.dump"), "dump\n");
  writeFileSync(join(root, "calls"), "");
  const r = spawnSync("sh", [script, "backup.dump", ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH}`, STATE: root, TMPDIR: root, ...env },
  });
  const calls = readFileSync(join(root, "calls"), "utf8");
  const safety = readdirSync(dir).filter((name) => name.startsWith("ziffr-before-restore-"));
  return { status: r.status, out: r.stdout + r.stderr, calls, safety, root };
}
const nothingChanged = (r) => {
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /Nothing was changed/);
  assert.doesNotMatch(r.calls, /volume rm|--clean/);
};

test("a used database needs --yes, and the database is started before it is asked", () => {
  const r = run();
  nothingChanged(r);
  assert.match(r.out, /run it again with --yes/);
  assert.ok(r.calls.indexOf("up -d --wait db") < r.calls.indexOf("to_regclass"));
  nothingChanged(run([], { FAKE_METRICS: "0" }));
});

test("an answer that is not t or f, a failed question or a failed count change nothing", () => {
  for (const env of [{ FAKE_SQL_FAILS: "1" }, { FAKE_EXISTS: "maybe" }, { FAKE_COUNT_FAILS: "1" }]) nothingChanged(run(["--yes"], env));
});

test("a dump without the Metrics' data is refused before anything is stopped", () => {
  const r = run(["--yes"], { FAKE_NO_METRICS: "1" });
  nothingChanged(r);
  assert.doesNotMatch(r.calls, /compose stop/);
});

test("with --yes everything but db stops, the database is saved, then emptied and restored", () => {
  const r = run(["--yes"]);
  assert.equal(r.status, 0, r.out);
  assert.equal(r.safety.length, 1);
  const at = (text) => r.calls.indexOf(text);
  assert.ok(at("compose stop app clock") < at("pg_dump"));
  assert.ok(at("pg_dump") < at("volume rm ziffr_db"));
  assert.ok(at("volume rm ziffr_db") < at("--clean"));
});

test("a failed safety dump starts what was stopped and changes nothing", () => {
  const r = run(["--yes"], { FAKE_DUMP_FAILS: "1" });
  nothingChanged(r);
  assert.match(r.calls, /^compose start app clock$/m);
  assert.deepEqual(r.safety, []);
});

const staysStopped = (r, said) => {
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, said);
  assert.match(r.out, /Ziffr is stopped\.[\s\S]*ziffr-before-restore-/);
  assert.doesNotMatch(r.calls, /^compose up -d --wait$/m);
};

test("any error or other exit status of pg_restore leaves Ziffr stopped", () => {
  for (const status of ["1", "2", "137"]) {
    staysStopped(run(["--yes"], { FAKE_RESTORE_STATUS: status }), new RegExp(`exit status ${status}`));
  }
});

test("row level security or a policy that did not come back leaves Ziffr stopped", () => {
  staysStopped(run(["--yes"], { FAKE_NO_RLS: "1" }), /table auth users[\s\S]*Row level security is missing/);
  staysStopped(run(["--yes"], { FAKE_NO_POLICY: "1" }), /policy public metrics members can read[\s\S]*Row level security is missing/);
});

test("people and Metrics must be as many as the backup holds, which may be none", () => {
  const none = run(["--yes"], { FAKE_USERS: "0", FAKE_DUMP_USERS: "0" });
  assert.equal(none.status, 0, none.out);
  assert.match(none.calls, /^compose up -d --wait$/m);
  staysStopped(run(["--yes"], { FAKE_USERS: "0" }), /backup holds 2 people and 3 Metrics/);
  staysStopped(run(["--yes"], { FAKE_METRICS: "2" }), /backup holds 2 people and 3 Metrics/);
  nothingChanged(run(["--yes"], { FAKE_DUMP_CUT: "1" }));
});
