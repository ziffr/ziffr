// The new people (GLOSSARY: Submitter, Contact) New metric posts beside the chosen ones.

/** The `new_people` field as sent: untrusted, so only read as JSON of a bounded size here; the core checks every entry. */
export function newPeopleFrom(sent: unknown): unknown {
  if (typeof sent !== "string" || !sent || sent.length > 20000) return [];
  try {
    return JSON.parse(sent) as unknown;
  } catch {
    return [];
  }
}
