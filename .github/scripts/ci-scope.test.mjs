// What a change needs of CI (ci-scope.mjs): only a pull request skips anything, and only for paths that are named.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { applyShort, gate, hasFullChecks, needsDatabase, needsSlides, scope } from "./ci-scope.mjs";

// `heavy` (the core's slow simulations) has its own test at the end; the others compare what the four main parts need.
const without = ({ heavy, ...rest }) => rest;
const pull = (files, calculates = false) => without(scope({ event: "pull_request", files, calculates }));
const all = { slides: true, pictures: true, database: true, numbers: true };

test("a pull request of documents no test reads runs none of the skippable parts", () => {
  const files = ["docs/specs/0001-hardening.md", ".changeset/x.md", "CONTRIBUTING.md", "docs/adr/0001-x.md"];
  assert.deepEqual(pull(files), { slides: false, pictures: false, database: false, numbers: false });
});

test("documents that the app or its tests read run the database tests, not the slides", () => {
  for (const file of ["README.md", "GLOSSARY.md", "docs/guides/api.md", "docs/user-guide/01-start.md", "docs/automations/excel-feed.json", "packages/sdk/README.md"]) {
    assert.deepEqual(pull([file]), { slides: false, pictures: false, database: true, numbers: false }, file);
  }
});

test("the database tests run for what they import, run or read; a new or unlisted path skips them", () => {
  for (const file of ["pnpm-lock.yaml", ".github/workflows/ci.yml", "packages/core/src/format.ts", "packages/figures/src/index.ts", "apps/web/src/app/globals.css", "supabase/migrations/20270101000000_x.sql", "packs/sales.pack.json", "scripts/upgrade-test.sh"]) {
    assert.equal(pull(["CONTRIBUTING.md", file]).database, true, file);
  }
  for (const file of ["something/new.ts", "docs/new-folder.txt", "scripts/verify-pr.sh", ".github/workflows/other.yml", ".github/scripts/ci-scope.mjs", "apps/docs/index.md", "docker/compose.yml", ".gitleaks.toml"]) {
    assert.equal(pull(["CONTRIBUTING.md", file]).database, false, file);
  }
  assert.equal(pull(["scripts/verify-pr.sh", "supabase/config.toml"]).database, true);
  assert.deepEqual(pull(["something/new.ts", "scripts/verify-pr.sh", ".github/workflows/other.yml", "apps/docs/index.md"]), { slides: false, pictures: false, database: false, numbers: false }, "an unlisted path runs neither");
  assert.equal(pull(["apps/web/src/app/globals.css"]).slides, true, "the app's stylesheets can change a slide");
});

test("the Showcase package cannot change a slide, but the core and its database tests import it", () => {
  assert.deepEqual(pull(["packages/showcase/src/compile.ts"]), { slides: false, pictures: false, database: true, numbers: false });
});

test("drawing code saves pictures", () => {
  for (const file of ["packages/core/src/deck-drawing/draw-deck.ts", "packages/core/src/font-sets.ts", "apps/web/src/decks/slides/slide-view.tsx", "scripts/deck-fonts.mjs", "packs/saas.pack.json"]) {
    // The font script is not imported or read by a database test, so only the slides and their pictures run.
    assert.deepEqual(pull([file]), { slides: true, pictures: true, database: file !== "scripts/deck-fonts.mjs", numbers: false }, file);
  }
});

test("calculations run unless the paths script said no", () => {
  assert.equal(pull(["README.md"], true).numbers, true);
  assert.equal(scope({ event: "pull_request", files: ["README.md"] }).numbers, true);
});

test("when what changed is not known, everything runs", () => {
  for (const files of [null, [], undefined]) assert.deepEqual(pull(files), all);
});

test("anything but a pull request runs everything; pictures only for drawing code", () => {
  for (const event of ["push", "merge_group", undefined]) {
    assert.deepEqual(without(scope({ event, files: ["CONTRIBUTING.md"], calculates: false })), { ...all, pictures: false });
    assert.deepEqual(without(scope({ event, files: null, calculates: false })), all);
  }
});

test("everything the slide check imports is on the list that runs it", async () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const { build } = createRequire(`${root}apps/web/package.json`)("esbuild");
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: [
      "apps/web/src/decks/slides/check/slides.browser.test.ts",
      "apps/web/src/decks/slides/check/quality-check.ts",
      "apps/web/src/decks/file/file.browser.test.ts",
      "apps/web/src/decks/file/write-deck-file.test.ts",
      "apps/web/vitest.slides.config.ts",
    ],
    bundle: true, write: false, metafile: true, platform: "node", format: "esm", outdir: "unused", logLevel: "silent", jsx: "automatic",
    tsconfig: "apps/web/tsconfig.json",
    external: ["vitest", "vitest/*", "@playwright/test", "playwright", "playwright-core", "esbuild", "fsevents"],
    loader: { ".css": "empty", ".node": "empty" },
  });
  const files = Object.keys(metafile.inputs).filter((file) => !file.includes("node_modules"));
  assert.ok(files.some((file) => file.startsWith("packages/core/src/deck-drawing/")), "the drawing is among the imports");
  assert.deepEqual(files.filter((file) => !needsSlides(file)), []);
});

