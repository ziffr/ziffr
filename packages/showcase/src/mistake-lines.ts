// The words `showcase check` prints for each mistake (GLOSSARY: Showcase File), shared by the command and the offline
// MCP tool so a model and a person read the same sentences. Pure: no file, no network.
import type { CheckResult } from "./check.js";

/** The text form of the mistakes: one block each, with the line, and a count at the end. `file` names the file in the first line of each block. */
export function mistakeLines(file: string, result: CheckResult): string[] {
  const out: string[] = [];
  for (const m of result.mistakes) {
    out.push(`${file}${m.line ? `:${m.line}` : ""}  ${m.path || "(file)"}`);
    out.push(`  ${m.message}`);
    if (m.allowed?.length) out.push(`  Allowed: ${m.allowed.slice(0, 20).join(", ")}${m.allowed.length > 20 ? `, ... (${m.allowed.length} in all; run showcase vocabulary)` : ""}`);
    if (m.limit) out.push(`  Limit: ${m.limit}`);
    if (m.didYouMean) out.push(`  Did you mean “${m.didYouMean}”?`);
    out.push(`  Fix: ${m.fix}`);
  }
  out.push(`${result.mistakes.length} mistake${result.mistakes.length === 1 ? "" : "s"}.`);
  out.push(...warningLines(file, result));
  return out;
}

/** The warnings of a check, one block each, then a count. Empty when there are none: a warning never fails a check. */
export function warningLines(file: string, result: CheckResult): string[] {
  if (result.warnings.length === 0) return [];
  const out = ["", "Worth a look (these do not fail the check):"];
  for (const w of result.warnings) out.push(`${file}${w.line ? `:${w.line}` : ""}  ${w.path || "(file)"}`, `  ${w.message}`, `  Fix: ${w.fix}`);
  out.push(`${result.warnings.length} warning${result.warnings.length === 1 ? "" : "s"}.`);
  return out;
}
