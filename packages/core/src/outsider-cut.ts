// The cut of words meant for people inside only, before a Metric leaves the Workspace (GLOSSARY: Offered Metric, View Link, Guest).
// One place for own Metrics (view-links.ts) and offered ones (every link and Guest path): nothing copies this rule. A separate file so
// the link builders need not import the offered readers.
/** The cut for people inside: description, calculation note and Allowed range are never sent to someone outside. */
export const insideOnly = <M extends { description: string; calculation_note?: string | null }>(m: M): M => {
  // The Allowed range (spec 0107) is for the people who send values, so it does not leave the Workspace with a link (#2594).
  const cut: Record<string, unknown> = { ...m, description: "", calculation_note: "" };
  delete cut.allowed_min;
  delete cut.allowed_max;
  return cut as unknown as M;
};

/** The Allowed range taken off a Metric row (set to null), for a reader who must never carry it: a Guest and a link holder (spec 0107).
 * Done in the loaders, so no component, deck or Snapshot made from what they return can carry the numbers. */
export const withoutAllowedRange = <M extends { allowed_min?: number | null; allowed_max?: number | null }>(m: M): M =>
  m.allowed_min === undefined && m.allowed_max === undefined ? m : { ...m, allowed_min: null, allowed_max: null };

/** The same cut an own Metric gets, for an offered tile: `insideOnly`, and no Owner's name. Used by every link and Guest path. */
export function forOutsiders<T extends { state: string }>(tile: T): T {
  const t = tile as unknown as { state: string; metric?: { description: string; owner_name: string | null } };
  return (t.state === "available" && t.metric ? { ...t, metric: { ...insideOnly(t.metric), owner_name: null } } : tile) as T;
}
