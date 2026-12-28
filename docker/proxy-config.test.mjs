// Run with `node --test docker/proxy-config.test.mjs`. What `docker compose up -d` must do by itself for the compose file
// of the self-hosted Installation: start the proxy again when its Caddyfile or the number of page processes changes, and
// wait cleanly for every service that keeps running.
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
const block = (from, to) => compose.slice(compose.indexOf(from), compose.indexOf(to));

test("the proxy carries the hash of its Caddyfile and what else decides its sites", () => {
  const hash = createHash("sha256").update(block("\n  caddyfile:\n", "\nnetworks:\n")).digest("hex").slice(0, 12);
  // The sites init.mjs writes can change without the Caddyfile changing (an upgrade): their source counts too.
  const init = readFileSync(new URL("./init.mjs", import.meta.url), "utf8");
  const start = init.indexOf("function automationSettings(");
  const sites = createHash("sha256").update(init.slice(start, init.indexOf("\n}\n", start) + 3)).digest("hex").slice(0, 12);
  const settings = "${ZIFFR_PAGE_PROCESSES:-0}-${COMPOSE_PROFILES:-}-${ZIFFR_DOMAIN:-}-${ZIFFR_AUTOMATION_DOMAIN:-}-${ZIFFR_AUTOMATION_PUBLIC:-}-${ZIFFR_HTTPS_PORT:-443}${ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH:+-owner}-${ZIFFR_AUTOMATION_OWNER:-}-${ZIFFR_AUTOMATION_EDITOR_URL:-}-${ZIFFR_AUTOMATION_WEBHOOK_URL:-}";
  const label = `net.ziffr.caddyfile: "${hash}-${settings}-${sites}"`;
  // Compose does not look into `configs:` to decide what to start again; a changed label it does see.
  assert.ok(block("\n  proxy:\n", "\n  mail:\n").includes(label), `The Caddyfile or the generated sites changed: set the label of proxy to ${label}`);
});

test("the page processes run the image's health check", () => {
  // Without one, `docker compose up --wait` fails as soon as there are any.
  assert.match(block("\n  pages:\n", "\n  pdf:\n"), /^    healthcheck: \{ disable: false \}$/m);
});

test("init is given every Automation setting that decides what is opened, also from the command line", () => {
  // Without PUBLIC, `ZIFFR_AUTOMATION_PUBLIC=hooks docker compose up -d` would publish the editor.
  for (const name of ["ZIFFR_AUTOMATION_DOMAIN", "ZIFFR_AUTOMATION_PUBLIC", "ZIFFR_AUTOMATION_OWNER", "ZIFFR_AUTOMATION_EDITOR_URL", "ZIFFR_AUTOMATION_WEBHOOK_URL", "ZIFFR_AUTOMATION_HOOKS_PORT", "ZIFFR_HTTPS_PORT"]) {
    assert.match(block("\n  init:\n", "\n  db:\n"), new RegExp(`^      ${name}: \\$\\{${name}:-`, "m"));
  }
});

test("the tunnel is off unless asked for, and ngrok finds nothing but the hooks-only port", () => {
  const gate = block("\n  tunnel-gate:\n", "\n  tunnel:\n    profiles");
  const ngrok = block("\n  tunnel:\n    profiles", "\n  automation-ca:\n");
  assert.match(ngrok, /^    profiles: \[tunnel\]$/m);
  assert.match(gate, /^    profiles: \[tunnel\]$/m);
  assert.match(ngrok, /image: ngrok\/ngrok:\d+\.\d+\.\d+-alpine@sha256:[0-9a-f]{64}$/m);
  assert.match(ngrok, /^    networks: \[tunnel\]$/m);
  assert.match(ngrok, / tunnel-gate:8679$/m);
  assert.doesNotMatch(ngrok, /ports:|env_file|volumes:/);
  assert.match(gate, /ZIFFR_GATE_HOOKS_ONLY: "1"/);
  // No other service joins that network.
  assert.equal(compose.match(/networks: \[[^\]]*\btunnel\b[^\]]*\]/g)?.length, 2);
  const relay = readFileSync(new URL("./automation-gate.mjs", import.meta.url), "utf8");
  assert.match(relay, /for \(const port of hooksOnly \? \[\] :/);
  assert.match(relay, /const hooksPort = hooksOnly \? 8679 : 8678;/);
  // The tunnel's port is published nowhere.
  assert.doesNotMatch(compose, /ports:.*8679/);
});

test("the installer opens a tunnel only on purpose, never because a token is in the environment", () => {
  const installer = readFileSync(new URL("./install.sh", import.meta.url), "utf8");
  const start = installer.indexOf("choose_tunnel() {");
  const fn = installer.slice(start, installer.indexOf("\n}\n", start) + 3);
  // Without a terminal: the environment alone decides.
  const unattended = (env) => spawnSync("sh", ["-euc", `say() { :; }; fail() { echo "$1" >&2; exit 1; }\n${fn}\nchoose_tunnel; printf '%s' "$ngrok_token"`], {
    env: { PATH: process.env.PATH, ZIFFR_NONINTERACTIVE: "1", ...env }, encoding: "utf8",
  });
  assert.equal(unattended({ NGROK_AUTHTOKEN: "tok_1" }).stdout, "");
  assert.equal(unattended({ NGROK_AUTHTOKEN: "tok_1", NGROK_TUNNEL: "no" }).stdout, "");
  assert.equal(unattended({ NGROK_AUTHTOKEN: "tok_1", NGROK_TUNNEL: "yes" }).stdout, "tok_1");
  assert.equal(unattended({ NGROK_TUNNEL: "yes" }).status, 1);
  // With a terminal: nothing is offered as the default, and a token that is set is used only after a yes (default no).
  assert.match(fn, /ask_secret "ngrok authtoken \(empty for no tunnel\)" ""\)/);
  assert.match(fn, /Open a public tunnel with it\? y\/N" "N"\)/);
  assert.equal(installer.match(/NGROK_AUTHTOKEN:-\}" *\)/g), null);
});

test("the installer makes Automation's owner before a tunnel, and the agent's own API stays in its container", () => {
  const installer = readFileSync(new URL("./install.sh", import.meta.url), "utf8");
  assert.match(installer, /choose_tunnel\n[\s\S]*?ask_owner\n\s+if \[ -z "\$automation_email" \]; then[\s\S]*?ngrok_token=""/);
  const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
  assert.match(compose, /web_addr: 127\.0\.0\.1:4040[\s\S]*?--config=\/tmp\/ngrok\.yml/);
});
