// What a change needs of CI (.github/workflows/ci.yml, job "what this change needs"): whether the slide check, its
// pictures, the database tests (`core-db`) and the full verification of calculations (`numbers`) run. Only a pull request
// may skip any of them; a push to main runs them all. When it cannot tell what changed, everything runs. The database
// tests run only for paths named in NEEDS_DATABASE; the slide check only for paths named in NEEDS_SLIDES. On a pull request they run only with the label `full-checks`. Prints `name=true|false` lines for $GITHUB_OUTPUT.
// Use: node .github/scripts/ci-scope.mjs <base ref>, with EVENT naming the event.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// What the database tests need (`core-db`): a pull request runs them only when it changes one of these, so a new folder or
// file nobody listed skips them (CI on main still runs everything). Short on purpose. The code the tests import and run
// (every package, extension and ee/ folder, the app), the database itself and the data they read at run time (supabase/,
// packs/), the documents they read (README, GLOSSARY, docs/guides, docs/user-guide, docs/automations: their examples run against
// the app, the guide is built into it, the core imports the automations), the root files that decide what is installed or
// built, and the scripts the database jobs run. ci-scope.test.mjs holds this list against everything the tests import.
const NEEDS_DATABASE = [
  /^(packages|extensions|ee|supabase|packs)\//,
  /^apps\/web\//,
  /^(README|GLOSSARY)\.md$/,
  /^docs\/(guides|user-guide|automations)\//,
  /^[^./][^/]*\.(json|ya?ml|mjs|cjs|js|ts|toml|lock)$/,
  /^\.(npmrc|nvmrc)$/,
  /^\.github\/workflows\/ci\.yml$/,
  /^\.github\/scripts\/(supabase-start\.sh|dump-test\.mjs|app-db-access\.mjs)$/,
  /^scripts\/upgrade-test\.sh$/,
  /^docker\/migrate\.mjs$/,
];

// Documents no unit test reads (checked with git grep: the only mentions are strings in tests of path rules, and the
// agent's corpus walk leaves these folders out). Not here: .changeset, CHANGELOG, docs/api-coverage.md, docs/reference and
// docs/security, which unit tests read. A pull request of only these files runs no unit tests, labelled or not.
const NO_UNIT = [/^docs\/(specs|adr|reviews)\/.+\.md$/];

// What the slide check needs (`slides`): a pull request runs it only when it changes one of these. The code the browser
// tests and the PowerPoint check import (the core, the Pack format, the figures and the Design Tokens, the deck and canvas
// code of the app), the stylesheets of the app, the Packs and fonts they draw, the scripts of the check, the root files
// that decide what is installed, and the workflow. ci-scope.test.mjs bundles the check's tests and fails if one of the
// files they import is not on this list. Everything else, a new folder included, skips it; pushes to main run it.
const NEEDS_SLIDES = [
  /^packages\/(core|pack|figures|design-tokens)\//,
  /^apps\/web\/src\/(decks|canvas|test)\//,
  /^apps\/web\/src\/.+\.css$/,
  /^apps\/web\/(package\.json|tsconfig\.json|vitest\.slides\.config\.ts|playwright\.config\.ts)$/,
  /^packs\//,
  /^scripts\/(deck-fonts\.mjs|pptx-validate\.sh|pptx-validate\/)/,
  /^[^./][^/]*\.(json|ya?ml|mjs|cjs|js|ts|toml|lock)$/,
  /^\.github\/workflows\/ci\.yml$/,
];

