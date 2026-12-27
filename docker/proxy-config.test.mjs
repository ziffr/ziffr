// Run with `node --test docker/proxy-config.test.mjs`. What `docker compose up -d` must do by itself for the compose file
// of the self-hosted Installation: start the proxy again when its Caddyfile or the number of page processes changes, and
// wait cleanly for every service that keeps running.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
const block = (from, to) => compose.slice(compose.indexOf(from), compose.indexOf(to));

test("the proxy carries the hash of its Caddyfile and what else decides its sites", () => {
  const hash = createHash("sha256").update(block("\n  caddyfile:\n", "\nnetworks:\n")).digest("hex").slice(0, 12);
  const settings = "${ZIFFR_PAGE_PROCESSES:-0}-${COMPOSE_PROFILES:-}-${ZIFFR_DOMAIN:-}-${ZIFFR_AUTOMATION_DOMAIN:-}-${ZIFFR_AUTOMATION_PUBLIC:-}${ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH:+-owner}";
  const label = `net.ziffr.caddyfile: "${hash}-${settings}"`;
  // Compose does not look into `configs:` to decide what to start again; a changed label it does see.
  assert.ok(block("\n  proxy:\n", "\n  mail:\n").includes(label), `The Caddyfile changed: set the label of proxy to ${label}`);
});

test("the page processes run the image's health check", () => {
  // Without one, `docker compose up --wait` fails as soon as there are any.
  assert.match(block("\n  pages:\n", "\n  pdf:\n"), /^    healthcheck: \{ disable: false \}$/m);
});

test("init is given every Automation setting that decides what is opened, also from the command line", () => {
  // Without PUBLIC, `ZIFFR_AUTOMATION_PUBLIC=hooks docker compose up -d` would publish the editor.
  for (const name of ["ZIFFR_AUTOMATION_DOMAIN", "ZIFFR_AUTOMATION_PUBLIC", "ZIFFR_HTTPS_PORT"]) {
    assert.match(block("\n  init:\n", "\n  db:\n"), new RegExp(`^      ${name}: \\$\\{${name}:-`, "m"));
  }
});
