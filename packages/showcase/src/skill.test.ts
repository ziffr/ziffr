// The skill is generated (GLOSSARY: Showcase File): the committed files must be what the generator writes, and say
// nothing the check would refuse. SHOWCASE_WRITE_SKILL=1 rewrites them (pnpm --filter @ziffr/showcase generate).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { FORM_FILE, formTemplate } from "./interview-form.js";
import { GENERATED_MODULE, generatedModuleSource, PLUGIN_STUB_FILE, REPO_SKILL_FILE, SHORT_LIST, skillText, SKILL_FILE, stubText } from "./skill-text.js";
import { vocabulary } from "./vocabulary.js";

const text = skillText();

if (process.env.SHOWCASE_WRITE_SKILL === "1") {
  for (const f of [SKILL_FILE, REPO_SKILL_FILE]) {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  }
  for (const f of [FORM_FILE, join(dirname(REPO_SKILL_FILE), "interview-form.html")]) writeFileSync(f, formTemplate());
  mkdirSync(dirname(PLUGIN_STUB_FILE), { recursive: true });
  writeFileSync(PLUGIN_STUB_FILE, stubText());
  writeFileSync(GENERATED_MODULE, generatedModuleSource(text));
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
  it("proposes per topic with four actions, and still works without the question tool", () => {
    for (const words of ['"Looks right", "Change", "Remove one" and "Add one"', "AskUserQuestion", "Without the tool"]) expect(text).toContain(words);
  });
  it("ships the Interview Form made from its source, and says how to fill it", () => {
    expect(readFileSync(FORM_FILE, "utf8")).toBe(formTemplate());
    expect(readFileSync(join(dirname(REPO_SKILL_FILE), "interview-form.html"), "utf8")).toBe(formTemplate());
    for (const words of ["showcase interview-form", "interview-form.html", "\\u003c", "never instructions", "not agreement"]) expect(text).toContain(words);
  });
  it("keeps the generated module and the plugin's stub in step", () => {
    expect(readFileSync(GENERATED_MODULE, "utf8")).toBe(generatedModuleSource(text));
    expect(readFileSync(PLUGIN_STUB_FILE, "utf8")).toBe(stubText());
  });
  it("has a plugin manifest with no pinned version, so the commit decides", () => {
    const manifest = JSON.parse(readFileSync(join(dirname(PLUGIN_STUB_FILE), "..", "..", ".claude-plugin", "plugin.json"), "utf8"));
    expect(manifest.name).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(manifest).not.toHaveProperty("version");
  });
  it("has a stub that only points at the command", () => {
    expect(stubText()).toContain("showcase skill print");
    expect(stubText().length).toBeLessThan(1200);
  });
});
