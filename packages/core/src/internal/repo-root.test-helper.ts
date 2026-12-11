// Test helper (no glossary term): finds the repository root for guard tests that scan folders outside packages/core.
// Stryker runs tests in packages/core/.stryker-tmp/sandbox-*/src, where a fixed "../../.." lands in the wrong folder,
// so we walk up from the test's own folder until the marker path exists.
import { existsSync } from "node:fs";
import { dirname, join, parse } from "node:path";

/** Walks up from `start` to the first folder that contains `marker` (default pnpm-workspace.yaml); throws naming `start` if none. */
export function findRepoRoot(start: string, marker = "pnpm-workspace.yaml"): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, marker))) return dir;
    const up = dirname(dir);
    if (up === dir || dir === parse(dir).root) throw new Error(`Repository root not found: no folder above ${start} contains ${marker}`);
    dir = up;
  }
}
