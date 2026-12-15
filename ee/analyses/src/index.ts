// The paid Analyses (GLOSSARY: Analysis, Feature Access; spec 0116): the one table of run code this package gives the open core, and
// the call that registers it. All twelve paid questions are here, in three groups (`changed.ts`, `together.ts`, `rest.ts`).
import { registerAnalysisRunners, type AnalysisRunner } from "@ziffr/core/analyses-runners";
import { CHANGED_RUNNERS } from "./changed";
import { REST_RUNNERS } from "./rest";
import { TOGETHER_RUNNERS } from "./together";

/** The run code of every paid question this package holds, by entry id. */
export const PAID_RUNNERS: Readonly<Record<string, AnalysisRunner>> = { ...CHANGED_RUNNERS, ...TOGETHER_RUNNERS, ...REST_RUNNERS };

/** Registers the run code with the open core; called once when the server starts (and by the tests that run the whole product). */
export function registerPaidAnalyses(): void {
  registerAnalysisRunners(PAID_RUNNERS);
}
