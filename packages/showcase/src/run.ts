// The Showcase kit's command (GLOSSARY: Showcase File): `showcase check <folder> [--json]`, `showcase vocabulary` and
// `showcase explain <folder>`. Reads a folder (showcase.json and the logo files it names), never anything else, and
// never runs anything in it. Returns its output and exit code so tests need no process.
import { closeSync, constants, existsSync, lstatSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { buildState } from "./build-state.js";
import { BRIEF_QUESTIONS, SECTION_HEADINGS } from "./brief-questions.js";
import { checkShowcaseText, type CheckResult } from "./check.js";
import { mistakeLines, warningLines } from "./mistake-lines.js";
import { explain } from "./explain.js";
import { githubAnnotations } from "./github-format.js";
import { diffPlans, plan, planText, type ShowcasePlan } from "./plan.js";
import { checkRepoConfig, folderProblem, REPO_CONFIG_FILE } from "./repo-config.js";
import { handover } from "./handover.js";
import { handoverHtml } from "./handover-html.js";
import { vocabulary } from "./vocabulary.js";
import { EXAMPLES, newFolder } from "./wrapper.js";

/** What a command printed and how it ended: 0 when all is well, 1 when the file has mistakes, 2 when it was misused. */
export type RunResult = { out: string[]; code: number };

const USAGE = ["Usage:", "  showcase check <folder> [--json]   every mistake in the folder's showcase.json, at once", "  showcase check <folder> --format github   the same as GitHub annotations", "  showcase repo check [<root>] [--json] [--format github]   ziffr-showcase.yml at the repository root: every folder exists and holds a showcase.json, ids are short and unique, no secret", "  showcase vocabulary [--json]       every closed list a file may use", "  showcase handover <folder>         writes handover.md: the customer-facing document, from the verified file (never the brief, seeds or comments)", "  showcase handover <folder> --html [--base https://showcase.ziffr.net]   prints the customer handover summary as one HTML page (requirements, arrival, who gets what, open questions); redirect it: > out.html", "  showcase explain <folder> [--json]   what the file will build, in plain words; --json is the structured plan (64 KB at most)", "  showcase diff <folder> <folder>    what two folders build differently, in plain words; offline", `  showcase new <folder> [--from ${EXAMPLES.join("|")}] [--interview]   a new folder made from an example, with a TODO brief (--interview adds brief-interview.md: the questions as a checklist)`, "  showcase questions [--json]        the interview questions that build a brief, in the order to ask them", "  showcase interview-form <data.json> [--out <file.html>]   the open questions of an interview as one HTML file to answer offline", "  showcase run <folder> --as <admin email> [--id <id>]   check, build, verify, then print each made-up person's visit link; no browser (needs the database)", "  showcase gate <folder> --as <admin email> [--id <id>]   run, then the browser check of the built app: the last step before a Showcase is shared (exit 1 on any difference)", "  showcase doctor [--as <admin email>]   what is ready and what is not (needs the database)", "  showcase status|list|versions|diff|push|apply|apply-from-git|verify|reset|teardown|extend|link|login ...   with a Showcase Key against a Showcase service, no database on this machine; add --local for the old mode that builds here (with --as)"];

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

/** Reads and checks a folder's showcase.json; a sentence when there is none. */
export function checkFolder(folder: string): CheckResult | string {
  const read = readFolder(folder);
  if (typeof read === "string") return read;
  return checkShowcaseText(read.text, { readFile: read.readFile });
}

/** `showcase repo check`: reads ziffr-showcase.yml at the root and asks the disk only whether each named folder holds a plain showcase.json inside the root. */
function repoCheck(rootArg: string, json: boolean, github: boolean): RunResult {
  const root = resolve(rootArg);
  const configPath = join(root, REPO_CONFIG_FILE);
  const info = lstatSync(configPath, { throwIfNoEntry: false });
  if (!info || !info.isFile()) return { out: [`${rootArg} has no ${REPO_CONFIG_FILE} (a plain file).`], code: 2 };
  const result = checkRepoConfig(readFileSync(configPath, "utf8"), {
    hasShowcase: (folder) => {
      if (folderProblem(folder)) return false;
      const dir = resolve(root, folder);
      if (dir !== root && !dir.startsWith(root + sep)) return false;
      // A folder or file that is a link could point outside the repository: it does not count.
      let at = root;
      for (const part of folder === "." ? [] : folder.split("/")) {
        at = join(at, part);
        const st = lstatSync(at, { throwIfNoEntry: false });
        if (!st || !st.isDirectory()) return false;
      }
      const file = lstatSync(join(dir, "showcase.json"), { throwIfNoEntry: false });
      return !!file && file.isFile();
    },
  });
  if (github) return { out: githubAnnotations(REPO_CONFIG_FILE, result.mistakes), code: result.ok ? 0 : 1 };
  if (json) return { out: [JSON.stringify({ ok: result.ok, mistakes: result.mistakes }, null, 2)], code: result.ok ? 0 : 1 };
  if (result.ok) return { out: [`${REPO_CONFIG_FILE} is valid: ${result.config!.showcases.length} Showcase${result.config!.showcases.length === 1 ? "" : "s"}.`], code: 0 };
  const out: string[] = [];
  for (const m of result.mistakes) out.push(`${REPO_CONFIG_FILE}${m.line ? `:${m.line}` : ""}  ${m.path}`, `  ${m.message}`, `  Fix: ${m.fix}`);
  out.push(`${result.mistakes.length} mistake${result.mistakes.length === 1 ? "" : "s"}.`);
  return { out, code: 1 };
}

/** `showcase diff <a> <b>`: both folders must be valid files; the answer is the sentences of `diffPlans`. */
function diffFolders(a: string, b: string): RunResult {
  const plans: ShowcasePlan[] = [];
  for (const folder of [a, b]) {
    const result = checkFolder(folder);
    if (typeof result === "string") return { out: [result], code: 2 };
    if (!result.ok || !result.expanded) return { out: [`${folder} has mistakes, so it cannot be compared yet. Run showcase check first.`, ...mistakeLines(`${folder}/showcase.json`, result)], code: 1 };
    plans.push(plan(result.expanded));
  }
  return { out: diffPlans(plans[0]!, plans[1]!), code: 0 };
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
  const fi = args.indexOf("--format");
  const github = fi >= 0 && args[fi + 1] === "github";
  if (fi >= 0 && !github) return { out: USAGE, code: 2 };
  const html = args.includes("--html");
  const bi = args.indexOf("--base");
  if (bi >= 0 && !/^https:\/\/[^\s/]+$/.test(args[bi + 1] ?? "")) return { out: ["--base takes the Showcase's own https address, such as https://showcase.ziffr.net (no path, no sign-in part)."], code: 2 };
  const plain = args.filter((a, i) => a !== "--json" && a !== "--html" && !(fi >= 0 && (i === fi || i === fi + 1)) && !(bi >= 0 && (i === bi || i === bi + 1)));
  if (plain[0] === "repo" && plain[1] === "check" && plain.length <= 3) return repoCheck(plain[2] ?? ".", json, github);
  if (plain[0] === "diff") return plain.length === 3 ? diffFolders(plain[1]!, plain[2]!) : { out: USAGE, code: 2 };
  const [command, folder, ...rest] = plain;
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
      if (github) return { out: githubAnnotations(`${folder}/showcase.json`, result.mistakes), code: result.ok ? 0 : 1 };
      if (json) return { out: [JSON.stringify({ ok: result.ok, mistakes: result.mistakes, warnings: result.warnings }, null, 2)], code: result.ok ? 0 : 1 };
      return result.ok ? { out: [`${folder}/showcase.json is a valid Showcase File.`, ...warningLines(`${folder}/showcase.json`, result)], code: 0 } : { out: mistakeLines(`${folder}/showcase.json`, result), code: 1 };
    }
    if (!result.ok || !result.expanded) return { out: ["The file has mistakes, so it cannot be explained yet. Run showcase check first.", ...mistakeLines(`${folder}/showcase.json`, result)], code: 1 };
    if (command === "handover" && html) {
      // The logo is read through the same folder reader as the check (inside the folder, a plain PNG or JPEG), then handed over as a data address.
      const theme = result.expanded.themes?.find((t) => t.name === result.expanded!.workspaces[0]?.theme) ?? result.expanded.themes?.[0];
      const read = readFolder(folder);
      const bytes = theme?.logo && typeof read !== "string" ? read.readFile(theme.logo) : undefined;
      const logoDataUri = bytes && theme?.logo ? `data:image/${/\.png$/.test(theme.logo) ? "png" : "jpeg"};base64,${Buffer.from(bytes).toString("base64")}` : undefined;
      return { out: [handoverHtml(result.expanded, { ...(logoDataUri ? { logoDataUri } : {}), ...(bi >= 0 ? { baseUrl: args[bi + 1]! } : {}) })], code: 0 };
    }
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
    return { out: json ? [planText(plan(result.expanded))] : explain(result.expanded), code: 0 };
  }
  return { out: USAGE, code: 2 };
}
