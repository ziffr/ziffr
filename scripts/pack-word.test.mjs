// The word check (scripts/pack-word.mjs, spec 0113): a new "Pack" in text people read fails, allowed places pass, the MCP
// "Starter" is not flagged, and a line already in the baseline passes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entry, kitHits, newHits, sayPack } from "./pack-word.mjs";

const ui = "apps/web/src/app/x/page.tsx";

test("a new Pack in UI text fails", () => {
  assert.equal(sayPack(ui, "<p>Install a Pack to get started</p>"), true);
  assert.equal(sayPack(ui, '<Button label="Use this pack" />'), true);
  assert.equal(sayPack("packages/mcp/src/tools.ts", 'description: "Lists the Packs of the Workspace",'), true);
  assert.equal(sayPack("docs/user-guide/05-x.md", "Open the Packs page."), true);
  assert.equal(sayPack("docs/user-guide/05-x.md", "<!-- screens: apps/web/src/app/settings/starter-kits/** -->"), false);
});

test("allowed places pass: format, package, board pack, code font, code names, comments, tests", () => {
  assert.equal(sayPack(ui, "<p>Download the file (format ziffr.pack)</p>"), false);
  assert.equal(sayPack(ui, '<p>Send a board pack by e-mail</p>'), false);
  assert.equal(sayPack("docs/user-guide/05-x.md", "The field is `packs` and the file `pack.json`."), false);
  assert.equal(sayPack("docs/user-guide/05-x.md", "See [the guide](../guides/packs.md)."), false);
  assert.equal(sayPack(ui, "const packMetricChoices = loadPacks();"), false);
  assert.equal(sayPack(ui, "// a Pack is installed here"), false);
  assert.equal(sayPack(ui, "import { Pack } from './pack';"), false);
  assert.equal(sayPack("apps/web/src/app/x/page.test.tsx", "<p>Install a Pack</p>"), false);
  assert.equal(sayPack(ui, "<p>Back up your backpack and package</p>"), false);
});

test("the MCP Starter and the Starter Kit are not flagged", () => {
  assert.equal(sayPack("packages/mcp/src/tools.ts", 'description: "Fetch a Starter, a ready-made request (get_starter)",'), false);
  assert.equal(sayPack(ui, "<p>Use this Starter Kit</p>"), false);
});

test("only new lines fail: a line in the baseline passes, an edited one does not", () => {
  const old = "<p>Install a Pack to get started</p>";
  const baseline = new Set([entry(ui, `   ${old}`)]);
  assert.deepEqual(newHits([{ path: ui, line: old }], baseline), []);
  assert.equal(newHits([{ path: ui, line: "<p>Install a Pack to begin</p>" }], baseline).length, 1);
  assert.equal(newHits([{ path: "apps/web/src/app/y/page.tsx", line: old }], baseline).length, 1);
});

test("kit files: a text with Pack fails, board pack passes, keys, ids and the format name pass", () => {
  const kit = { format: "ziffr.pack/3", id: "ziffr/pack", logo: "pack", homepage: "https://x/packs", metrics: [{ key: "packs-installed", name: "Starter Kits installed", unit: "Starter Kits" }] };
  assert.deepEqual(kitHits(kit), []);
  assert.equal(kitHits({ ...kit, summary: "A Pack for sales" }).length, 1);
  assert.equal(kitHits({ metrics: [{ name: "Packs installed" }] })[0].key, "name");
  assert.equal(kitHits({ guide: { questions: [{ type: "text", text: "Is this a Pack?" }] } }).length, 1);
  assert.equal(kitHits({ setUp: { needs: ["A Pack of your own"] } }).length, 1);
  assert.deepEqual(kitHits({ summary: "Ready for the board pack, see pack.json" }), []);
});
