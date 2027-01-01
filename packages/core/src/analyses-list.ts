// The four everyday and twelve further Analysis questions as plain data (GLOSSARY: Analysis; spec 0116), with no server code, so a browser view may read them.
// The gate (analyses-gate.ts) re-exports them; nothing here checks anyone.

/** The four everyday questions, on Team, Business and in the Trial (key `analyses_basic`, or `analyses_paid`): heading, Target, usual, moves with. */
export const EVERYDAY_ANALYSES = ["forecast", "reach-target", "usual", "correlation"] as const;

/** The twelve questions included in the Business plan (key `analyses_paid`); one list, read by the picker, the API and the tests. */
export const PAID_ANALYSES = ["change-point", "after-date", "bridge", "top-share", "pareto", "matrix", "rank", "partial", "lag", "moves", "needs", "what-if"] as const;

/** The id of a paid question. */
export type PaidAnalysisId = (typeof PAID_ANALYSES)[number];

/** Whether an entry id of the Method picker is one of the twelve paid questions. */
export function isPaidAnalysis(entryId: unknown): entryId is PaidAnalysisId {
  return typeof entryId === "string" && (PAID_ANALYSES as readonly string[]).includes(entryId);
}

/** Whether an entry id is one of the sixteen questions of the Method picker. */
export const isAnalysisQuestion = (entryId: unknown): boolean => isPaidAnalysis(entryId) || (EVERYDAY_ANALYSES as readonly string[]).includes(entryId as string);

/** Whether a plan includes a question: the four everyday ones with either key, every other one with `analyses_paid` only. Pure, for the screens. */
export const planIncludesAnalysis = (entryId: unknown, plan: { analysesPaid: boolean; analysesBasic?: boolean }): boolean =>
  plan.analysesPaid || (plan.analysesBasic === true && (EVERYDAY_ANALYSES as readonly string[]).includes(entryId as string));

/** The Widget templates that work out an Analysis on every read, with the question each one asks; they need the plan like the question does. */
export const TEMPLATE_QUESTION: Readonly<Record<string, string>> = { forecast: "forecast", correlation: "correlation", drivers: "moves", matrix: "matrix" };

// The plan sentence lives with the seam (analyses-runners.ts: types only, no server code, so a browser view may read it too).
export { ANALYSIS_NOT_INCLUDED, EVERYDAY_TITLES } from "./analyses-runners";

/** What a person is told when their plan has no Analysis Recipes: a Recipe cannot be added, run or brought in by a Starter Kit. */
export const RECIPES_NOT_INCLUDED = "Analysis Recipes are included in the Business plan and in the Trial.";

/** What a Workspace shows where a Recipe it already holds would run but its plan has no Recipes now: the Recipe stays readable, it does not run. */
export const RECIPES_NOT_RUNNING = "This Recipe does not run on your plan now. It stays here and runs again when your plan includes Analysis Recipes.";

