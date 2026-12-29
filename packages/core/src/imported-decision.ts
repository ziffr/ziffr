// The words of a decided Approval an Import brought in (GLOSSARY: Approval, Import). The task is held by the importing Owner,
// so who decided it in the earlier Installation stands only in these words, and the next export reads the name back from them.

/** A line from the file as plain words: control and invisible characters out, one space between words, cut to `max`. */
export const cleanLine = (text: string | undefined, max: number): string => (text ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Whether an Approval was given or the value sent back, where the file says. */
export type DecisionOutcome = "approved" | "sent_back";

const VERB = { approved: "Approved", sent_back: "Sent back", unknown: "Decided" } as const;

/** The task's words for an imported decision; `by` is a name from the file, already cut to one line. Without an outcome the words
 * say only that it was decided, so a value sent back is never worded like an Approval. */
export function importedDecisionText(by: string | undefined, outcome?: DecisionOutcome): string {
  const verb = VERB[outcome ?? "unknown"];
  if (by) return `${verb} in the earlier Installation by ${by}.${outcome ? "" : " The file does not say how."}`;
  return `${verb} in the earlier Installation. The file does not say who${outcome ? "." : " decided or how."}`;
}

/** Reads the decider's name and the outcome back out of the words `importedDecisionText` writes; null for any other words. */
export function readImportedDecision(words: string): { by?: string; outcome?: DecisionOutcome } | null {
  for (const outcome of ["approved", "sent_back", undefined] as const) {
    if (words === importedDecisionText(undefined, outcome)) return { outcome };
    const start = `${VERB[outcome ?? "unknown"]} in the earlier Installation by `;
    const end = outcome ? "." : ". The file does not say how.";
    const by = words.startsWith(start) && words.endsWith(end) ? words.slice(start.length, -end.length) : "";
    if (by && by.length <= 200) return { by, outcome };
  }
  return null;
}
