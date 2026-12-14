// The interview questions (GLOSSARY: Showcase File) are data: they must stay valid as the format and the guide change.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BRIEF_QUESTIONS, BRIEF_SECTIONS, BRIEF_TOPICS, coreQuestions, FOLLOW_UP_STEPS, SECTORS, topicProgress } from "./brief-questions.js";
import { run } from "./run.js";
import { EXAMPLES } from "./wrapper.js";

type Node = { properties?: Record<string, Node>; items?: Node; anyOf?: Node[] };
const schema = JSON.parse(readFileSync(fileURLToPath(new URL("../schema/showcase.schema.json", import.meta.url)), "utf8")) as Node;

/** Whether a dotted field path of the guide (`workspaces[].people[].mix`) exists in the schema, loop variants included. */
function fieldExists(path: string): boolean {
  let nodes: Node[] = [schema];
  for (const part of path.split(".")) {
    const name = part.replace(/\[\]$/, "");
    const next: Node[] = [];
    for (const n of nodes) {
      for (const v of n.anyOf ?? [n]) {
        const child = v.properties?.[name];
        if (child) next.push(part.endsWith("[]") ? (child.items ?? child) : child);
      }
    }
    if (next.length === 0) return false;
    nodes = next;
  }
  return true;
}

const guide = readFileSync(fileURLToPath(new URL("../../../docs/guides/showcases.md", import.meta.url)), "utf8");
const skill = readFileSync(fileURLToPath(new URL("../../../.claude/skills/showcase-file/SKILL.md", import.meta.url)), "utf8");

describe("brief questions", () => {
  it("has 15 to 18 core questions and every id once", () => {
    expect(coreQuestions().length).toBeGreaterThanOrEqual(15);
    expect(coreQuestions().length).toBeLessThanOrEqual(18);
    const ids = BRIEF_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("covers every section of the brief, in the order of the sections", () => {
    const seen = BRIEF_QUESTIONS.map((q) => BRIEF_SECTIONS.indexOf(q.section));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    for (const s of BRIEF_SECTIONS) expect(BRIEF_QUESTIONS.some((q) => q.section === s)).toBe(true);
  });

  it("gives every question a suggested answer for each sector, and sectors are the examples", () => {
    expect([...SECTORS]).toEqual([...EXAMPLES]);
    for (const q of BRIEF_QUESTIONS) {
      expect(q.question.length).toBeGreaterThan(10);
      expect(q.why.length).toBeGreaterThan(10);
      expect(q.research.length).toBeGreaterThan(5);
      for (const s of SECTORS) expect(q.suggested[s]?.length).toBeGreaterThan(1);
    }
  });

  it("lets a follow-up point only at an earlier question", () => {
    BRIEF_QUESTIONS.forEach((q, i) => {
      if (!q.askIf) return;
      const at = BRIEF_QUESTIONS.findIndex((p) => p.id === q.askIf!.question);
      expect(at, `${q.id} asks after ${q.askIf.question}`).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(i);
      expect(q.askIf.says.length).toBeGreaterThan(3);
    });
  });

  it("names only fields the format has", () => {
    for (const q of BRIEF_QUESTIONS) {
      expect(q.fields.length).toBeGreaterThan(0);
      for (const f of q.fields) expect(fieldExists(f), `${q.id}: ${f}`).toBe(true);
    }
  });

  it("never puts a real address or a forbidden word in a question", () => {
    const text = JSON.stringify(BRIEF_QUESTIONS);
    expect(text).not.toMatch(/@(?!.*\.invalid)[a-z0-9-]+\.[a-z]{2,}/i);
    expect(text).not.toMatch(/\bKPI\b/);
  });

  it("is what the guide and the skill say: the interview mode and the guide section exist", () => {
    expect(skill).toMatch(/INTERVIEW MODE/);
    expect(skill).toContain("brief-questions.ts");
    expect(skill).toContain("showcase questions");
    expect(guide).toContain("## Start with the interview");
  });
});

describe("the topics of the dialog", () => {
  it("are 15, each question belongs to exactly one, and every named question exists", () => {
    expect(BRIEF_TOPICS).toHaveLength(15);
    const named = BRIEF_TOPICS.flatMap((t) => t.questions);
    expect(new Set(named).size).toBe(named.length);
    expect([...named].sort()).toEqual(BRIEF_QUESTIONS.map((q) => q.id).sort());
    expect(new Set(BRIEF_TOPICS.map((t) => t.id)).size).toBe(15);
    for (const t of BRIEF_TOPICS) expect(t.done.length).toBeGreaterThan(10);
  });
  it("asks a follow-up only after the question it hangs off", () => {
    const order = BRIEF_TOPICS.flatMap((t) => t.questions);
    BRIEF_QUESTIONS.forEach((q) => {
      if (q.askIf) expect(order.indexOf(q.askIf.question), q.id).toBeLessThan(order.indexOf(q.id));
    });
  });
  it("shows the progress and allows three follow-ups, the third offering the exits", () => {
    expect(topicProgress(3)).toBe("Topic 3 of 15: The key numbers");
    expect(FOLLOW_UP_STEPS).toHaveLength(3);
    expect(FOLLOW_UP_STEPS[2]).toMatch(/postponed/);
  });
});

describe("showcase questions and new --interview", () => {
  it("prints the questions as lines and as JSON", () => {
    const lines = run(["questions"]);
    expect(lines.code).toBe(0);
    expect(lines.out).toHaveLength(BRIEF_QUESTIONS.length);
    const json = run(["questions", "--json"]);
    expect(JSON.parse(json.out[0]!)).toHaveLength(BRIEF_QUESTIONS.length);
  });

  it("writes brief-interview.md next to the brief, and not otherwise", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "showcase-interview-")), "mine");
    expect(run(["new", dir, "--from", "boreal-chemicals", "--interview"]).code).toBe(0);
    const text = readFileSync(join(dir, "brief-interview.md"), "utf8");
    for (const q of BRIEF_QUESTIONS) expect(text).toContain(q.question);
    expect(text).toContain("Boreal Specialty Chemicals");
    expect(run(["check", dir]).code).toBe(0);
    const plain = join(mkdtempSync(join(tmpdir(), "showcase-interview-")), "plain");
    run(["new", plain]);
    expect(existsSync(join(plain, "brief-interview.md"))).toBe(false);
  });
});
