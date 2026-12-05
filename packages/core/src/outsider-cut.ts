// The cut of words meant for people inside only, before a Metric leaves the Workspace (GLOSSARY: Offered Metric, View Link, Guest).
// One place for own Metrics (view-links.ts) and offered ones (every link and Guest path): nothing copies this rule. A separate file so
// the link builders need not import the offered readers.
/** The cut of words for people inside: description and calculation note are never sent to someone outside. */
export const insideOnly = <M extends { description: string; calculation_note?: string | null }>(m: M): M => ({ ...m, description: "", calculation_note: "" });

/** The same cut an own Metric gets, for an offered tile: `insideOnly`, and no Owner's name. Used by every link and Guest path. */
export function forOutsiders<T extends { state: string }>(tile: T): T {
  const t = tile as unknown as { state: string; metric?: { description: string; owner_name: string | null } };
  return (t.state === "available" && t.metric ? { ...t, metric: { ...insideOnly(t.metric), owner_name: null } } : tile) as T;
}