// The code that draws slides: only a change here is worth new pictures of them.
const DRAWING = [/^packages\/core\/src\/(deck-drawing\/|font-sets)/, /^apps\/web\/src\/(decks|canvas)\//, /^packs\//, /^scripts\/deck-font/];

const matches = (patterns, file) => patterns.some((pattern) => pattern.test(file));

/** Whether a file is one the database tests import, run or read. */
export const needsDatabase = (file) => matches(NEEDS_DATABASE, file);

/** Whether a file is one the slide check imports, runs or reads. */
export const needsSlides = (file) => matches(NEEDS_SLIDES, file);

/**
 * What runs. `files` are the changed paths, or null when they are not known; `calculates` is what
 * calculation-paths-touched.sh answered: false only when it said no calculation path changed.
 */
export function scope({ event, files, calculates }) {
  const known = Array.isArray(files) && files.length > 0;
  const pictures = !known || files.some((file) => matches(DRAWING, file));
  if (event !== "pull_request") return { slides: true, pictures, database: true, numbers: true, heavy: true };
  return { slides: !known || files.some(needsSlides), pictures, database: !known || files.some(needsDatabase), numbers: !known || calculates !== false,
    // The core's slow simulations (packages/core/src/test/heavy-tests.ts) run for a change to calculation code, never skipped by guess.
    heavy: !known || calculates !== false };
}

/**
 * The label rule on top of `scope`: on a pull request the heavy parts (database, numbers, slides) run only when the change
 * touches code (any part wanted) and the label `full-checks` is set. Without it `unlabelled` is true and `core-db` and
 * `numbers`, the required checks, fail. A change of documents only needs no label. The unit tests run unless every changed
 * file is in NO_UNIT; on a change of code they also wait for the label. Other events run everything.
 */
export function gate(result, { event, labelled, files }) {
  const code = result.slides || result.database || result.numbers;
  if (event !== "pull_request") return { ...result, unit: true, code, unlabelled: false };
  const run = code && labelled;
  const known = Array.isArray(files) && files.length > 0;
  const unit = !(known && files.every((file) => matches(NO_UNIT, file))) && (labelled || !code);
  return { ...result, slides: result.slides && run, database: result.database && run, numbers: result.numbers && run, unit, code, unlabelled: code && !labelled };
}

/**
 * The short path for small documentation changes (scripts/short-path.mjs): decided from the diff, never from a label. The
 * deciding script is read from the BASE branch, so a pull request cannot loosen its own rules; a base without it, or any
 * error, means no. A short change needs no label and skips the database tests, the slides and `numbers`; the unit tests
 * (which read the guide and the glossary) and every quick check still run.
 */
export function shortPathFromBase(base) {
  try {
    const source = execFileSync("git", ["show", `${base}:scripts/short-path.mjs`], { encoding: "utf8" });
    const file = join(mkdtempSync(join(tmpdir(), "short-path-")), "short-path.mjs");
    writeFileSync(file, source);
    return JSON.parse(execFileSync("node", [file, base], { encoding: "utf8" }));
  } catch (error) {
    return { short: false, reason: `the short path could not be decided (${String(error.message).split("\n")[0]})` };
  }
}

/** The result with the heavy parts off when the short path applies; only a pull request that no calculation path touches. */
export function applyShort(result, { event, short, calculates }) {
  if (event !== "pull_request" || calculates !== false || short?.short !== true) return result;
  return { ...result, slides: false, database: false, numbers: false };
}

/** Whether the label names (JSON, as the workflow passes them) include `full-checks`; anything unreadable means no. */
export function hasFullChecks(json) {
  try {
    const names = JSON.parse(json ?? "[]");
    return Array.isArray(names) && names.includes("full-checks");
  } catch {
    return false;
  }
}

/** The paths that differ from the base, or null. Without renames, so a file moved among documents still names where it was. */
function changedFiles(base) {
  const diff = (...range) => execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", ...range], { encoding: "utf8", maxBuffer: 1 << 26 });
  try {
    return diff(`${base}...HEAD`).split("\0").filter(Boolean);
  } catch (error) {
    console.error(`What changed since ${base} is not known, so everything runs: ${error.message}`);
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] || "origin/main";
  // Exit 1 is the script's "no calculation path changed"; anything else, a failure included, runs them.
  const calculates = spawnSync("bash", [fileURLToPath(new URL("calculation-paths-touched.sh", import.meta.url)), base], { stdio: ["ignore", 2, 2] }).status !== 1;
  const event = process.env.EVENT;
  const files = changedFiles(base);
  const short = event === "pull_request" ? shortPathFromBase(base) : { short: false, reason: "only a pull request may use the short path" };
  console.error(`short path: ${short.short} (${short.reason})`);
  const result = gate(applyShort(scope({ event, files, calculates }), { event, short, calculates }), { event, labelled: hasFullChecks(process.env.LABELS), files });
  for (const [name, value] of Object.entries(result)) console.log(`${name}=${value}`);
}
