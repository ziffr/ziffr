// docker/dev-stack.sh itself (ticket #3821; GLOSSARY: Automation), run in a temporary folder with stand-ins for docker
// and curl.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(`./${file}`, import.meta.url));

// What the script asks docker for. The merge job is the real one; the key job only notes that it ran.
const DOCKER = `#!/bin/sh
case "$*" in
  info) ;;
  "compose ps -a -q app") echo app-id ;;
  "inspect -f "*) printf '%s\\n' "\${APP_IMAGE-ghcr.io/ziffr/ziffr:9.8.7@sha256:abc}" ;;
  "compose config --images") printf '%s\\n' here/built registry/missing ;;
  "image inspect here/built") ;;
  "image inspect "*) exit 1 ;;
  "pull "*) echo "pull $2" >> "$LOG" ;;
  "compose logs "*) echo "app-1  | Ziffr: sign in, open http://x/installation and enter the setup code ABCD-EF12-GH34-JK56" ;;
  "compose -p "*" down -v --remove-orphans") echo down >> "$LOG"; echo "$* env=\${COMPOSE_FILE:-}\${COMPOSE_ENV_FILES:-}\${COMPOSE_DISABLE_ENV_FILE:-}" >> "$LOG.down"; [ -z "\${HANG:-}" ] || { echo hanging > /dev/tty; sleep 20; } ;;
  "compose cp "* | "compose images "*) ;;
  *"exec -T db psql "*) cat > /dev/null; n=$(cat "$LOG.psql" 2> /dev/null || echo 0); echo $((n + 1)) > "$LOG.psql"; [ "$n" -lt "\${NOT_YET:-0}" ] || printf '%s\\n' "\${PROGRESS:-}" ;;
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
case "$url" in */releases/latest) [ -z "\${LATEST:-}" ] || printf 'https://github.com/ziffr/ziffr/releases/tag/v%s' "$LATEST"; exit 0 ;; esac
case "$url" in */update.sh) echo 'echo "update $1" >> "$LOG"' > "$out"; exit 0 ;; esac
case "$url" in */compose.yml) echo "    image: docker.n8n.io/n8nio/n8n:3.7.6" > "$out" ;; *) echo 'echo downloaded >> "$LOG"' > "$out" ;; esac
`;

