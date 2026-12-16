// The core's slow unit tests that only calculation code can change (CONTRIBUTING.md, "Every check on every pull request"):
// the simulations and the tests against the reference. A pull request in which no calculation path changed
// (.github/calculation-paths.txt, the same list the `numbers` job uses) skips them; a push to main, the nightly run and any
// pull request that touches a calculation path run them all. Their times come from test-times.json, and a file counts only
// when its own path is a calculation path, so a slow test of other code (practice-relations.test.ts) is never skipped.
import { readFileSync } from "node:fs";

import times from "./test-times.json";

/** A test that takes at least this many seconds counts as heavy (time in test-times.json). */
export const HEAVY_SECONDS = 15;

/** The calculation paths as regular expressions, one per line of the shared list; `#` starts a comment. */
export function calculationPaths(list = readFileSync(new URL("../../../../.github/calculation-paths.txt", import.meta.url), "utf8")): RegExp[] {
  return list.split("\n").filter((line) => line.trim() && !line.startsWith("#")).map((line) => new RegExp(line));
}

/** The heavy unit tests, as paths from packages/core (`src/methods/fit.test.ts`), sorted. */
export function heavyTests(paths: RegExp[] = calculationPaths()): string[] {
  const files = (times.unit as { files: Record<string, number> }).files;
  return Object.entries(files)
    .filter(([file, seconds]) => seconds >= HEAVY_SECONDS && paths.some((path) => path.test(`packages/core/${file}`)))
    .map(([file]) => file)
    .sort();
}
