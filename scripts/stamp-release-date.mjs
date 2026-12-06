#!/usr/bin/env node
// Writes the day this build was released into packages/core/src/release-date.generated.ts (spec 0087 D11), at build time, from
// the build argument the Release workflow passes. The app reads that constant and nothing in the environment, so an operator cannot
// move the date by starting the image with a variable. An empty value leaves the file unstamped; a value that is not a real
// calendar date fails the build. Usage: node scripts/stamp-release-date.mjs [YYYY-MM-DD] [file]
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** A real calendar date written YYYY-MM-DD, nothing before or after (so 0000-00-00 and 2026-02-30 are not). */
export function isIsoDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** The text of the generated file for a date ("" = unstamped). Throws for a value that is not a real date. */
export function stampSource(date) {
  const day = (date ?? "").trim();
  if (day !== "" && !isIsoDate(day)) throw new Error(`ZIFFR_RELEASE_DATE "${day}" is not a real date (YYYY-MM-DD).`);
  return `// GENERATED at build time by scripts/stamp-release-date.mjs from the Dockerfile's ZIFFR_RELEASE_DATE build argument: do not edit it.
// null here, in the repository: a build that is not stamped (development, tests, a source build) counts as covered (spec 0087 D11).
/** The day this build was released (YYYY-MM-DD, UTC), or null for a build that is not stamped. */
export const STAMPED_RELEASE_DATE: string | null = ${day === "" ? "null" : JSON.stringify(day)};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [date = "", file = "packages/core/src/release-date.generated.ts"] = process.argv.slice(2);
  try { writeFileSync(file, stampSource(date)); } catch (e) { console.error(e.message); process.exit(1); }
}
