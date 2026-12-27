// Keeps a part's lineage id (GLOSSARY: Lineage id; spec 0136) out of whole rows: it is never shown, so a loader that
// answers a stored row takes it off before the row leaves the core. No imports, so any module may use it.

/** The row without its lineage id. */
export function withoutLineage<T>(row: T): T {
  const rest = { ...row } as T & { lineage_id?: unknown };
  delete rest.lineage_id;
  return rest;
}
