// The Showcase kit's command (GLOSSARY: Showcase File): `showcase check <folder> [--json]`, `showcase vocabulary` and
// `showcase explain <folder>`. Reads a folder (showcase.json and the logo files it names), never anything else, and
// never runs anything in it. Returns its output and exit code so tests need no process.
import { closeSync, constants, existsSync, lstatSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { buildState } from "./build-state.js";
import { BRIEF_QUESTIONS, SECTION_HEADINGS } from "./brief-questions.js";
import { checkShowcaseText, type CheckResult } from "./check.js";
import { explain } from "./explain.js";
import { handover } from "./handover.js";
import { vocabulary } from "./vocabulary.js";
import { EXAMPLES, newFolder } from "./wrapper.js";

/** What a command printed and how it ended: 0 when all is well, 1 when the file has mistakes, 2 when it was misused. */
export type RunResult = { out: string[]; code: number };

const USAGE = ["Usage:", "  showcase check <folder> [--json]   every mistake in the folder's showcase.json, at once", "  showcase vocabulary [--json]       every closed list a file may use", "  showcase handover <folder>         writes handover.md: the customer-facing document, from the verified file (never the brief, seeds or comments)", "  showcase explain <folder>          what the file will build, in plain words", `  showcase new <folder> [--from ${EXAMPLES.join("|")}] [--interview]   a new folder made from an example, with a TODO brief (--interview adds brief-interview.md: the questions as a checklist)`, "  showcase questions [--json]        the interview questions that build a brief, in the order to ask them", "  showcase run <folder> --as <admin email> [--id <id>]   check, build, verify, then print each made-up person's visit link; no browser (needs the database)", "  showcase gate <folder> --as <admin email> [--id <id>]   run, then the browser check of the built app: the last step before a Showcase is shared (exit 1 on any difference)", "  showcase doctor [--as <admin email>]   what is ready and what is not (needs the database)"];

/** Reads the folder's showcase.json; logo files are read only from the folder, never from outside it. */
function readFolder(folder: string): { text: string; readFile: (p: string) => Uint8Array | undefined } | string {
  const root = resolve(folder);
  const file = join(root, "showcase.json");
  if (!existsSync(file) || !statSync(file).isFile()) return `${folder} has no showcase.json.`;
  return {
    text: readFileSync(file, "utf8"),
    readFile: (p) => {
      const at = resolve(root, p);
      if (!at.startsWith(root + sep) || !existsSync(at) || !statSync(at).isFile()) return undefined;
      return new Uint8Array(readFileSync(at));
    },
  };
}

function checkFolder(folder: string): CheckResult | string {
  const read = readFolder(folder);
  if (typeof read === "string") return read;
  return checkShowcaseText(read.text, { readFile: read.readFile });
}

/** The text form of the mistakes: one block each, with the line. */
function mistakeLines(folder: string, result: CheckResult): string[] {
  const out: string[] = [];
  for (const m of result.mistakes) {
    out.push(`${folder}/showcase.json${m.line ? `:${m.line}` : ""}  ${m.path || "(file)"}`);
    out.push(`  ${m.message}`);
    if (m.allowed?.length) out.push(`  Allowed: ${m.allowed.slice(0, 20).join(", ")}${m.allowed.length > 20 ? `, ... (${m.allowed.length} in all; run showcase vocabulary)` : ""}`);
    if (m.limit) out.push(`  Limit: ${m.limit}`);
    if (m.didYouMean) out.push(`  Did you mean “${m.didYouMean}”?`);
    out.push(`  Fix: ${m.fix}`);
  }
  out.push(`${result.mistakes.length} mistake${result.mistakes.length === 1 ? "" : "s"}.`);
  return out;
}

/** Runs the command with its arguments (without `node` and the script). */
export function run(args: string[]): RunResult {
  if (args[0] === "new") {
    const interview = args.includes("--interview");
    const rest = args.filter((a) => a !== "--interview");
    const from = rest.indexOf("--from") >= 0 ? rest[rest.indexOf("--from") + 1] : "fund";
    const folder = rest[1];
    if (!folder || folder.startsWith("--") || rest.length > (rest.indexOf("--from") >= 0 ? 4 : 2)) return { out: USAGE, code: 2 };
    return newFolder(folder, from ?? "fund", undefined, interview);
  }
  if (args[0] === "build-state" && args.length === 1) {
    const s = buildState(process.cwd());
    return { out: [s.stale ? `stale: ${s.reason}` : `fresh: ${s.reason}`], code: s.stale ? 1 : 0 };
  }
  const json = args.includes("--json");
  const [command, folder, ...rest] = args.filter((a) => a !== "--json");
  if (command === "questions" && folder === undefined) {
    if (json) return { out: [JSON.stringify(BRIEF_QUESTIONS, null, 2)], code: 0 };
    return { out: BRIEF_QUESTIONS.map((q, i) => `${i + 1}. [${SECTION_HEADINGS[q.section]}] ${q.question}${q.askIf ? `  (only if: ${q.askIf.says})` : ""}`), code: 0 };
  }
  if (command === "vocabulary" && folder === undefined) {
    const v = vocabulary();
    return { out: json ? [JSON.stringify(v, null, 2)] : Object.entries(v).map(([k, words]) => `${k}: ${words.join(", ")}`), code: 0 };
  }
  if ((command === "check" || command === "explain" || command === "handover") && folder && rest.length === 0) {
    const result = checkFolder(folder);
    if (typeof result === "string") return { out: [result], code: 2 };
    if (command === "check") {
      if (json) return { out: [JSON.stringify({ ok: result.ok, mistakes: result.mistakes }, null, 2)], code: result.ok ? 0 : 1 };
      return result.ok ? { out: [`${folder}/showcase.json is a valid Showcase File.`], code: 0 } : { out: mistakeLines(folder, result), code: 1 };
    }
    if (!result.ok || !result.expanded) return { out: ["The file has mistakes, so it cannot be explained yet. Run showcase check first.", ...mistakeLines(folder, result)], code: 1 };
    if (command === "handover") {
      const text = `${handover(result.expanded).join("\n")}\n`;
      // A folder cloned from elsewhere may hold handover.md as a link to another file: never write through it.
      const target = join(resolve(folder), "handover.md");
      const notPlain = { out: [`${folder}/handover.md is not a plain file (a link or a folder); remove it and run again.`], code: 1 };
      const there = lstatSync(target, { throwIfNoEntry: false });
      if (there && !there.isFile()) return notPlain;
      try {
        // O_NOFOLLOW also refuses a link made between the check and the write, and a dangling link.
        const fd = openSync(target, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o644);
        try { writeFileSync(fd, text); } finally { closeSync(fd); }
      } catch { return notPlain; }
      return { out: [`Wrote ${folder}/handover.md. Read it before it goes to the customer; it holds no seed, comment or brief text.`], code: 0 };
    }
    return { out: explain(result.expanded), code: 0 };
  }
  return { out: USAGE, code: 2 };
}