function stack({ version = "0.0.0-dev", withClaude = false, installer = 'echo neighbour >> "$LOG"\n' } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ziffr-dev-stack-"));
  const [bin, src, dir, helper, log] = ["bin", "src", "dir", "helper", "log"].map((n) => join(root, n));
  mkdirSync(bin);
  mkdirSync(src);
  for (const [name, text] of [["docker", DOCKER], ["curl", CURL]]) writeFileSync(join(bin, name), text, { mode: 0o755 });
  writeFileSync(join(src, "dev-stack.sh"), readFileSync(here("dev-stack.sh"), "utf8").replace(/^ZIFFR_VERSION=\S+$/m, `ZIFFR_VERSION=${version}`));
  // A Claude Code that keeps its entries in a folder, and browsers' openers that only note the address.
  const claude = `#!/bin/sh
case "$2" in
  get) [ -f "$HOME/claude/$3" ] || exit 1; echo "  Scope: \${SCOPE:-User} config"; printf '  %s\\n' "$(cat "$HOME/claude/$3")" ;;
  add) shift 4; [ "$1" != --transport ] || shift 2; name=$1; mkdir -p "$HOME/claude"; echo "$*" > "$HOME/claude/$name" ;;
  remove) rm -f "$HOME/claude/$5" ;;
esac
`;
  if (withClaude) writeFileSync(join(bin, "claude"), claude, { mode: 0o755 });
  for (const name of ["open", "xdg-open"]) writeFileSync(join(bin, name), '#!/bin/sh\necho "opened $1" >> "$LOG"\n', { mode: 0o755 });
  // The neighbours: a compose file and an installer of their own.
  copyFileSync(here("compose.yml"), join(src, "compose.yml"));
  writeFileSync(join(src, "install.sh"), installer);
  const run = (env = {}, args = []) => spawnSync("sh", [join(src, "dev-stack.sh"), ...args], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:/usr/bin:/bin`, HOME: root, NODE: process.execPath, LOG: log, JOBS: here("dev-stack.mjs"),
      ZIFFR_DIR: dir, ZIFFR_STACK_HELPER_HOME: helper, ZIFFR_NONINTERACTIVE: "1", ZIFFR_DEV_API_KEY: "yes",
      ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD: "Secret-password-1", ...env,
    },
  });
  // At a terminal: "steps" say what to wait for and what to type.
  const type = (steps, env = {}, args = [], piped = false) => spawnSync("python3", ["-I", here("dev-stack-pty.py")], {
    encoding: "utf8",
    input: JSON.stringify({
      argv: piped ? ["sh", "-c", 'sh "$0" | cat', join(src, "dev-stack.sh")] : ["sh", join(src, "dev-stack.sh"), ...args],
      env: { PATH: `${bin}:/usr/bin:/bin`, HOME: root, NODE: process.execPath, LOG: log, JOBS: here("dev-stack.mjs"), LANG: "en_US.UTF-8", TERM: "xterm", ZIFFR_DIR: dir, ZIFFR_STACK_HELPER_HOME: helper, ...env },
      steps,
    }),
  });
  const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
  return { root, dir, helper, run, type, logged, done: () => rmSync(root, { recursive: true, force: true }) };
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

test("the stack helper runs in the app's own image, digest included; a released copy never falls back to main", () => {
  const released = stack({ version: "9.8.7" });
  const unknown = stack({ version: "9.8.7" });
  try {
    const r = released.run();
    assert.equal(r.status, 0, r.stderr);
    const helper = readFileSync(join(released.dir, "stack-helper"), "utf8");
    assert.match(helper, /--entrypoint node "ghcr\.io\/ziffr\/ziffr:9\.8\.7@sha256:abc" /);
    assert.doesNotMatch(helper, /:main/);
    const stopped = unknown.run({ APP_IMAGE: "" });
    assert.notEqual(stopped.status, 0);
    assert.match(stopped.stderr, /image of Ziffr could not be told/);
    assert.ok(!existsSync(join(unknown.dir, "stack-helper")));
  } finally {
    released.done();
    unknown.done();
  }
});

test("Starter Kit drafts and the Marketplace are switched on, and what the person set stays", () => {
  const s = stack();
  try {
    const settingsFile = join(s.dir, ".env");
    const count = (text, name) => text.split("\n").filter((l) => l.startsWith(`${name}=`)).length;
    const first = s.run();
    assert.equal(first.status, 0, first.stderr);
    let text = readFileSync(settingsFile, "utf8");
    assert.match(text, /^ZIFFR_PACK_DRAFTS=1$/m);
    assert.match(text, /^ZIFFR_MARKETPLACE_DEFAULT=on$/m);
    assert.match(text, /^ZIFFR_MARKETPLACE_PUBLIC_KEY='signing:[^,']+,reserve:[^']+'$/m);
    assert.equal(s.run().status, 0);
    assert.equal(readFileSync(settingsFile, "utf8"), text);
    // An existing stack without them, whose person switched both off, and no line break at the end.
    const own = `${text.replace(/^ZIFFR_(PACK|MARKETPLACE)\S*\n/gm, "")}ZIFFR_PACK_DRAFTS=0\nZIFFR_MARKETPLACE=off`;
    writeFileSync(settingsFile, own);
    const again = s.run();
    assert.equal(again.status, 0, again.stderr);
    text = readFileSync(settingsFile, "utf8");
    assert.ok(text.startsWith(`${own}\n`));
    assert.equal(count(text, "ZIFFR_PACK_DRAFTS"), 1);
    assert.equal(count(text, "ZIFFR_MARKETPLACE_DEFAULT"), 0);
    assert.equal(count(text, "ZIFFR_MARKETPLACE_PUBLIC_KEY"), 1);
    assert.equal(mode(settingsFile), 0o600);
  } finally {
    s.done();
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
    assert.match(s.run().stdout, /starts with "Ziffr stack helper"/);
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
    assert.match(r.stdout, /also works over the\ninternet/);
    assert.doesNotMatch(s.logged(), /^days never$/m);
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
    assert.match(r.stdout, /Delete it at\s+http:\/\/localhost:5778, Settings, n8n API/);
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
    assert.match(readFileSync(join(s.dir, "assistant-settings.json"), "utf8"), /https:\/\/n8n\.example\.com\/mcp-server\/http/);
    // Who may sign in is restricted before the person is told to sign an assistant in.
    assert.ok(r.stdout.indexOf("Only trusted URLs") >= 0 && r.stdout.indexOf("Only trusted URLs") < r.stdout.indexOf("Your assistant"  + " -"));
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
    assert.equal(s.run({}, ["automations", own]).status, 0);
    assert.match(s.logged(), /^\.\/mine\.json$/m);
    assert.doesNotMatch(s.logged(), /linked|deeper/);
    assert.match(s.logged(), /^flows local \S+\/own$/m);
    assert.match(s.run({}, ["flows", join(s.dir, "none")]).stderr, /is not a folder/);
  } finally {
    s.done();
  }
});

const START = "Do you want to set this up? Type yes, no or cancel: ";
const EMAIL = "Type it, or cancel: ";
const PASSWORD = "Password, or cancel: ";
const YESNO = "Type yes, no or cancel: ";
const GOOD = "Good-password-1";
// Everything up to the first key question, and the answers to it and to Claude Code.
const questions = (key, claude) => [
  [START, "yes"], [EMAIL, "a@example.com"], [PASSWORD, GOOD], ["Once more: ", GOOD],
  [YESNO, key], ...(key === "yes" ? [["Type 1, 2, 3, 4 or cancel: ", "2"]] : []), [YESNO, claude],
];

test("only the words count: anything else asks again, and cancel or a closed input installs nothing", () => {
  const s = stack();
  try {
    const no = s.type([[START, ""], [START, "y"], [START, "Yes"], [START, "no"]]);
    assert.match(no.stdout, /Cancelled\. Nothing was installed\./);
    assert.equal(no.status, 1);
    assert.match(s.type([[START, "cancel"]]).stdout, /Nothing was installed/);
    assert.match(s.type([[START, null]]).stdout, /Nothing was installed/);
    for (const steps of [[[EMAIL, "cancel"]], [[EMAIL, "a@example.com"], [PASSWORD, "cancel"]], [[EMAIL, "a@example.com"], [PASSWORD, GOOD], ["Once more: ", GOOD], [YESNO, "yes"], ["4 or cancel: ", "5"], ["4 or cancel: ", "cancel"]]]) {
      assert.match(s.type([[START, "yes"], ...steps]).stdout, /Nothing was installed/);
    }
    assert.equal(existsSync(s.dir), false);
    assert.equal(s.logged(), "");
  } finally {
    s.done();
  }
});

test("the email and the password are asked again until they fit, and the password is never shown", () => {
  const s = stack();
  try {
    const r = s.type([[START, "yes"], [EMAIL, "nobody"], [EMAIL, "a@example.com"], [PASSWORD, "short"], [PASSWORD, GOOD], ["Once more: ", "Good-password-2"], [PASSWORD, GOOD], ["Once more: ", GOOD], [YESNO, "cancel"]]);
    assert.match(r.stdout, /That is not an email address[\s\S]*12 characters or more\. Try again\.[\s\S]*Those two did not match\. Try again\.[\s\S]*✓ Password set/);
    assert.doesNotMatch(r.stdout, /Good-password|short/);
  } finally {
    s.done();
  }
});

test("a whole run at a terminal ticks each step and keeps secrets out of the log; a later run asks nothing again", () => {
  const installer = `echo "installer: enter the setup code ABCD-EF12-GH34-JK56"
echo "link https://x.example/auth/verify?token=abc123"
echo "smtps://user:hunter2@mail.example.com:465 eyJhbGciOiJ9.payload.sig \\$2a\\$10\\$abcdefghij"
echo "started ok"
`;
  const s = stack({ withClaude: true, installer });
  try {
    const env = { PROGRESS: "t|t|t|11111111-1111-1111-1111-111111111111", NOT_YET: "2" };
    const r = s.type([...questions("yes", "yes"), ["Open the first page now? " + YESNO, "yes"]], env);
    assert.equal(r.status, 0, r.stdout);
    for (const line of [/✓ Downloaded/, /✓ Ziffr started/, /✓ Key created, works until \d{4}-\d\d-\d\d/, /✓ Claude Code connected/, /Type: ABCD-EF12-GH34-JK56/, /waiting for you to sign in/, /✓ Signed in/, /✓ You are the administrator/, /✓ Your Workspace is there/, /✓ All set/, /Try saying to Claude/]) assert.match(r.stdout, line);
    assert.match(s.logged(), /^opened http:\/\/localhost:8180$/m);
    assert.doesNotMatch(r.stdout, /Good-password|kkkkkkkk|started ok/);
    // No line of the script's own is wider than 64 columns (questions carry what is typed after them).
    for (const line of r.stdout.split("\n")) if (!/or cancel: |~|\/|\\/.test(line)) assert.ok([...line].length <= 64, line);
    const log = join(s.dir, "setup.log");
    const text = readFileSync(log, "utf8");
    assert.equal(mode(log), 0o600);
    assert.match(text, /started ok/);
    assert.doesNotMatch(text, /ABCD|setup code|abc123|hunter2|eyJ|\$2a|Good-password|kkkkkkkk/);
    assert.doesNotMatch(readFileSync(join(s.dir, "setup-answers"), "utf8"), /Good-password|hash/);
    assert.equal(mode(join(s.dir, "assistant-settings.json")), 0o600);
    // An image built on this machine is in no registry: only the missing one is fetched.
    assert.match(s.logged(), /^pull registry\/missing$/m);
    assert.doesNotMatch(s.logged(), /^pull here\/built$/m);
    const again = s.type([["Open the first page now? " + YESNO, "no"]], { PROGRESS: "f|f|f|", NOT_YET: "0", ZIFFR_STACK_HELPER_HOME: s.helper });
    assert.match(again.stdout, /Carrying on where you left off[\s\S]*✓ Questions answered/);
    assert.doesNotMatch(again.stdout, /Let your AI assistant|Do you use Claude Code/);
  } finally {
    s.done();
  }
});

test("a skipped key is not asked for again until finish, and a stop after installing says how to go on", () => {
  const s = stack();
  try {
    const done = { PROGRESS: "t|t|t|11111111-1111-1111-1111-111111111111" };
    const first = s.type(questions("no", "no"), done);
    assert.equal(first.status, 0, first.stdout);
    assert.match(first.stdout, /– No key for your assistant[\s\S]*– Skipped\. To connect one later/);
    const again = s.type([], done);
    assert.equal(again.status, 0, again.stdout);
    assert.doesNotMatch(again.stdout, /Let your AI assistant/);
    const finish = s.type([[YESNO, "cancel"]], done, ["finish"]);
    assert.match(finish.stdout, /Let your AI assistant[\s\S]*Stopped\. What is already installed stays\.\nContinue: sh dev-stack\.sh\nRemove: sh dev-stack\.sh remove/);
  } finally {
    s.done();
  }
});

test("a failed installer says what to do and where the log is, without its output", () => {
  const s = stack({ installer: 'echo "docker says boom"\nexit 1\n' });
  try {
    const r = s.run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Ziffr did not start\.\n.*run: sh dev-stack\.sh\nThe log:\n {2}~\/dir\/setup\.log/);
    assert.doesNotMatch(r.stdout + r.stderr, /boom/);
    assert.match(readFileSync(join(s.dir, "setup.log"), "utf8"), /boom/);
  } finally {
    s.done();
  }
});

test("remove needs a typed yes, deletes this stack only, and takes its entries out of the helper and Claude Code", () => {
  const s = stack({ withClaude: true });
  try {
    const first = s.type([...questions("yes", "yes"), ["Open the first page now? " + YESNO, "no"]], { PROGRESS: "t|t|t|11111111-1111-1111-1111-111111111111", NOT_YET: "1" });
    assert.equal(first.status, 0, first.stdout);
    const file = join(s.helper, "settings.json");
    const settings = JSON.parse(readFileSync(file, "utf8"));
    settings.targets.other = { n8nUrl: "https://n8n.example.com", n8nApiKey: "OTHER" };
    writeFileSync(file, JSON.stringify(settings));
    assert.match(s.run({}, ["remove"]).stderr, /needs a typed yes/);
    for (const answer of ["no", "cancel", null]) {
      assert.match(s.type([[YESNO, answer]], {}, ["remove"]).stdout, /Cancelled\. Nothing was removed\./);
    }
    assert.ok(existsSync(join(s.dir, "compose.yml")));
    writeFileSync(join(s.dir, "mine.txt"), "keep");
    const r = s.type([["Delete the stack? " + YESNO, "yes"], ["from Claude Code too? " + YESNO, "yes"]], {}, ["remove"]);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /✓ Stack helper settings for this stack removed[\s\S]*✓ Containers and data removed[\s\S]*✓ Removed from Claude Code[\s\S]*Files of your own are left in/);
    assert.match(s.logged(), /^down$/m);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8")).targets), ["other"]);
    assert.equal(existsSync(join(s.root, "claude", "ziffr-dev")), false);
    assert.deepEqual(readdirSync(s.dir).filter((f) => f !== "automations"), ["mine.txt"]);
    assert.match(s.run({}, ["remove"]).stdout, /Nothing to remove/);
  } finally {
    s.done();
  }
});

test("at a terminal a server asks for its mail server and offers no key without an end", () => {
  const s = stack();
  try {
    const r = s.type([
      [START, "yes"], [EMAIL, "a@example.com"], [PASSWORD, GOOD], ["Once more: ", GOOD], [YESNO, "yes"], ["3 or cancel: ", "4"], ["3 or cancel: ", "3"], [YESNO, "no"],
      ["Add your mail server now? " + YESNO, "yes"], [EMAIL, "nonsense"], [EMAIL, "smtps://u:hunter2@mail.example.com:465"], [EMAIL, "Ziffr <z@example.com>"],
      ["Is it set? " + YESNO, "yes"],
    ], { PROGRESS: "t|t|t|11111111-1111-1111-1111-111111111111" }, ["ziffr.example.com", "n8n.example.com"]);
    assert.equal(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /until you delete|hunter2/);
    assert.match(r.stdout, /Step 4 of 5 · Protect n8n[\s\S]*Step 5 of 5 · Your assistant/);
    assert.match(readFileSync(join(s.dir, "setup-answers"), "utf8"), /^trusted=yes$/m);
  } finally {
    s.done();
  }
});

const READY = { PROGRESS: "t|t|t|11111111-1111-1111-1111-111111111111" };
// A stack set up without questions, with Claude Code connected.
const installed = (s, env = {}) => {
  const r = s.run({ ZIFFR_DEV_ASSISTANT: "yes", ...env });
  assert.equal(r.status, 0, r.stderr);
};
const DELETE = ["Delete the stack? " + YESNO, "yes"];
const CLAUDE_TOO = ["from Claude Code too? " + YESNO, "yes"];
const targets = (s) => Object.keys(JSON.parse(readFileSync(join(s.helper, "settings.json"), "utf8")).targets);

test("remove leaves a normal installation alone, untouched", () => {
  const s = stack();
  try {
    mkdirSync(s.dir);
    chmodSync(s.dir, 0o755);
    const env = join(s.dir, ".env");
    // As install.sh leaves it, automation and all; and a developer marker without a project name.
    for (const text of ["ZIFFR_AUTOMATION_OWNER_EMAIL='a@example.com'\nCOMPOSE_PROJECT_NAME=ziffr\n", '# A developer stack (docker/README.md, "A developer stack").\nZIFFR_AUTOMATION_OWNER_EMAIL=\'a@example.com\'\n']) {
      writeFileSync(env, text);
      writeFileSync(join(s.dir, "compose.yml"), "services: {}\n");
      const r = s.type([], {}, ["remove"]);
      assert.equal(r.status, 0, r.stdout);
      assert.match(r.stdout, /Nothing to remove/);
      assert.equal(readFileSync(env, "utf8"), text);
      assert.deepEqual(readdirSync(s.dir).sort(), [".env", "compose.yml"]);
      assert.equal(mode(s.dir), 0o755);
    }
    assert.equal(s.logged(), "");
  } finally {
    s.done();
  }
});

test("remove names the project and its files to Docker, whatever the shell says", () => {
  const s = stack();
  try {
    installed(s);
    const r = s.type([DELETE], { COMPOSE_FILE: "/else/compose.yml", COMPOSE_ENV_FILES: "/else/env", COMPOSE_DISABLE_ENV_FILE: "1", COMPOSE_PROJECT_NAME: "else" }, ["remove"]);
    assert.equal(r.status, 0, r.stdout);
    const { dir } = s;
    assert.equal(readFileSync(join(s.root, "log.down"), "utf8"), `compose -p ziffr-dev --project-directory ${dir} --env-file ${dir}/.env -f ${dir}/compose.yml -f ${dir}/compose.override.yml down -v --remove-orphans env=\n`);
  } finally {
    s.done();
  }
});

test("remove keeps saved automations and names them and the backups", () => {
  const s = stack();
  try {
    installed(s);
    mkdirSync(join(s.dir, "automations"), { recursive: true });
    writeFileSync(join(s.dir, "automations", "mine.json"), "{}");
    mkdirSync(join(s.helper, "backups", "dev"), { recursive: true });
    const r = s.type([DELETE], {}, ["remove"]);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /automations folder are kept[\s\S]*Your automations are kept in:\n {4}~\/dir\/automations[\s\S]*Backups the stack helper made are kept in:\n {4}~\/helper\/backups\/dev/);
    assert.doesNotMatch(r.stdout, /Files of your own/);
    assert.deepEqual(readdirSync(s.dir), ["automations"]);
    assert.deepEqual(readdirSync(join(s.dir, "automations")), ["mine.json"]);
  } finally {
    s.done();
  }
});

test("remove asks about the backups by name, keeps them unless yes, and clears what a cut-off update left", () => {
  for (const answer of ["no", "yes"]) {
    const s = stack();
    try {
      installed(s);
      mkdirSync(join(s.dir, "backups", "2026-01-01-000000"), { recursive: true });
      for (const name of [".update.lock", ".update.AbC123"]) mkdirSync(join(s.dir, name));
      writeFileSync(join(s.dir, ".update.lock", "pid"), "1");
      writeFileSync(join(s.dir, ".update-in-progress"), "1.0.0");
      const r = s.type([DELETE, ["Delete these backups too? " + YESNO, answer]], {}, ["remove"]);
      assert.equal(r.status, 0, r.stdout);
      assert.match(r.stdout, /with your data and keys, are in:\r?\n {4}~\/dir\/backups/);
      if (answer === "yes") assert.equal(existsSync(s.dir), false);
      else {
        assert.match(r.stdout, /Backups with your data and keys are kept in:\r?\n {4}~\/dir\/backups/);
        assert.doesNotMatch(r.stdout, /Files of your own/);
        assert.deepEqual(readdirSync(s.dir), ["backups"]);
      }
    } finally {
      s.done();
    }
  }
});

test("another stack on the same ports neither uses nor removes this one's helper entry and Claude Code entries", () => {
  const s = stack({ withClaude: true });
  try {
    installed(s);
    const other = join(s.root, "other");
    const settings = readFileSync(join(s.helper, "settings.json"), "utf8");
    const second = s.run({ ZIFFR_DIR: other, ZIFFR_DEV_ASSISTANT: "yes", ...READY });
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /entry of another stack/);
    assert.equal(readFileSync(join(s.helper, "settings.json"), "utf8"), settings);
    const r = s.type([DELETE], { ZIFFR_DIR: other }, ["remove"]);
    assert.equal(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /Claude Code is connected|settings for this stack removed/);
    assert.deepEqual(targets(s), ["dev"]);
    assert.deepEqual(readdirSync(join(s.root, "claude")).sort(), ["n8n-dev", "ziffr-dev", "ziffr-stack"]);
    // The first one still knows its own.
    const own = s.type([DELETE, CLAUDE_TOO], {}, ["remove"]);
    assert.match(own.stdout, /settings for this stack removed[\s\S]*Removed from Claude Code/);
    assert.deepEqual(readdirSync(join(s.root, "claude")), []);
  } finally {
    s.done();
  }
});

test("only Claude Code entries of user scope are offered for removal", () => {
  const s = stack({ withClaude: true });
  try {
    installed(s);
    const r = s.type([DELETE], { SCOPE: "Local" }, ["remove"]);
    assert.equal(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /Claude Code is connected/);
    assert.equal(readdirSync(join(s.root, "claude")).length, 3);
  } finally {
    s.done();
  }
});

test("Ctrl-C during removal says so, and remove can be run again", () => {
  const s = stack();
  try {
    installed(s);
    const stopped = s.type([DELETE, ["hanging", "\u0003"]], { HANG: "1" }, ["remove"]);
    assert.match(stopped.stdout, /Partly removed\. Run remove again\./);
    assert.ok(existsSync(join(s.dir, ".env")));
    assert.match(s.type([DELETE], {}, ["remove"]).stdout, /Removed\./);
    assert.equal(existsSync(s.dir), false);
  } finally {
    s.done();
  }
});

test("without compose.yml remove stops and keeps the settings", () => {
  const s = stack();
  try {
    installed(s);
    rmSync(join(s.dir, "compose.yml"));
    const r = s.type([], {}, ["remove"]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /compose\.yml is missing, so nothing was removed\./);
    assert.ok(existsSync(join(s.dir, ".env")));
    assert.deepEqual(targets(s), ["dev"]);
  } finally {
    s.done();
  }
});

test("the setup code is not shown when the output goes into a pipe", () => {
  const s = stack();
  try {
    const env = { PROGRESS: "t|f|f|11111111-1111-1111-1111-111111111111" };
    // Signed in with a Workspace, nobody administrator yet: the script waits, so it is stopped there.
    const r = s.type([...questions("no", "no"), ["Open the first page now? " + YESNO, "cancel"]], env, [], true);
    assert.doesNotMatch(r.stdout, /ABCD-EF12/);
    assert.match(r.stdout, /Type your setup code\. To read it:/);
  } finally {
    s.done();
  }
});

test("an existing stack is backed up before a newer script moves it, never moved back, and told of a newer release", () => {
  const s = stack({ version: "9.8.7" });
  try {
    assert.equal(s.run().status, 0);
    assert.match(readFileSync(join(s.dir, ".env"), "utf8"), /^ZIFFR_INSTALL_KIND=developer$/m);
    const compose = (v) => writeFileSync(join(s.dir, "compose.yml"), `    image: \${ZIFFR_IMAGE:-ghcr.io/ziffr/ziffr:${v}@sha256:abc}\n`);
    compose("9.8.0");
    const older = s.run({ LATEST: "9.9.0" });
    assert.equal(older.status, 0, older.stderr);
    assert.match(s.logged(), /^update 9\.8\.7$/m);
    assert.match(older.stdout, /Ziffr 9\.9\.0 is available \(you have 9\.8\.7\)/);
    compose("10.0.0");
    const before = s.logged();
    const newer = s.run();
    assert.equal(newer.status, 0, newer.stderr);
    assert.match(newer.stdout, /It stays on 10\.0\.0/);
    assert.doesNotMatch(s.logged().slice(before.length), /install\.sh|compose\.yml|update /);
    assert.doesNotMatch(newer.stdout, /is available/);
  } finally {
    s.done();
  }
});

test("an update.sh that the signed release does not name is not run", () => {
  const s = stack({ version: "9.8.7" });
  try {
    assert.equal(s.run().status, 0);
    writeFileSync(join(s.dir, "compose.yml"), `    image: \${ZIFFR_IMAGE:-ghcr.io/ziffr/ziffr:9.8.0}\n`);
    const script = join(s.root, "src", "dev-stack.sh");
    writeFileSync(script, readFileSync(script, "utf8").replace(/^ZIFFR_RELEASE_KEY=""$/m, 'ZIFFR_RELEASE_KEY="ssh-ed25519 fakekey"'));
    const r = s.run();
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /could not be checked/);
    assert.doesNotMatch(s.logged(), /^update /m);
    assert.ok(!existsSync(join(s.dir, "update.sh")));
  } finally {
    s.done();
  }
});
