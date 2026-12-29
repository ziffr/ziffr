// The settings docker/init.mjs writes for each service (spec 0015): the files the services of a self-hosted
// Installation read. The script runs as it is, on a folder of its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Only the image's init service runs as root; here the change of owner is left out.
const noChown = "data:text/javascript,import fs from 'node:fs'; import m from 'node:module'; fs.chownSync = () => {}; m.syncBuiltinESMExports();";

function migrateSettings(env) {
  const dir = mkdtempSync(join(tmpdir(), "ziffr-init-"));
  try {
    const run = spawnSync(process.execPath, ["--import", noChown, fileURLToPath(new URL("./init.mjs", import.meta.url))], { env: { PATH: process.env.PATH, ZIFFR_KEYS_DIR: dir, ...env }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return readFileSync(join(dir, "migrate.env"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the job that fills the demo is told where nothing may fill it", () => {
  const settings = migrateSettings({ ZIFFR_DEMO: "0", ZIFFR_SHOWCASE_ONLY: "1" });
  assert.match(settings, /export ZIFFR_SHOWCASE_ONLY=.?1/);
  assert.match(settings, /export ZIFFR_DEMO=.?0/);
  assert.doesNotMatch(migrateSettings({ ZIFFR_DEMO: "0" }), /ZIFFR_SHOWCASE_ONLY/);
});

/** Runs init on folders of its own and hands the written files to `check`; `again` runs it once more with other settings. */
function withInit(env, check) {
  const dir = mkdtempSync(join(tmpdir(), "ziffr-init-"));
  const run = (vars) => spawnSync(process.execPath, ["--import", noChown, fileURLToPath(new URL("./init.mjs", import.meta.url))], { env: { PATH: process.env.PATH, ZIFFR_KEYS_DIR: dir, ZIFFR_AUTOMATION_DIR: dir, ZIFFR_PROXY_SITES_DIR: dir, ...vars }, encoding: "utf8" });
  const read = (file) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8") : null);
  try {
    check({ result: run(env), read, again: run });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const value = (text, name) => new RegExp(`export ${name}='([^']*)'`).exec(text)?.[1];
const hash = `$2b$10$${"a".repeat(53)}`;

test("with Automation off nothing is written for it and its settings do not reach the app", () => {
  withInit({ ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: hash }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read("automation.env"), null);
    assert.equal(read("automation.caddy"), null);
    assert.doesNotMatch(read("app.env"), /AUTOMATION|NODE_EXTRA_CA_CERTS/);
  });
});

test("without a domain Automation is inside the stack and on this machine, with the stack's own authority", () => {
  withInit({ COMPOSE_PROFILES: "pdf, automation", ZIFFR_PDF_DIR: tmpdir(), ZIFFR_WEBHOOK_PRIVATE_HOSTS: "nas.lan, automation.internal" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    const app = read("app.env");
    assert.equal(value(app, "ZIFFR_AUTOMATION_URL"), "http://localhost:5678");
    assert.equal(value(app, "ZIFFR_AUTOMATION_HOOKS_PORT"), "5680");
    assert.equal(value(app, "ZIFFR_AUTOMATION_ZIFFR_URL"), "https://ziffr.internal:8443");
    assert.equal(value(app, "ZIFFR_AUTOMATION_SEND_URL"), "https://automation.internal");
    assert.equal(value(app, "ZIFFR_WEBHOOK_PRIVATE_HOSTS"), "nas.lan,automation.internal");
    assert.equal(value(app, "NODE_EXTRA_CA_CERTS"), "/ca/root.crt");
    const own = read("automation.env");
    assert.equal(value(own, "WEBHOOK_URL"), "https://automation.internal/");
    assert.equal(value(own, "N8N_SECURE_COOKIE"), "false");
    // The MCP server for the owner's assistant is off unless asked for (spec 0142).
    assert.equal(value(own, "N8N_MCP_MANAGED_BY_ENV"), "true");
    assert.equal(value(own, "N8N_MCP_ACCESS_ENABLED"), "false");
    assert.match(value(own, "N8N_ENCRYPTION_KEY"), /^[0-9a-f]{64}$/);
    // None of Ziffr's secrets.
    assert.doesNotMatch(own, /SUPABASE|ZIFFR_|JWT|PGPASSWORD/);
    const sites = read("automation.caddy");
    assert.match(sites, /https:\/\/automation\.internal:8443 \{/);
    assert.match(sites, /https:\/\/ziffr\.internal:8443 \{/);
    // Nothing for it on a published port.
    assert.doesNotMatch(sites, /automation\.internal \{/);
    // The way Ziffr's Webhooks take is webhooks and forms only, never the editor or n8n's first-account set-up.
    assert.match(sites, /https:\/\/automation\.internal:8443 \{\n\t@hooks path \/webhook\/\* \/webhook-waiting\/\* \/form\/\* \/form-waiting\/\*\n\thandle @hooks \{\n\t\treverse_proxy automation:5678\n\t\}\n\thandle \{\n\t\trespond 404/);
    assert.doesNotMatch(sites, /webhook-test/);
    assert.equal(read("ca-needed"), "");
  });
});

test("Automation's MCP server is on only when the setting says so", () => {
  for (const [given, enabled] of [["on", "true"], [" ON ", "true"], ["off", "false"], ["", "false"]]) {
    withInit({ COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_MCP: given }, ({ result, read }) => {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(value(read("automation.env"), "N8N_MCP_ACCESS_ENABLED"), enabled, given);
      assert.doesNotMatch(read("app.env"), /AUTOMATION_MCP/);
    });
  }
  withInit({ COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_MCP: "true" }, ({ result }) => {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ZIFFR_AUTOMATION_MCP must be/);
  });
});

test("with a domain the editor is public only once an owner account is set", () => {
  const base = { COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_SMTP_URL: "smtp://mail.example.com:25" };
  withInit(base, ({ result, read, again }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /can claim it/);
    // Webhooks and forms are served publicly before there is an owner account; the editor, API, MCP and owner set-up are not.
    const closed = read("automation.caddy");
    assert.match(closed, /https:\/\/automation\.ziffr\.example\.com \{\n\t@hooks path \/webhook\/\* \/webhook-waiting\/\* \/form\/\* \/form-waiting\/\*\n\thandle @hooks \{\n\t\treverse_proxy automation:5678\n\t\}\n\thandle \{\n\t\trespond 404/);
    assert.doesNotMatch(closed, /https:\/\/automation\.ziffr\.example\.com \{\n\trespond \/rest/);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_URL"), "http://localhost:5678");
    assert.equal(read("ca-needed"), null);

    assert.equal(again({ ...base, ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: hash }).status, 0);
    assert.match(read("automation.caddy"), /https:\/\/automation\.ziffr\.example\.com \{\n\trespond \/rest\/owner\/setup\* 404\n\treverse_proxy/);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_URL"), "https://automation.ziffr.example.com");
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_ZIFFR_URL"), "https://ziffr.example.com");
    assert.equal(value(read("automation.env"), "N8N_INSTANCE_OWNER_MANAGED_BY_ENV"), "true");
    assert.doesNotMatch(read("app.env"), /OWNER|\$2b/);

    // Switched off again: the files go.
    assert.equal(again({ ...base, COMPOSE_PROFILES: "" }).status, 0);
    assert.equal(read("automation.caddy"), null);
    assert.equal(read("automation.env"), null);
  });
});

test("public hooks only: webhooks and forms, the editor stays private", () => {
  withInit({ COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_AUTOMATION_DOMAIN: "flows.example.com", ZIFFR_AUTOMATION_PUBLIC: "hooks", ZIFFR_HTTPS_PORT: "8443" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    const sites = read("automation.caddy");
    assert.match(sites, /https:\/\/flows\.example\.com \{\n\t@hooks path \/webhook\/\* \/webhook-waiting\/\* \/form\/\* \/form-waiting\/\*/);
    assert.match(sites, /respond 404/);
    assert.equal(value(read("automation.env"), "WEBHOOK_URL"), "https://flows.example.com:8443/");
    assert.equal(value(read("automation.env"), "N8N_EDITOR_BASE_URL"), "http://localhost:5678");
  });
});

test("an editor address of its own sets the link and n8n's address, with a secure cookie over https", () => {
  const base = { COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_AUTOMATION_PUBLIC: "hooks" };
  for (const [given, url, secure] of [["https://Box.tail.example:8443/", "https://box.tail.example:8443", "true"], ["http://10.0.0.5:5678", "http://10.0.0.5:5678", "false"]]) {
    withInit({ ...base, ZIFFR_AUTOMATION_EDITOR_URL: given }, ({ result, read }) => {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_URL"), url);
      assert.equal(value(read("automation.env"), "N8N_EDITOR_BASE_URL"), url);
      assert.equal(value(read("automation.env"), "N8N_SECURE_COOKIE"), secure);
      assert.equal(value(read("automation.env"), "WEBHOOK_URL"), "https://automation.ziffr.example.com/");
      assert.doesNotMatch(read("app.env"), /AUTOMATION_EDITOR_URL/);
    });
  }
});

/** An n8n database with one owner user as given (null: none), in a folder of its own. Its settings row always says "set up". */
function n8nData(owner) {
  const dir = mkdtempSync(join(tmpdir(), "ziffr-n8n-data-"));
  const db = new DatabaseSync(join(dir, "database.sqlite"));
  db.exec("create table settings (key text primary key, value text)");
  db.exec("insert into settings values ('userManagement.isInstanceOwnerSetUp', 'true')");
  db.exec(`create table "user" ("roleSlug" text, kind text, "lastActiveAt" text, password text)`);
  if (owner) db.prepare(`insert into "user" values ('global:owner', ?, ?, ?)`).run(owner.kind ?? "person", owner.lastActiveAt ?? null, owner.password ?? null);
  db.close();
  return dir;
}

test("an owner account that exists opens the editor, and no account refuses the start", () => {
  const base = { COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_AUTOMATION_OWNER: "exists" };
  const claimed = n8nData({ password: "x" });
  const active = n8nData({ lastActiveAt: "2026-01-01" });
  // What a reset leaves: an owner without password or visit, while the settings row may still say "set up".
  const reset = n8nData({});
  const service = n8nData({ kind: "service", password: "x" });
  const fresh = n8nData(null);
  const empty = mkdtempSync(join(tmpdir(), "ziffr-n8n-data-"));
  const broken = mkdtempSync(join(tmpdir(), "ziffr-n8n-data-"));
  writeFileSync(join(broken, "database.sqlite"), "not a database");
  try {
    withInit({ ...base, ZIFFR_AUTOMATION_DATA_DIR: active }, ({ result }) => assert.equal(result.status, 0, result.stderr));
    withInit({ ...base, ZIFFR_AUTOMATION_DATA_DIR: claimed }, ({ result, read }) => {
      assert.equal(result.status, 0, result.stderr);
      assert.match(read("automation.caddy"), /https:\/\/automation\.ziffr\.example\.com \{\n\trespond \/rest\/owner\/setup\* 404\n\treverse_proxy/);
      assert.equal(value(read("automation.env"), "N8N_SECURE_COOKIE"), "true");
      assert.doesNotMatch(read("automation.env"), /N8N_INSTANCE_OWNER/);
    });
    for (const ZIFFR_AUTOMATION_DATA_DIR of [reset, service, fresh, empty, broken]) {
      withInit({ ...base, ZIFFR_AUTOMATION_DATA_DIR }, ({ result, read }) => {
        assert.equal(result.status, 1);
        assert.match(result.stderr, /no owner account yet/);
        assert.equal(read("automation.caddy"), null);
      });
    }
    // Where the editor would not be opened anyway, there is nothing to check.
    withInit({ ...base, ZIFFR_AUTOMATION_PUBLIC: "hooks", ZIFFR_AUTOMATION_DATA_DIR: empty }, ({ result }) => assert.equal(result.status, 0, result.stderr));
  } finally {
    for (const dir of [claimed, active, reset, service, fresh, empty, broken]) rmSync(dir, { recursive: true, force: true });
  }
});

test("wrong Automation settings stop the start", () => {
  const on = { COMPOSE_PROFILES: "automation" };
  for (const bad of [
    { ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com" },
    { ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: "secret" },
    { ZIFFR_AUTOMATION_DOMAIN: "automation.example.com" },
    { ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_AUTOMATION_DOMAIN: "ziffr.example.com" },
    { ZIFFR_DOMAIN: "ziffr.example.com", ZIFFR_AUTOMATION_DOMAIN: "a b {" },
    { ZIFFR_AUTOMATION_PUBLIC: "off" },
    { ZIFFR_SHOWCASE_ONLY: "1" },
    { ZIFFR_AUTOMATION_OWNER: "yes" },
    ...["ftp://a.example", "a.example", "https://user:pw@a.example", "https://a.example/editor", "https://a.example?x=1", "https://a.example#x", "https://"].map((u) => ({ ZIFFR_AUTOMATION_EDITOR_URL: u })),
  ]) {
    withInit({ ...on, ...bad }, ({ result }) => assert.equal(result.status, 1, JSON.stringify(bad)));
  }
});

test("with another HTTPS port the address for Automation keeps it, and the proxy answers there inside the stack", () => {
  const base = { COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com" };
  withInit({ ...base, ZIFFR_HTTPS_PORT: "9443" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_ZIFFR_URL"), "https://ziffr.example.com:9443");
    assert.match(read("automation.caddy"), /https:\/\/ziffr\.example\.com:9443 \{\n\timport ziffr\n\}/);
  });
  withInit(base, ({ read }) => assert.doesNotMatch(read("automation.caddy"), /import ziffr/));
  for (const port of ["80", "8000", "1 {"]) withInit({ ...base, ZIFFR_HTTPS_PORT: port }, ({ result }) => assert.equal(result.status, 1, port));
});

test("a password for the Automation owner in the settings stops the start: only its hash belongs there", () => {
  for (const COMPOSE_PROFILES of ["automation", ""]) {
    withInit({ COMPOSE_PROFILES, ZIFFR_AUTOMATION_OWNER_PASSWORD: "a-long-password" }, ({ result, read }) => {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /only its hash, ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH/);
      assert.doesNotMatch(result.stderr, /a-long-password/);
      assert.equal(read("app.env"), null);
    });
  }
});

test("the hooks-only port and the public webhook address: what a tunnel or own proxy uses", () => {
  withInit({ COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_WEBHOOK_URL: "https://hooks.example.org/" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.match(read("automation.caddy"), /\nhttp:\/\/:8678 \{\n\t@hooks path/);
    assert.equal(value(read("automation.env"), "WEBHOOK_URL"), "https://hooks.example.org/");
    assert.equal(value(read("automation.env"), "N8N_EDITOR_BASE_URL"), "http://localhost:5678");
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), "https://hooks.example.org");
  });
  for (const bad of ["http://hooks.example.org", "https://user:pw@hooks.example.org", "https://hooks.example.org/path"]) {
    withInit({ COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_WEBHOOK_URL: bad }, ({ result }) => assert.notEqual(result.status, 0, bad));
  }
});

test("public none: no public site at all, and the start says what is open otherwise", () => {
  const base = { COMPOSE_PROFILES: "automation", ZIFFR_DOMAIN: "ziffr.example.com" };
  withInit({ ...base, ZIFFR_AUTOMATION_OWNER_EMAIL: "o@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: `$2b$10$${"a".repeat(53)}`, ZIFFR_AUTOMATION_PUBLIC: "none" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(read("automation.caddy"), /\nhttps:\/\/automation\.ziffr\.example\.com(:443)? \{/);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), "");
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_URL"), "http://localhost:5678");
    assert.doesNotMatch(result.stderr, /PUBLIC at/);
  });
  withInit(base, ({ result }) => assert.match(result.stderr, /form is PUBLIC at https:\/\/automation\.ziffr\.example\.com.*ZIFFR_AUTOMATION_PUBLIC=none/));
});

test("the Start-up page learns that there is an owner and whether n8n's MCP server is on, and no secret", () => {
  withInit({ COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: hash, ZIFFR_AUTOMATION_MCP: "on" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    const app = read("app.env");
    assert.equal(value(app, "ZIFFR_STARTUP_N8N_ACCOUNT"), "1");
    assert.equal(value(app, "ZIFFR_STARTUP_N8N_MCP"), "1");
    assert.doesNotMatch(app, /a@example\.com|\$2b\$/);
  });
  withInit({ COMPOSE_PROFILES: "automation" }, ({ read }) => assert.doesNotMatch(read("app.env"), /ZIFFR_STARTUP/));
});

test("the tunnel profile needs Automation and a token, and the token is written and shown nowhere", () => {
  for (const bad of [{ COMPOSE_PROFILES: "automation,tunnel" }, { COMPOSE_PROFILES: "tunnel", NGROK_AUTHTOKEN: "tok_123" }]) {
    withInit(bad, ({ result, read }) => {
      assert.equal(result.status, 1, JSON.stringify(bad));
      assert.match(result.stderr, /`tunnel` profile needs/);
      assert.equal(read("app.env"), null);
    });
  }
  const owned = { COMPOSE_PROFILES: "automation,tunnel", ZIFFR_AUTOMATION_OWNER_EMAIL: "a@example.com", ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH: hash };
  withInit({ ...owned, NGROK_AUTHTOKEN: "tok_secret", NGROK_DOMAIN: "Name.ngrok-free.app" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), "https://name.ngrok-free.app");
    assert.equal(value(read("automation.env"), "WEBHOOK_URL"), "https://name.ngrok-free.app/");
    for (const text of [read("app.env"), read("automation.env"), read("migrate.env"), read("automation.caddy"), result.stdout, result.stderr]) {
      assert.doesNotMatch(text, /tok_secret|NGROK_AUTHTOKEN/);
    }
  });
  // Without the dev domain yet there is no public address; an address set by hand wins; a URL is not a host name.
  withInit({ ...owned, NGROK_AUTHTOKEN_SET: "1" }, ({ result, read }) => {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), "");
  });
  withInit({ ...owned, NGROK_AUTHTOKEN_SET: "1", NGROK_DOMAIN: "a.ngrok-free.app", ZIFFR_AUTOMATION_WEBHOOK_URL: "https://hooks.example.org" }, ({ read }) => {
    assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), "https://hooks.example.org");
  });
  withInit({ ...owned, NGROK_AUTHTOKEN_SET: "1", NGROK_DOMAIN: "https://a.ngrok-free.app" }, ({ result }) => assert.equal(result.status, 1));
  // none: no tunnel either.
  withInit({ ...owned, NGROK_AUTHTOKEN_SET: "1", ZIFFR_AUTOMATION_PUBLIC: "none" }, ({ result, read }) => {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /allows no tunnel/);
    assert.match(result.stderr, /docker compose --profile tunnel rm -sf tunnel tunnel-gate/);
    assert.equal(read("app.env"), null);
  });
  // With the profile off, a kept dev domain changes nothing.
  withInit({ COMPOSE_PROFILES: "automation", NGROK_DOMAIN: "a.ngrok-free.app" }, ({ read }) => assert.equal(value(read("app.env"), "ZIFFR_AUTOMATION_WEBHOOK_URL"), ""));
});

test("a tunnel waits for Automation's owner account, and only then has a site of its own", () => {
  const base = { COMPOSE_PROFILES: "automation,tunnel", NGROK_AUTHTOKEN_SET: "1" };
  const claimed = n8nData({ password: "x" });
  const fresh = n8nData({});
  try {
    for (const extra of [{}, { ZIFFR_AUTOMATION_OWNER: "exists" }]) {
      withInit({ ...base, ...extra, ZIFFR_AUTOMATION_DATA_DIR: fresh }, ({ result, read }) => {
        assert.equal(result.status, 1, JSON.stringify(extra));
        assert.match(result.stderr, /`tunnel` profile needs Automation's owner account first/);
        assert.match(result.stderr, /docker compose --profile tunnel rm -sf tunnel tunnel-gate/);
        assert.equal(read("automation.caddy"), null);
      });
    }
    // An account made by hand on this machine is enough; switching the tunnel off or to none takes its port away.
    withInit({ ...base, ZIFFR_AUTOMATION_DATA_DIR: claimed }, ({ result, read, again }) => {
      assert.equal(result.status, 0, result.stderr);
      assert.match(read("automation.caddy"), /\nhttp:\/\/:8679 \{\n\t@hooks path/);
      for (const off of [{ COMPOSE_PROFILES: "automation" }, { COMPOSE_PROFILES: "automation", ZIFFR_AUTOMATION_PUBLIC: "none" }]) {
        assert.equal(again(off).status, 0);
        assert.doesNotMatch(read("automation.caddy"), /8679/);
        assert.match(read("automation.caddy"), /http:\/\/:8678/);
      }
    });
  } finally {
    for (const dir of [claimed, fresh]) rmSync(dir, { recursive: true, force: true });
  }
});
