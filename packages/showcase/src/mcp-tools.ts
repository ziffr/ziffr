// The three offline tools of the Showcase MCP server (GLOSSARY: Showcase File): check a file's text, list the words a
// file may use, explain a clean file in plain words. Pure functions of the text they are given: no file is read, no
// network or database is touched, nothing is built. The text comes from a model, so it is untrusted: its size and type
// are checked here, first. Apply, reset, teardown, links and words are never tools (spec 0101 decision 47).
import { checkShowcaseText } from "./check.js";
import { explain } from "./explain.js";
import { mistakeLines, warningLines } from "./mistake-lines.js";
import { vocabulary } from "./vocabulary.js";

/** The most text a tool accepts, in bytes: more than the file limit allows a file, so the check itself names that mistake. */
export const MCP_TEXT_BYTES = 256 * 1024;
/** The longest name of a closed list a model may ask for. */
export const MCP_LIST_NAME_CHARS = 80;

/** What a tool answers: the words, and whether the call itself was wrong (a clean answer about a bad file is not an error). */
export type ToolAnswer = { text: string; isError: boolean };

const wrong = (text: string): ToolAnswer => ({ text, isError: true });

/** Rejects anything but a string of at most MCP_TEXT_BYTES; returns the problem in words, or undefined when it is fine. */
function textProblem(input: unknown): string | undefined {
  if (typeof input !== "string") return "The text of showcase.json must be a string.";
  if (Buffer.byteLength(input) > MCP_TEXT_BYTES) return `The text is larger than ${MCP_TEXT_BYTES / 1024} KB. A Showcase File is at most 1,000,000 bytes; use a loop for repeated Workspaces.`;
  return undefined;
}

/** showcase_check: every mistake of the file's text, in the words `showcase check` uses. Logo files are not looked for. */
export function showcaseCheck(text: unknown): ToolAnswer {
  const problem = textProblem(text);
  if (problem) return wrong(problem);
  const result = checkShowcaseText(text as string);
  return { text: result.ok ? ["showcase.json is a valid Showcase File.", ...warningLines("showcase.json", result)].join("\n") : mistakeLines("showcase.json", result).join("\n"), isError: false };
}

/** showcase_explain: what a clean file builds, in plain words; a file with mistakes gets the mistakes instead. */
export function showcaseExplain(text: unknown): ToolAnswer {
  const problem = textProblem(text);
  if (problem) return wrong(problem);
  const result = checkShowcaseText(text as string);
  if (!result.ok || !result.expanded) return { text: ["The file has mistakes, so it cannot be explained yet. Fix them first.", ...mistakeLines("showcase.json", result)].join("\n"), isError: false };
  return { text: explain(result.expanded).join("\n"), isError: false };
}

/** showcase_vocabulary: every closed list a file may use, or the one whose name is given (matched against the names, nothing else). */
export function showcaseVocabulary(list?: unknown): ToolAnswer {
  const all = vocabulary();
  if (list === undefined || list === "") return { text: Object.entries(all).map(([name, words]) => `${name}: ${words.join(", ")}`).join("\n"), isError: false };
  if (typeof list !== "string" || list.length > MCP_LIST_NAME_CHARS) return wrong("The list name must be a short string.");
  const wanted = list.trim().toLowerCase();
  const hit = Object.keys(all).find((name) => name.toLowerCase() === wanted);
  if (!hit) return wrong(`There is no list called “${list.slice(0, 40)}”. The lists are: ${Object.keys(all).join(", ")}.`);
  return { text: `${hit}: ${all[hit]!.join(", ")}`, isError: false };
}
