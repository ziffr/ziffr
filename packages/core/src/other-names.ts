// A Metric's Other Names (spec 0077; GLOSSARY: Other Name, Metric Description): the other words it is known by, such as
// "kcal" or "Kalorien" for "Calories", in any language and script. Pure, so the browser's forms and the core use one
// label and one set of limits.
// Security: the text is untrusted. It is checked and bounded here, drawn as text only and never followed as markup.

/** The most Other Names one Metric holds. */
export const OTHER_NAMES_MAX = 10;

/** The most characters one Other Name holds. */
export const OTHER_NAME_MAX = 60;

/** What screens call them. */
export const OTHER_NAMES_LABEL = "Other names";

/** What the forms say under the field. */
export const OTHER_NAMES_HINT = `Other words people use for this Metric, such as “kcal” or “Kalorien”. One per line, at most ${OTHER_NAMES_MAX}.`;

/** Marks that change how neighbouring characters join or are drawn: some scripts and emoji need them. */
const JOINERS = /[\u200C\u200D\uFE0F]/g;

// Control and format characters (bidi controls, zero width marks, Unicode tag characters, the soft hyphen), private-use
// and unassigned code points, and blank fillers: a name must look like what it is.
const UNSAFE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u115F\u1160\u180E\u3164\uFFA0\uFE00-\uFE0E\u{E0100}-\u{E01EF}\u2028\u2029]/u;

/** Whether a name holds characters that would make it look like something else than it is. Joiners are allowed. */
export function hasUnsafeCharacters(name: string): boolean {
  return UNSAFE.test(name.replace(JOINERS, ""));
}

/** One name as it is stored: Unicode NFC, ends trimmed, every run of white space (line breaks too) one space. Whether
 * the result is allowed is `otherNameProblem`'s to say. */
export function normaliseOtherName(text: string): string {
  return text.normalize("NFC").replace(/\s+/gu, " ").trim();
}

/** Why a normalised name cannot be an Other Name, or null when it can. */
export function otherNameProblem(name: string): string | null {
  if ([...name].length > OTHER_NAME_MAX) return `An other name is at most ${OTHER_NAME_MAX} characters.`;
  if (hasUnsafeCharacters(name)) return "An other name is plain text, without control characters.";
  if (!/[\p{L}\p{N}\p{S}]/u.test(name)) return "An other name has at least one letter, number or sign.";
  return null;
}

/** What two names that read the same have in common: capital letters, width forms and joining marks aside. */
export function otherNameKey(name: string): string {
  return normaliseOtherName(name.normalize("NFKC").replace(JOINERS, "")).toLowerCase().replace(/ς/g, "σ");
}

/** The Other Names to keep from untrusted input (a list of texts), in the order given, or why they are refused. Blank
 * entries, repeats and the Metric's own `metricName` are left out; too many or too long is refused, never cut. */
export function cleanOtherNames(input: unknown, metricName = ""): { names: string[] } | { error: string } {
  const notAList = { error: "Other names are a list of texts." };
  const tooMany = { error: `A Metric has at most ${OTHER_NAMES_MAX} other names.` };
  if (!Array.isArray(input)) return notAList;
  // Bounded before any work: repeats and blank lines are forgiven, a huge list is not read.
  if (input.length > OTHER_NAMES_MAX * 5) return tooMany;
  const seen = new Set([otherNameKey(metricName)]);
  const names: string[] = [];
  for (const entry of input) {
    if (typeof entry !== "string") return notAList;
    if (entry.length > OTHER_NAME_MAX * 20) return { error: `An other name is at most ${OTHER_NAME_MAX} characters.` };
    const name = normaliseOtherName(entry);
    if (!name) continue;
    const problem = otherNameProblem(name);
    if (problem) return { error: problem };
    const key = otherNameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names.length > OTHER_NAMES_MAX ? tooMany : { names };
}

/** The names a stored value holds (the opened text of the column, or the list a Version keeps); anything that is not an
 * allowed name is left out, so a damaged value reads as fewer names. */
export function otherNamesFrom(stored: unknown): string[] {
  let list: unknown = stored;
  if (typeof stored === "string") {
    try {
      list = JSON.parse(stored);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter((n): n is string => typeof n === "string" && n !== "" && otherNameProblem(n) === null).slice(0, OTHER_NAMES_MAX);
}

/** How cleaned names are stored: one JSON list, or null when there are none. */
export function storedOtherNames(names: readonly string[]): string | null {
  return names.length ? JSON.stringify(names) : null;
}

/** The names a form's text field holds, one per line. */
export function otherNamesFromLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");
}

/** The sentence for words a Pack's entry could not give (#2507). Words are named only for a clash with a Metric the
 * person sees; the rest are only counted, so the sentence never says that a hidden Metric answers to a word. */
export function otherNamesLeftOutText(left: { metric: string; names: string[]; hidden: number }[]): string {
  const named = left.filter((l) => l.names.length);
  const hidden = left.reduce((n, l) => n + l.hidden, 0);
  const parts: string[] = [];
  if (named.length) parts.push(`Some other names were left out because they are already used in this Workspace: ${named.map((l) => `${l.metric}: ${l.names.join(", ")}`).join("; ")}.`);
  if (hidden) parts.push(`${hidden} other ${hidden === 1 ? "name was" : "names were"} left out because ${hidden === 1 ? "it is" : "they are"} already in use.`);
  return parts.join(" ");
}
