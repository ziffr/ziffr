// The skill is generated (GLOSSARY: Showcase File): the committed files must be what the generator writes, and say
// nothing the check would refuse. SHOWCASE_WRITE_SKILL=1 rewrites them (pnpm --filter @ziffr/showcase generate).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_SKILL_FILE, SHORT_LIST, skillText, SKILL_FILE } from "./skill-text.js";
import { vocabulary } from "./vocabulary.js";

const text = skillText();

if (process.env.SHOWCASE_WRITE_SKILL === "1") {
  for (const f of [SKILL_FILE, REPO_SKILL_FILE]) {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  }
}

describe("the showcase-file skill", () => {
  it("is what the generator writes, in the package and where Claude Code finds it", () => {
    expect(readFileSync(SKILL_FILE, "utf8")).toBe(text);
    expect(readFileSync(REPO_SKILL_FILE, "utf8")).toBe(text);
  });
  it("has a name and a description for a skill loader, and no block left open", () => {
    expect(text.startsWith("---\nname: showcase-file\ndescription: ")).toBe(true);
    expect(text).not.toMatch(/\{\{|\}\}/);
  });
  it("carries the short closed lists whole", () => {
    for (const [name, words] of Object.entries(vocabulary())) {
      if (words.length > SHORT_LIST || name === "format" || name === "shapes") continue;
      expect(text).toContain(`- ${name}: ${words.join(", ")}`);
    }
  });
  it("tells a model to check and not to build", () => {
    expect(text).toContain("showcase_check");
    expect(text).toContain("a person runs the folder");
  });
});
