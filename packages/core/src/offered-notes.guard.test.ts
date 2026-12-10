// Guard (issue #2524; GLOSSARY: Value Note, Thread, Offered Metric): notes on an Offered Metric belong to the target's members alone, so only
// the Offered Metric page's own files may use them. Any other user (an API route, an export, a View Link, a Deck, a Pack) could send them out.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const ALLOWED = new Set([
  "packages/core/src/offered-notes.ts",
  "apps/web/src/app/metrics/offered/[id]/notes-actions.ts", // server actions of the page's card
  "apps/web/src/app/metrics/offered/[id]/page.tsx", // the page reads them for a member
  "apps/web/src/app/metrics/offered/[id]/offered-notes-card.tsx", // only types
]);
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(tsx?|m?js)$/.test(name)) out.push(p);
  }
  return out;
}

describe("where the notes on an Offered Metric may be used", () => {
  it("only the Offered Metric page and its actions use them", () => {
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps"))]
      .filter((f) => /offered-notes|offered_notes/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(users.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });
});
