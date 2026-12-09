// English only for launch (spec 0099): the owner-editable note the agent adds when a visitor writes in another language, and the small
// script check the server uses as one of two signals that a visitor did not write English (the other is the model's own flag on
// suggest_next_step). Why it matters: the consent sentence for "stay in touch" exists only in English, so it is never offered to such a visitor.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The committed note file; LANGUAGE_NOTE_FILE overrides the path. */
export const DEFAULT_LANGUAGE_NOTE_FILE = fileURLToPath(new URL("../content/language-note.md", import.meta.url));

/** Reads the note: whole-line `//` comments and blank lines are dropped; an empty result means "no note". A missing file also means none. */
export function loadLanguageNote(file: string): string {
  let raw: string;
  try { raw = readFileSync(file, "utf8"); } catch { return ""; }
  return raw.split("\n").filter((l) => !l.trimStart().startsWith("//")).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
}

/**
 * True when more than 30% of the letters are outside Basic Latin and Latin-1 (Japanese, Cyrillic, Arabic, Greek, ...). It cannot see
 * German, French or Spanish: those use Latin-1 letters, so for them only the model's flag and the prompt apply.
 */
export function looksNonEnglish(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const foreign = letters.filter((c) => c.charCodeAt(0) > 0xff).length;
  return foreign / letters.length > 0.3;
}
