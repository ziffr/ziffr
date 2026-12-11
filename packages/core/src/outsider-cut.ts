// The cut of words meant for people inside only, before a Metric leaves the Workspace (GLOSSARY: Offered Metric, View Link, Guest).
// One place for own Metrics (view-links.ts) and offered ones (every link and Guest path): nothing copies this rule. A separate file so
// the link builders need not import the offered readers.
/** The cut for people inside: description, calculation note and Allowed range are never sent to someone outside. */
export const insideOnly = <M extends { description: string; calculation_note?: string | null }>(m: M): M => {
  // The Allowed range (spec 0107) is for the people who send values, so it does not leave the Workspace with a link (#2594).
  const { allowed_min: _min, allowed_max: _max, ...rest } = m as M & { allowed_min?: unknown; allowed_max?: unknown };
  return { ...rest, description: "", calculation_note: "" } as unknown as M;
};

/** The same cut an own Metric gets, for an offered tile: `insideOnly`, and no Owner's name. Used by every link and Guest path. */
export function forOutsiders<T extends { state: string }>(tile: T): T {
  const t = tile as unknown as { state: string; metric?: { description: string; owner_name: string | null } };
  return (t.state === "available" && t.metric ? { ...t, metric: { ...insideOnly(t.metric), owner_name: null } } : tile) as T;
}
