// `--format github` (GLOSSARY: Showcase File; spec 0102 ticket 2): a mistake as a GitHub annotation line and as safe comment
// text. A file's words are untrusted: a label may hold HTML, an @name, `::` or a newline, and none of it may act as a
// command, a link, a mention or markup. Pure.
import type { Mistake } from "./expand.js";

/** Escapes text for the data part of a workflow command (a newline or `%` must not end it or start another). */
export function escapeData(s: string): string {
  return s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

/** Escapes text for a property of a workflow command (file, line, title). */
export function escapeProperty(s: string): string {
  return escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

const BREAKS = new RegExp(`[\\r\\n${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]+`, "g");
const ZERO_WIDTH = String.fromCharCode(0x200b);

/** Makes untrusted text inert in a Markdown comment: no HTML, no mention, no link, no code span, one line. */
export function escapeMarkdown(s: string): string {
  return s
    .replace(BREAKS, " ")
    .replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"))
    .replace(/[\\`*_[\]()!#|~]/g, (c) => `\\${c}`)
    .replace(/@/g, `@${ZERO_WIDTH}`)
    .replace(/:\/\//g, `:${ZERO_WIDTH}//`);
}

/** One `::error` annotation line per mistake, on the file and line it names. */
export function githubAnnotations(file: string, mistakes: readonly Mistake[]): string[] {
  return mistakes.map((m) => `::error file=${escapeProperty(file)}${m.line ? `,line=${m.line}` : ""},title=${escapeProperty(m.path || "(file)")}::${escapeData(`${m.message} ${m.fix}`)}`);
}

/** Takes every `::` out of a line, so no text of a file or a server can start a workflow command (spec 0102 decision 8). */
const noCommand = (s: string): string => s.replace(/:{2,}/g, ": :");

/** The lines of a command's result for a GitHub job (`--format github`): a failure is one annotation per line, a success is plain lines made safe for a
 * job summary (no HTML, no mention, no link, no workflow command). The lines are data, whatever they hold. */
export function githubOutput(out: readonly string[], code: number): string[] {
  const lines = out.filter((l) => l.trim() !== "");
  return code === 0
    ? lines.map((l) => noCommand(escapeMarkdown(l)))
    : lines.map((l) => `::error title=Showcase::${escapeData(noCommand(l))}`);
}
