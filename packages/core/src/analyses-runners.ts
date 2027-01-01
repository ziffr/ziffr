// The seam between the open core and the paid Analyses (GLOSSARY: Analysis, Method, Feature Access; spec 0116, "What moves into ee/"):
// the run code of a paid question lives in `ee/analyses`, which registers it here when the server starts. The open core only knows
// this table, never the package: with nothing registered a paid question answers the plan sentence, and the four free questions run
// as before. Pure; no database.
import type { Takeaway } from "./takeaways/takeaway";
import type { Picked, PickWorld } from "./method-picker-run";

/** The everyday questions by the names on the Analyze buttons; the Analyze page and the plan sentence both read them here. */
export const EVERYDAY_TITLES = { usual: "Is this normal?", forecast: "Where is it going?", "reach-target": "Will we reach the Target?", correlation: "Do they move together?" } as const;

/** What a person is told when a paid question is not in their plan: the same words on every surface (API, MCP, Workflow, picker). */
export const ANALYSIS_NOT_INCLUDED = `Your plan does not include this analysis. Team has ${EVERYDAY_TITLES.forecast}, ${EVERYDAY_TITLES["reach-target"]}, ${EVERYDAY_TITLES.usual} and ${EVERYDAY_TITLES.correlation}; Business and the Trial have all 16 questions.`;

/** The run code of one question: the function that writes its Takeaway for the Metrics and settings a person picked. */
export type AnalysisRunner = (w: PickWorld, p: Picked) => Takeaway;

// Kept on globalThis: the server's start hook and the route handlers can be built as separate bundles, each with its own copy of
// this module, and a runner registered in one must be found by the other.
const KEY = Symbol.for("ziffr.analysis-runners");
const table = (): Map<string, AnalysisRunner> => {
  const g = globalThis as Record<symbol, unknown>;
  return (g[KEY] ??= new Map<string, AnalysisRunner>()) as Map<string, AnalysisRunner>;
};

/** Registers the run code of paid questions by entry id; called once at start by `ee/analyses`. A later call for the same id replaces the earlier. */
export function registerAnalysisRunners(runners: Readonly<Record<string, AnalysisRunner>>): void {
  for (const [id, run] of Object.entries(runners)) table().set(id, run);
}

/** Takes the run code of some questions (all when no ids are given) out again, as an Installation without `ee/analyses` is; for tests. */
export function unregisterAnalysisRunners(ids?: readonly string[]): void {
  if (!ids) table().clear();
  else for (const id of ids) table().delete(id);
}

/** The registered run code of a question, or undefined where `ee/analyses` is not part of this Installation. */
export function registeredRunner(entryId: string): AnalysisRunner | undefined {
  return table().get(entryId);
}
