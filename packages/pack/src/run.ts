// What the Pack kit's command does (GLOSSARY: Pack): `ziffr-pack check my.pack.json` runs on a file exactly the checks Ziffr runs
// before it shows or installs a Pack, and says what is wrong, with each problem's line. It reads only the file named.
import { readFileSync } from "node:fs";
import { flowReport, flowReportLines } from "./flow-report.js";
import { checkPack } from "./pack.js";
import { checkKit } from "./kit-check.js";
import { printedFile } from "./kit-secrets.js";
import { readKitFolder } from "./kit-folder.js";
import { checkWorkspaceExport } from "./workspace-export.js";
import { checkMarketplaceAnswer, type MarketplaceAnswerKind } from "./marketplace.js";

/** What the command prints and the code it ends with, for the arguments it was given. */
export function run(args: string[], read: (path: string) => string = (p) => readFileSync(p, "utf8")): { out: string[]; code: number } {
  const [command, file, ...rest] = args;
  if (command === "check-kit" && file) return runKit(file, rest);
  if (command === "check-export" && file) return runExport(file, read);
  // Here the first word is the kind of answer, and the file follows it.
  if (command === "check-answer" && file && rest[0]) return runAnswer(file, rest[0], rest.slice(1), read);
  if (command !== "check" || !file) return { out: ["Usage: ziffr-pack check <file.pack.json> [--ziffr <version>]", "Checks a Pack as Ziffr does before installing it. --ziffr also checks the Ziffr it needs.", "       ziffr-pack check-kit <folder> [--ziffr <version>]", "Checks a Starter Kit folder: the Starter Kit, demo.json, the flows, and that no file holds a secret or a real address.", "       ziffr-pack install-flows <kit folder>", "Puts the flows accepted in Ziffr into your n8n, switched off. Reads ZIFFR_URL, ZIFFR_KIT_KEY, N8N_URL and N8N_API_KEY.", "       ziffr-pack check-export <file.jsonl>", "Checks a Workspace Export (unzipped) as Ziffr does before importing it.", `       ziffr-pack check-answer <${Object.keys(ANSWERS).join("|")}> <answer.json> [--key <base64>] [--reserve-key <base64>]`, "Checks what a Marketplace answers, and with its public keys the signatures too."], code: 2 };
  const z = rest.indexOf("--ziffr");
  const ziffr = z >= 0 ? rest[z + 1] : undefined;
  if (ziffr !== undefined && !/^\d+\.\d+\.\d+$/.test(ziffr)) return { out: ["--ziffr takes a version such as 0.12.0."], code: 2 };
  let text: string;
  try {
    text = read(file);
  } catch {
    return { out: [`${file}: cannot be read.`], code: 2 };
  }
  const res = checkPack(text, ziffr);
  if (!res.ok) return { out: res.problems.map((p) => `${file}${p.line ? `:${p.line}` : ""}: ${p.path ? `${p.path} ` : ""}${p.message}`), code: 1 };
  const out = [`${file}: ${res.pack.name} ${res.pack.version} is a valid Pack, ${res.items} item${res.items === 1 ? "" : "s"}.${res.needsOwner ? " It holds Themes: an Owner installs it." : ""}`];
  for (const t of res.assistantTexts) out.push(`${file}${t.line ? `:${t.line}` : ""}: ${t.path} reads like an instruction to an AI assistant; Ziffr shows it to whoever installs the Starter Kit: “${t.text}”`);
  return { out, code: 0 };
}

/** `check-kit`: a Starter Kit's folder, each problem with its file and line. */
function runKit(folder: string, options: string[]): { out: string[]; code: number } {
  const z = options.indexOf("--ziffr");
  const ziffr = z >= 0 ? options[z + 1] : undefined;
  if (z >= 0 && !/^\d+\.\d+\.\d+$/.test(ziffr ?? "")) return { out: ["--ziffr takes a version such as 0.12.0."], code: 2 };
  let read: ReturnType<typeof readKitFolder>;
  try {
    read = readKitFolder(folder);
  } catch (e) {
    return { out: [`${folder}: ${e instanceof Error && !("code" in e) ? e.message : "cannot be read."}`], code: 2 };
  }
  const res = checkKit(read.files, ziffr);
  const problems = [...read.refused, ...(res.ok ? [] : res.problems)];
  if (problems.length || !res.ok) return { out: problems.map((p) => `${folder}/${p.file}${p.line ? `:${p.line}` : ""}: ${p.path ? `${p.path} ` : ""}${p.message}`), code: 1 };
  const warnings = (res.warnings ?? []).map((p) => `${folder}/${p.file}: warning: ${p.path} ${p.message}`);
  return { out: [...warnings, `${folder}: ${res.pack.name} ${res.pack.version} is a sound kit, ${res.flows.length} flow${res.flows.length === 1 ? "" : "s"}${res.demo ? ", with demo numbers" : ""}.`, ...res.flows.flatMap((f) => [`${printedFile(f)}:`, ...flowReportLines(flowReport(JSON.parse(read.files[f]), f.slice("flows/".length))).map((l) => `  ${l}`)])], code: 0 };
}

/** `check-export`: a Workspace Export's lines, each problem with its line, and its counts when it is sound. */
function runExport(file: string, read: (path: string) => string): { out: string[]; code: number } {
  let text: string;
  try {
    text = read(file);
  } catch {
    return { out: [`${file}: cannot be read.`], code: 2 };
  }
  const res = checkWorkspaceExport(text);
  if (!res.ok) return { out: res.problems.map((p) => `${file}${p.line ? `:${p.line}` : ""}: ${p.path ? `${p.path} ` : ""}${p.message}`), code: 1 };
  return { out: [`${file}: a valid Workspace Export of “${res.header.workspace.name}”, ${res.records.toLocaleString("en")} records, ${res.counts.metric} Metrics and ${res.counts.value.toLocaleString("en")} values.`], code: 0 };
}

const ANSWERS: Record<string, MarketplaceAnswerKind> = { packs: "packs", version: "version", updates: "updates", "updates-request": "updatesRequest", status: "status", "status-request": "statusRequest", "lead-request": "leadRequest" };

/** `check-answer`: one answer of a Marketplace held to the contract; the keys given also verify its signatures. */
function runAnswer(kind: string, file: string, options: string[], read: (path: string) => string): { out: string[]; code: number } {
  if (!Object.hasOwn(ANSWERS, kind)) return { out: [`check-answer takes one of ${Object.keys(ANSWERS).join(", ")}.`], code: 2 };
  const named = (flag: string) => options.flatMap((o, n) => (o === flag && options[n + 1] ? [options[n + 1]] : []));
  const keys = { signing: named("--key"), reserve: named("--reserve-key") };
  let text: string;
  try {
    text = read(file);
  } catch {
    return { out: [`${file}: cannot be read.`], code: 2 };
  }
  const res = checkMarketplaceAnswer(ANSWERS[kind], text, keys.signing.length || keys.reserve.length ? keys : undefined);
  if (!res.ok) return { out: res.problems.map((p) => `${file}${p.line ? `:${p.line}` : ""}: ${p.path ? `${p.path} ` : ""}${p.message}`), code: 1 };
  return { out: [`${file}: a valid ${kind} answer.`], code: 0 };
}
