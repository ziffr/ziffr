// The developer stack's "flows" job (ticket #3821; GLOSSARY: Automation) on the templates the image carries, with a
// stand-in for n8n's command line.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const N8N = `#!/bin/sh
case "$1" in
  list:workflow) cat "$STORE" 2> /dev/null || true ;;
  import:workflow) cp "\${2#--input=}" "$STORE.json"; echo "\${2#--input=}" > "$STORE.from"; "$NODE" -e 'for (const f of require(process.argv[1])) console.log(f.id + "|" + f.name)' "$STORE.json" >> "$STORE" ;;
esac
`;

test("every template is loaded once, switched off, open to MCP and without a sign-in", () => {
  const root = mkdtempSync(join(tmpdir(), "ziffr-flows-"));
  try {
    const flows = join(root, "flows");
    const store = join(root, "store");
    mkdirSync(flows);
    writeFileSync(join(root, "n8n"), N8N, { mode: 0o755 });
    const templates = readdirSync(at("../docs/automations/")).filter((f) => f.endsWith(".json")).map((f) => at(`../docs/automations/${f}`))
      .concat(["n8n-feed-workflow.json", "n8n-webhook-workflow.json"].map((f) => at(`../docs/guides/${f}`)));
    for (const file of templates) copyFileSync(file, join(flows, basename(file)));
    const workflows = templates.filter((f) => Array.isArray(JSON.parse(readFileSync(f, "utf8")).nodes)).length;
    const code = readFileSync(at("./dev-stack.mjs"), "utf8");
    const run = () => spawnSync(process.execPath, ["-e", code, "flows", flows, "ziffr", "", "https://ziffr.example.com"], { encoding: "utf8", env: { PATH: `${root}:/usr/bin:/bin`, STORE: store, NODE: process.execPath } });

    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, new RegExp(`${workflows} added \\(switched off\\), 0 already there`));
    const added = JSON.parse(readFileSync(`${store}.json`, "utf8"));
    assert.equal(new Set(added.map((f) => f.id)).size, workflows);
    for (const f of added) {
      assert.ok(!("active" in f), f.id);
      assert.equal(f.settings.availableInMCP, true, f.id);
      for (const node of f.nodes) for (const c of Object.values(node.credentials ?? {})) assert.ok(!c.id, `${f.id} names a stored sign-in`);
    }
    // Ziffr's address is filled in, its own are tagged, and what only the person can do is named before the counts.
    assert.ok(!JSON.stringify(added).includes("REPLACE-WITH-YOUR-ZIFFR-ADDRESS"));
    assert.ok(JSON.stringify(added).includes("https://ziffr.example.com"));
    for (const f of added) assert.deepEqual(f.tags, [{ id: "ziffrReadyMade", name: "Ziffr ready-made" }], f.id);
    assert.match(first.stdout, /Each still needs your sign-ins \(.*Ziffr Feed Key.*\).*Publish\.\nReady-made automations:/s);
    assert.match(run().stdout, new RegExp(`0 added \\(switched off\\), ${workflows} already there`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a link in the folder is neither read nor written through", () => {
  const root = mkdtempSync(join(tmpdir(), "ziffr-flows-"));
  try {
    const flows = join(root, "flows");
    const store = join(root, "store");
    mkdirSync(flows);
    writeFileSync(join(root, "n8n"), N8N, { mode: 0o755 });
    const flow = JSON.stringify({ name: "Own", nodes: [], connections: {} });
    writeFileSync(join(flows, "own.json"), flow);
    writeFileSync(join(root, "outside.json"), flow);
    writeFileSync(join(root, "victim"), "kept");
    symlinkSync(join(root, "outside.json"), join(flows, "linked.json"));
    symlinkSync(join(root, "victim"), join(flows, ".import"));
    const r = spawnSync(process.execPath, ["-e", readFileSync(at("./dev-stack.mjs"), "utf8"), "flows", flows, "local"], { encoding: "utf8", env: { PATH: `${root}:/usr/bin:/bin`, STORE: store, NODE: process.execPath } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(JSON.parse(readFileSync(`${store}.json`, "utf8")).map((f) => f.id).join(), /^local-own-[0-9a-f]{8}$/);
    assert.equal(readFileSync(join(root, "victim"), "utf8"), "kept");
    assert.ok(!readFileSync(`${store}.from`, "utf8").startsWith(flows));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ids stay apart and in shape, only the flow itself is passed on, and MCP stays off where the file says so", () => {
  const root = mkdtempSync(join(tmpdir(), "ziffr-flows-"));
  try {
    const flows = join(root, "flows");
    const store = join(root, "store");
    mkdirSync(flows);
    writeFileSync(join(root, "n8n"), N8N, { mode: 0o755 });
    const long = "a".repeat(60);
    const flow = (more) => JSON.stringify({ nodes: [], connections: {}, ...more });
    writeFileSync(join(flows, `${long}1.json`), flow());
    writeFileSync(join(flows, `${long}2.json`), flow());
    writeFileSync(join(flows, "bad id.json"), flow({ id: "x|y\nz" }));
    writeFileSync(join(flows, "kept.json"), flow({ id: "Own_id-1" }));
    writeFileSync(join(flows, "closed.json"), flow({
      shared: [{}], tags: [{}], active: true, versionId: "v", pinData: { a: [] }, settings: { availableInMCP: false },
      nodes: [{ name: "n", credentials: { httpHeaderAuth: { id: "7", name: "Key" } } }],
    }));
    const code = readFileSync(at("./dev-stack.mjs"), "utf8");
    const added = (origin) => {
      rmSync(store, { force: true });
      const r = spawnSync(process.execPath, ["-e", code, "flows", flows, "local", origin], { encoding: "utf8", env: { PATH: `${root}:/usr/bin:/bin`, STORE: store, NODE: process.execPath } });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(`${store}.json`, "utf8"));
    };
    const one = added("/one");
    const two = added("/two");
    const ids = one.map((f) => f.id);
    assert.equal(new Set(ids).size, 5);
    for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{1,36}$/);
    assert.equal(two.filter((f) => ids.includes(f.id)).length, 1, "only the file's own id is the same in another folder");
    assert.ok(ids.includes("Own_id-1"));
    assert.deepEqual(added("/one").map((f) => f.id), ids);
    const closed = one.find((f) => f.name === "closed");
    assert.deepEqual(Object.keys(closed).sort(), ["connections", "id", "name", "nodes", "pinData", "settings"]);
    assert.equal(closed.settings.availableInMCP, false);
    assert.deepEqual(closed.nodes[0].credentials, { httpHeaderAuth: { name: "Key" } });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
