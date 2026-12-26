// The shape of a Partner Code (GLOSSARY: Partner Code). Pure: it arrives in a link or from a browser, so it is untrusted.

/** A Partner Code in its stored form (4 to 40 capital letters, digits and inner hyphens), or null for anything else. */
export function cleanPartnerCode(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40) return null;
  const code = raw.toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,38}[A-Z0-9]$/.test(code) ? code : null;
}
