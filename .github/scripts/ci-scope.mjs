// What a change needs of CI (.github/workflows/ci.yml, job "what this change needs"): whether the slide check, its
// pictures, the database tests (`core-db`) and the full verification of calculations (`numbers`) run. Only a pull request
// may skip any of them, and only for paths named here; a push to main runs them all. When it cannot tell what changed,
// everything runs, and a path nobody named runs everything too. Prints `name=true|false` lines for $GITHUB_OUTPUT.
// Use: node .github/scripts/ci-scope.mjs <base ref>, with EVENT naming the event.
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Documents that no database test, app build or app test reads. Not here, because they are read there: README.md,
// GLOSSARY.md, docs/guides and docs/user-guide (their examples run against the app, the guide is built into it), the
// packages' READMEs and docs/automations (imported by the core). The unit tests that read documents run in `check`,
// which is never skipped.
const NO_DATABASE = [
  /^docs\/(adr|specs|reviews|security|reference)\/.+\.md$/,
  /^docs\/api-coverage\.md$/,
  /^\.changeset\/[^/]+\.md$/,
  /^(AGENTS|CHANGELOG|CLA|CLAUDE|CODE_OF_CONDUCT|CONTRIBUTING|SECURITY)\.md$/,
];

// What cannot change how a slide is laid out. ci-scope.test.mjs holds this list against everything the browser tests and
// the PowerPoint check import: none of those files may be on it.
const NO_SLIDES = [
  ...NO_DATABASE,
  /^(README|GLOSSARY)\.md$/,
  /^docs\//,
  /^packages\/[^/]+\/README\.md$/,
  /^supabase\//,
  /^docker\//,
  /^apps\/docs\//,
  /^apps\/web\/phone\//,
  /^apps\/web\/src\/app\/(?!.*\.css$)/,
  /^packages\/(sdk|mcp|feed-kit|feed-sql|showcase)\//,
  /\.db\.test\.ts$/,
];

// The code that draws slides: only a change here is worth new pictures of them.
const DRAWING = [/^packages\/core\/src\/(deck-drawing\/|font-sets)/, /^apps\/web\/src\/(decks|canvas)\//, /^packs\//, /^scripts\/deck-font/];

const matches = (patterns, file) => patterns.some((pattern) => pattern.test(file));

/** Whether a file is one that cannot change how a slide is laid out. */
export const cannotChangeSlides = (file) => matches(NO_SLIDES, file);

/**
 * What runs. `files` are the changed paths, or null when they are not known; `calculates` is what
 * calculation-paths-touched.sh answered: false only when it said no calculation path changed.
 */
export function scope({ event, files, calculates }) {
  const known = Array.isArray(files) && files.length > 0;
  const pictures = !known || files.some((file) => matches(DRAWING, file));
  if (event !== "pull_request") return { slides: true, pictures, database: true, numbers: true };
  const needs = (skippable) => !known || !files.every((file) => matches(skippable, file));
  return { slides: needs(NO_SLIDES), pictures, database: needs(NO_DATABASE), numbers: !known || calculates !== false };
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
  const result = scope({ event: process.env.EVENT, files: changedFiles(base), calculates });
  for (const [name, value] of Object.entries(result)) console.log(`${name}=${value}`);
}
