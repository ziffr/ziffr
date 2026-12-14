// The demo writers put observations straight into the demo Workspace and skip the Allowed range (GLOSSARY: Allowed range;
// spec 0107, ticket #2581). That is only safe while they write nowhere else: this reads the source and fails if any other
// file writes observations directly (a new writer must go through takeValue, or be named here with its reason).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIRECT = /from\(\s*"observations"\s*\)\s*\.\s*(insert|upsert)\b/;
// Writers that skip the check on purpose: the demo's seed (demo Workspace only) and the Workspace restore (spec 0107: it puts
// back what that Workspace exported, and counts the values outside the range in its report).
// replace-value.ts writes a Correction: its callers hold the period first and judge the value after (range-hold.ts).
const ALLOWED = new Set(["demo-role-packs.ts", "workspace-import.ts", "replace-value.ts"]);

describe("direct writers of observations", () => {
  const files = readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !/\.(db\.)?test\.ts$/.test(f) && !f.startsWith("test"));
  it("are only the demo seed, the Workspace restore and the Correction writer", () => {
    const found = files.filter((f) => DIRECT.test(readFileSync(`${__dirname}/${f}`, "utf8")));
    const unexpected = found.filter((f) => !ALLOWED.has(f));
    // Files that write observations through the function that checks the range are not matched by the pattern.
    expect(unexpected, `Writes observations without the Allowed range check: ${unexpected.join(", ")}`).toEqual([]);
  });
  it("the demo seed writes only to the demo Workspace", () => {
    const src = readFileSync(`${__dirname}/demo-role-packs.ts`, "utf8");
    const inserts = src.split("\n").filter((l) => DIRECT.test(l));
    expect(inserts.length).toBeGreaterThan(0);
    // Every Workspace the seed writes to is the demo's, by name or through `const demo = DEMO_WORKSPACE_ID`.
    expect(src).toContain("const demo = DEMO_WORKSPACE_ID");
    const others = [...src.matchAll(/workspace_id:\s*([A-Za-z_.]+)/g)].map((m) => m[1]).filter((v) => v !== "DEMO_WORKSPACE_ID" && v !== "demo");
    expect(others).toEqual([]);
  });
});
