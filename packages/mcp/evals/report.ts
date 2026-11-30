// The eval report as Markdown (tickets #614 and #1497; GLOSSARY: Metric), for a pull request body or a job summary:
// what the run spent, one table row per scenario run and what failed, and for the stance scenarios the passes per rule,
// by scenario and by language, with every answer to read. Pure, so it is easy to read and to change.
import { RULES } from "./rules";
import type { Outcome, Progress } from "./suite";
import { PRICE_NOTE, totalTokens, type Usage } from "./usage";

const mark = (ok: boolean) => (ok ? "pass" : "FAIL");
const passes = (o: Outcome) => o.finished && o.checks.every((c) => c.ok);
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: string[], rows: (string | number)[][]) => [row(head), row(head.map(() => "---")), ...rows.map(row)];
const oneLine = (s: string, max: number) => s.replace(/\s+/g, " ").slice(0, max);
const quoted = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)} [cut]` : s).split("\n").map((line) => `> ${line}`);

function spent(u: Usage): string[] {
  const cost = u.cost === null ? "unknown (no price for this model)" : `$${u.cost.toFixed(4)}`;
  return [...table(["Input tokens", "Output tokens", "Cache write tokens", "Cache read tokens", "Estimated cost"], [[u.input, u.output, u.cacheWrite, u.cacheRead, cost]]), "", PRICE_NOTE];
}

function failures(o: Outcome): string[] {
  const failed = o.checks.filter((c) => !c.ok).map((c) => `- ${c.name}${c.detail ? `: ${oneLine(c.detail, 300)}` : ""}`);
  return o.note ? [...failed, `- note: ${o.note}`] : failed;
}

function plain(outcomes: Outcome[]): string[] {
  const rows = outcomes.map((o) => [o.id, o.finished ? mark(passes(o)) : "unfinished", `${o.checks.filter((c) => c.ok).length}/${o.checks.length}`, o.questions, o.toolCalls, o.toolErrors.length, totalTokens(o.usage)]);
  const details = outcomes.filter((o) => !passes(o)).flatMap((o) => [
    "", `### ${o.id}${o.run > 1 ? `, run ${o.run}` : ""}`, "", ...failures(o), `- tools called: ${o.called.join(", ") || "none"}`,
    ...(o.words.length ? ["", `> ${oneLine(o.words[o.words.length - 1], 400)}`] : []),
  ]);
  return ["", "## Scenarios", "", ...table(["Scenario", "Result", "Checks", "Questions asked", "Tool calls", "Tool errors", "Tokens"], rows), ...details];
}

// Passes per rule over the finished runs. A rule broken in an unfinished run still shows, in the last column.
function perRule(label: string, groups: Map<string, Outcome[]>): string[] {
  const rows = [...groups].map(([key, runs]) => {
    const done = runs.filter((o) => o.finished);
    const unfinished = runs.filter((o) => !o.finished);
    const broken = [...new Set(unfinished.flatMap((o) => o.checks.filter((c) => !c.ok).map((c) => c.name)))];
    const rules = RULES.map((rule) => {
      const judged = done.filter((o) => !o.checks.find((c) => c.name === rule)?.notApplicable);
      return done.length && !judged.length ? "n/a" : `${judged.filter((o) => o.checks.find((c) => c.name === rule)?.ok).length}/${judged.length}`;
    });
    return [key, ...rules, unfinished.length ? `${unfinished.length} (failed: ${broken.join(", ") || "nothing"})` : "0"];
  });
  return table([label, ...RULES, "Unfinished"], rows);
}

const grouped = (outcomes: Outcome[], key: (o: Outcome) => string) =>
  outcomes.reduce((groups, o) => groups.set(key(o), [...(groups.get(key(o)) ?? []), o]), new Map<string, Outcome[]>());

// The whole conversation, so a person can read what the checks judged.
function answer(o: Outcome): string[] {
  const turns = o.said.flatMap((said, i) => ["", `Person: ${oneLine(said, 600)}`, "", ...(o.words[i] === undefined ? ["(no answer)"] : quoted(o.words[i], i === o.words.length - 1 ? 4000 : 1500))]);
  const verdict = o.finished ? mark(passes(o)) : "unfinished";
  const skipped = o.checks.filter((c) => c.notApplicable).map((c) => `- ${c.name}: not applicable`);
  return ["", `### ${o.id}, run ${o.run}: ${verdict}`, "", ...failures(o), ...skipped, `- tools called: ${o.called.join(", ") || "none"}`, ...turns];
}

function stance(outcomes: Outcome[]): string[] {
  const sorted = [...outcomes].sort((a, b) => a.id.localeCompare(b.id) || a.run - b.run);
  return [
    "", "## Stance scenarios: passes per rule", "", ...perRule("Scenario", grouped(sorted, (o) => o.id)),
    "", "## Stance scenarios: by language", "", ...perRule("Language", grouped(sorted, (o) => o.language)),
    "", "The language, number and inner-word checks are heuristics: read the answer before believing a failure.",
    "n/a: the rule does not apply. Numbers are not judged in an off-topic conversation, whose numbers are not Ziffr's.",
    "", "## Stance scenarios: the answers", ...sorted.flatMap(answer),
  ];
}

/** The report for the run so far on `model`. */
export function reportMarkdown(p: Progress, model: string): string {
  const [stanceRuns, plainRuns] = [p.outcomes.filter((o) => o.stance), p.outcomes.filter((o) => !o.stance)];
  const ended = p.stopped ? [`**Stopped early: ${p.stopped}.** This report is partial.`, ""] : [];
  const out = [
    `## MCP scenario evals (${model})`, "", ...ended,
    `${p.outcomes.filter(passes).length} of ${p.outcomes.length} runs pass every check (${p.planned} runs planned).`, "", ...spent(p.usage),
    ...(plainRuns.length ? plain(plainRuns) : []),
    ...(stanceRuns.length ? stance(stanceRuns) : []),
  ];
  return `${out.join("\n")}\n`;
}