test("the label full-checks: a code pull request without it is unlabelled, documents need none, other events run all", () => {
  const code = pull(["packages/core/src/format.ts"]);
  assert.deepEqual(gate(code, { event: "pull_request", labelled: false }), { slides: false, pictures: false, database: false, numbers: false, unit: false, code: true, unlabelled: true });
  assert.equal(gate(code, { event: "pull_request", labelled: true }).database, true);
  assert.equal(gate(code, { event: "pull_request", labelled: true }).unit, true);
  const specs = ["docs/specs/0001-hardening.md", "docs/adr/0001-x.md"];
  const only = gate(pull(specs), { event: "pull_request", labelled: false, files: specs });
  assert.deepEqual([only.code, only.unit, only.unlabelled], [false, false, false]);
  // Documents that unit tests read still run them, with no label needed; code needs the label for them too.
  for (const file of [".changeset/x.md", "docs/api-coverage.md", "CONTRIBUTING.md", "docs/reference/a.md"]) {
    const g = gate(pull([file]), { event: "pull_request", labelled: false, files: [file] });
    assert.deepEqual([g.code, g.unit, g.unlabelled], [false, true, false], file);
  }
  assert.equal(gate(pull(specs), { event: "pull_request", labelled: false, files: [...specs, ".changeset/x.md"] }).unit, true);
  const mixed = gate(code, { event: "pull_request", labelled: false, files: ["docs/specs/a.md", "packages/core/src/format.ts"] });
  assert.deepEqual([mixed.unit, mixed.unlabelled], [false, true]);
  for (const event of ["push", "merge_group"]) assert.deepEqual([gate(code, { event, labelled: false }).unit, gate(code, { event, labelled: false }).unlabelled], [true, false]);
  assert.deepEqual([hasFullChecks('["a","full-checks"]'), hasFullChecks("[]"), hasFullChecks("nonsense"), hasFullChecks(undefined)], [true, false, false, false]);
});

test("the short path: only a pull request, no calculation path, a yes from the script; then no label and no heavy parts", () => {
  const yes = { short: true, reason: "x" };
  const files = ["GLOSSARY.md", "docs/user-guide/25-workspace-settings.md"];
  const labelled = (extra) => gate(applyShort(pull(files), { event: "pull_request", calculates: false, ...extra }), { event: "pull_request", labelled: false, files });
  // Without the short path a glossary change needs the label (the database tests read it).
  assert.equal(labelled({ short: { short: false } }).unlabelled, true);
  const fast = labelled({ short: yes });
  assert.deepEqual([fast.slides, fast.database, fast.numbers, fast.unlabelled, fast.unit], [false, false, false, false, true]);
  // Never for a push to main or the merge queue, never when a calculation path changed, never without a yes.
  for (const extra of [{ event: "push" }, { event: "merge_group" }, { calculates: true }, { calculates: undefined }, { short: undefined }, { short: { short: "true" } }]) {
    const r = applyShort(scope({ event: extra.event ?? "pull_request", files, calculates: false }), { event: "pull_request", calculates: false, short: yes, ...extra });
    assert.equal(r.database, true, JSON.stringify(extra));
  }
});

test("everything the database tests import is on the list that runs them", async () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const { execFileSync } = await import("node:child_process");
  const { build } = createRequire(`${root}apps/web/package.json`)("esbuild");
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\0").filter(Boolean);
  const entryPoints = tracked.filter((file) => /\.db\.test\.tsx?$/.test(file) || /(^|\/)vitest\.db\.config\.ts$/.test(file));
  assert.ok(entryPoints.length > 100, "the database tests are found");
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints,
    // Splitting shares the code between the 650 entries, so one copy of each file is held in memory, not one per test.
    bundle: true, splitting: true, write: false, metafile: true, platform: "node", format: "esm", outdir: "unused", logLevel: "silent", jsx: "automatic",
    tsconfig: "apps/web/tsconfig.json",
    external: ["vitest", "vitest/*", "@playwright/test", "playwright", "playwright-core", "esbuild", "fsevents"],
    loader: { ".css": "empty", ".node": "empty" },
  });
  const files = Object.keys(metafile.inputs).filter((file) => !file.includes("node_modules"));
  assert.ok(files.some((file) => file.startsWith("packages/core/src/")), "the core is among the imports");
  assert.deepEqual(files.filter((file) => !needsDatabase(file)), []);
});

test("the core's slow simulations: skipped only on a pull request in which no calculation path changed", () => {
  assert.equal(scope({ event: "pull_request", files: ["packages/core/src/workspace-export.ts"], calculates: false }).heavy, false);
  assert.equal(scope({ event: "pull_request", files: ["packages/core/src/methods/fit.ts"], calculates: true }).heavy, true);
  assert.equal(scope({ event: "pull_request", files: ["README.md"], calculates: undefined }).heavy, true, "unknown answers run them");
  assert.equal(scope({ event: "pull_request", files: null, calculates: false }).heavy, true, "unknown files run them");
  for (const event of ["push", "merge_group", undefined]) assert.equal(scope({ event, files: ["README.md"], calculates: false }).heavy, true, String(event));
  const gated = gate(scope({ event: "pull_request", files: ["packages/core/src/workspace-export.ts"], calculates: false }), { event: "pull_request", labelled: true, files: ["packages/core/src/workspace-export.ts"] });
  assert.equal(gated.heavy, false);
});
