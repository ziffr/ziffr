// The words of a decided Approval an Import brought in (GLOSSARY: Approval, Import). The task is held by the importing Owner,
// so who decided it in the earlier Installation stands only in these words, and the next export reads the name back from them.

/** A line from the file as plain words: control and invisible characters out, one space between words, cut to `max`. */
export const cleanLine = (text: string | undefined, max: number): string => (text ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** The words for a decision whose decider the file does not name. */
export const IMPORTED_DECISION_UNNAMED = "Decided in the earlier Installation. The file does not say who decided or how.";

/** Reads the decider's name back out of the words `importedDecisionText` writes. */
export const IMPORTED_DECISION = /^Decided in the earlier Installation by (.{1,200})\. The file does not say how\.$/;

/** The task's words for an imported decision; `by` is a name from the file, already cut to one line. */
export const importedDecisionText = (by: string | undefined): string => (by ? `Decided in the earlier Installation by ${by}. The file does not say how.` : IMPORTED_DECISION_UNNAMED);
