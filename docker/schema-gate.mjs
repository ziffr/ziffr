// Whether an Installation's database, migrated by a newer release, may be used by this one (the Minimum Version,
// GLOSSARY.md). Pure, so docker/schema-gate.test.mjs can walk every case; docker/migrate.mjs asks before it pushes.
const release = (text) => (/^\d+\.\d+\.\d+$/.test(text ?? "") ? text.split(".").map(Number) : null);
const atLeast = (version, minimum) => {
  for (let i = 0; i < 3; i++) if (version[i] !== minimum[i]) return version[i] > minimum[i];
  return true;
};

/** The migration versions of a list of file names. */
export const migrationVersions = (files) => files.flatMap((name) => /^(\d+)_.*\.sql$/.exec(name)?.[1] ?? []);

/**
 * True only when the database holds migrations this release does not have, none of this release's is missing, and the
 * database's Minimum Version allows this release. Which side is newer is read from the two sets, not from versions.
 * Anything unclear is false: the push then decides, and refuses a database it does not know.
 */
export function mayUseNewerDatabase({ state, local, version }) {
  if (!Array.isArray(state?.applied) || local.length === 0) return false;
  const own = release(version);
  const minimum = release(state.minimum);
  if (!own || !minimum) return false;
  const applied = new Set(state.applied);
  const known = new Set(local);
  return [...applied].some((v) => !known.has(v)) && local.every((v) => applied.has(v)) && atLeast(own, minimum);
}
