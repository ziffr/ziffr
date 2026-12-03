// The name typed to confirm a deletion (GLOSSARY: Workspace Deletion Request; spec 0084 decision 6): the check every
// destructive dialog of the operator and the Owner shares, so a slip never deletes the wrong Workspace.

/** True when `typed` is exactly `name`: the same letters, case and accents (Unicode-normalised), ignoring spaces at the ends. */
export function typedNameMatches(typed: unknown, name: string): boolean {
  if (typeof typed !== "string" || typed.length > 400 || !name.trim()) return false;
  return typed.trim().normalize("NFC") === name.trim().normalize("NFC");
}
