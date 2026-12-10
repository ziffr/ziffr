// The Claude skill `showcase-file` (GLOSSARY: Showcase File), generated: the prose is skill-src/showcase-file.md, the
// words, limits, headings, examples and interview questions come from this package's own code, so the skill cannot
// say something the check refuses. Never edit skill/showcase-file/SKILL.md by hand; run `pnpm --filter @ziffr/showcase generate`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRIEF_SECTIONS, coreQuestions, SECTION_HEADINGS } from "./brief-questions.js";
import { LIMITS, SHAPE_MEANING, SHAPES, SHOWCASE_FORMAT, vocabulary } from "./vocabulary.js";
import { EXAMPLES } from "./wrapper.js";

const here = dirname(fileURLToPath(import.meta.url));

/** Where the hand-written prose of the skill lives. */
export const SKILL_TEMPLATE = join(here, "..", "skill-src", "showcase-file.md");
/** Where the generated skill is shipped in the package. */
export const SKILL_FILE = join(here, "..", "skill", "showcase-file", "SKILL.md");
/** The same file where Claude Code in this repository finds it. */
export const REPO_SKILL_FILE = join(here, "..", "..", "..", ".claude", "skills", "showcase-file", "SKILL.md");

/** A list longer than this is cut to its first words, with its size, so the skill stays short; the full list is one command or tool call away. */
export const SHORT_LIST = 30;

function vocabularyBlock(): string {
  const lines = ["## The words a file may use", "", `Format: \`${SHOWCASE_FORMAT}\`. Shapes (what a generated series does): ${SHAPES.map((s) => `\`${s}\` (${SHAPE_MEANING[s]})`).join("; ")}.`, ""];
  for (const [name, words] of Object.entries(vocabulary())) {
    if (name === "format" || name === "shapes") continue;
    const shown = words.length <= SHORT_LIST ? words.join(", ") : `${words.slice(0, 12).join(", ")}, ... (all ${words.length}: \`showcase vocabulary\` or the \`showcase_vocabulary\` tool)`;
    lines.push(`- ${name}: ${shown}`);
  }
  return lines.join("\n");
}

function limitsBlock(): string {
  const l = LIMITS;
  return `- Limits: file at most ${l.fileBytes.toLocaleString("en")} bytes, logo at most ${Math.round(l.logoBytes / 1000)} KB (PNG or JPEG), at most ${l.workspaces} Workspaces, ${l.totalMetrics.toLocaleString("en")} Metrics in all, ${l.metricsPerWorkspace} Metrics and ${l.peoplePerWorkspace} people per Workspace, ${l.widgetsPerDashboard} widgets per Dashboard. \`check\` names every other limit with the mistake.`;
}

function questionsBlock(): string {
  const lines = ["## The core questions", "", "Ask them in this order (the follow-ups and the suggested answers: `showcase questions --json`).", ""];
  let n = 0;
  for (const section of BRIEF_SECTIONS) {
    const qs = coreQuestions().filter((q) => q.section === section);
    if (!qs.length) continue;
    lines.push(`**${SECTION_HEADINGS[section]}**`);
    for (const q of qs) lines.push(`${++n}. ${q.question}${q.challenge ? ` Challenge a vague answer: ${q.challenge}` : ""}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

function toolsBlock(): string {
  return [
    "## Tools",
    "",
    "With the offline MCP tool of this package (`ziffr-showcase-mcp`) you do not need the command line: `showcase_check` takes the text of a `showcase.json` and returns every mistake, `showcase_explain` says in plain words what a clean file builds, `showcase_vocabulary` lists the words a file may use. They run offline, read no folder (so logo files are not checked there; `showcase check <folder>` does) and build nothing: a person runs the folder.",
  ].join("\n");
}

/** The text of skill/showcase-file/SKILL.md: the template with the generated blocks filled in. */
export function skillText(template: string = readFileSync(SKILL_TEMPLATE, "utf8")): string {
  const blocks: Record<string, string> = {
    headings: BRIEF_SECTIONS.map((s) => `\`${SECTION_HEADINGS[s]}\``).join(", "),
    examples: EXAMPLES.join("|"),
    limits: limitsBlock(),
    tools: toolsBlock(),
    vocabulary: vocabularyBlock(),
    questions: questionsBlock(),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => {
    const v = blocks[k];
    if (v === undefined) throw new Error(`The skill template names an unknown block {{${k}}}.`);
    return v;
  });
}
