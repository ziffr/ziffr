// The name of the Installation's implicit Organisation (GLOSSARY: Organisation, spec 0086; ticket #2119). A self-hosted
// Installation starts with one Organisation named "Installation", which is not what a person calls their organisation: the
// installer asks for a name (ZIFFR_ORGANISATION_NAME) and docker/migrate.mjs puts it there on the start. Pure rules only,
// so docker/organisation-name.test.mjs can check them; docker/init.mjs and docker/migrate.mjs do the reading and writing.

/** The name the migration gives the implicit Organisation; only an Organisation still called this is ever renamed. */
export const INITIAL_NAME = "Installation";
/** What a new Installation's Organisation is called when nobody gave a name. */
export const FALLBACK_NAME = "My organisation";
const MAX_LENGTH = 80;

/**
 * Cleans a name someone typed: trimmed, 1 to 80 characters (letters, not bytes), no control characters.
 * @param {unknown} raw
 * @returns {{ ok: true, name: string } | { ok: false, reason: string }}
 */
export function cleanOrganisationName(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "The organisation name must be text." };
  // Control characters (a tab, a line break, an escape) are refused rather than quietly removed.
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw)) return { ok: false, reason: "The organisation name cannot contain line breaks, tabs or other control characters." };
  const name = raw.trim();
  if (name === "") return { ok: false, reason: "The organisation name cannot be empty." };
  if ([...name].length > MAX_LENGTH) return { ok: false, reason: `The organisation name can have at most ${MAX_LENGTH} characters.` };
  return { ok: true, name };
}

/**
 * The name to put on the implicit Organisation at this start, or "" for none. A name given wins; without one, only a
 * fresh Installation gets the fallback: an Installation that already runs is renamed by its Installation Admin, never by us.
 * @param {{ given: unknown, fresh: boolean }} input
 * @returns {{ ok: true, name: string } | { ok: false, reason: string }}
 */
export function organisationNameForStart({ given, fresh }) {
  if (typeof given === "string" && given.trim() !== "") return cleanOrganisationName(given);
  return { ok: true, name: fresh ? FALLBACK_NAME : "" };
}

/**
 * What to do with the implicit Organisations as listed (oldest first, as the app picks one for a new Workspace).
 * Nothing when no name is wanted or the first was renamed since; the demo's Workspace lives in the same Organisation and is not touched.
 * @param {{ id: string, name: string }[]} rows
 * @param {string} name the wanted name, "" for none
 * @returns {{ kind: "none" } | { kind: "insert" } | { kind: "rename", id: string }}
 */
export function organisationAction(rows, name) {
  if (!name) return { kind: "none" };
  if (rows.length === 0) return { kind: "insert" };
  return rows[0].name === INITIAL_NAME ? { kind: "rename", id: rows[0].id } : { kind: "none" };
}
