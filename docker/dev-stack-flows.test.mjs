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
    const run = () => spawnSync(process.execPath, ["-e", code, "flows", flows, "ziffr"], { encoding: "utf8", env: { PATH: `${root}:/usr/bin:/bin`, STORE: store, NODE: process.execPath } });

    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, new RegExp(`${workflows} added, switched off; 0 already there`));
    const added = JSON.parse(readFileSync(`${store}.json`, "utf8"));
    assert.equal(new Set(added.map((f) => f.id)).size, workflows);
    for (const f of added) {
      assert.equal(f.active, false, f.id);
      assert.equal(f.settings.availableInMCP, true, f.id);
      for (const node of f.nodes) for (const c of Object.values(node.credentials ?? {})) assert.ok(!c.id, `${f.id} names a stored sign-in`);
    }
    assert.match(run().stdout, new RegExp(`0 added, switched off; ${workflows} already there`));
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
    assert.deepEqual(JSON.parse(readFileSync(`${store}.json`, "utf8")).map((f) => f.id), ["local-own"]);
    assert.equal(readFileSync(join(root, "victim"), "utf8"), "kept");
    assert.ok(!readFileSync(`${store}.from`, "utf8").startsWith(flows));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
