// Hidden Metrics (GLOSSARY: Hidden Metric; spec 0119): the pure half, free of the database so browser code may use it too.
// `hidden-metrics.ts` re-exports both, so server code keeps one import.

/** Whether a Metric is hidden from lists: pure, so browser code may use it too. */
export const isHidden = (m: { hidden_from_lists?: boolean | null }): boolean => Boolean(m.hidden_from_lists);

/** The ONE filter every list of Metrics calls (main list, Search, `find`, pickers, API and MCP lists, Heads-ups, Offer
 * picker), so no surface forgets the switch. Lists that show hidden Metrics to the people who set it separate them first. */
export function listable<T extends { hidden_from_lists?: boolean | null }>(metrics: readonly T[]): T[] {
  return metrics.filter((m) => !isHidden(m));
}
