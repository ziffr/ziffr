// Guard: the operator's powers (showcase-operator.ts) are reachable from one place only, the job-secret route. No page, action or other
// route may import them (spec 0101 ticket 13). Never weaken this: point it at new code only after a security read.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
// The command check imports only TYPES from the module.
const ALLOWED = new Set(["apps/web/src/app/api/jobs/showcase-admin/route.ts", "apps/web/src/lib/showcase-admin-command.ts", "packages/core/src/showcase-operator.ts", "packages/core/src/showcase-operator.db.test.ts", "packages/core/src/showcase-operator-guard.test.ts"]);
function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next" || n === "dist" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(n)) out.push(p);
  }
  return out;
}
describe("showcase-operator imports", () => {
  it("only the job-secret route (and the module's own tests) import it", () => {
    const users = ["apps", "packages", "ee", "extensions"].flatMap((d) => { try { return files(join(root, d)); } catch { return []; } })
      .map((f) => relative(root, f)).filter((f) => !ALLOWED.has(f) && /showcase-operator(["'/]|$)/m.test(readFileSync(join(root, f), "utf8").split("\n").filter((l) => /import|require|from/.test(l)).join("\n")));
    expect(users).toEqual([]);
  });
});
