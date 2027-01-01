// The seam of the paid Analyses (GLOSSARY: Analysis, Feature Access; spec 0116): an Installation without ee/analyses lists all sixteen
// questions, runs the four free ones and answers the plan sentence for a paid one, never a crash.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANALYSIS_NOT_INCLUDED as FROM_GATE } from "./analyses-gate";
import { ANALYSIS_NOT_INCLUDED, registerAnalysisRunners, registeredRunner, unregisterAnalysisRunners } from "./analyses-runners";
import { EVERYDAY_ANALYSES, PAID_ANALYSES } from "./analyses-gate";
import { registerPaidAnalyses } from "../../../ee/analyses/src/index";
import { ENTRIES } from "./method-picker";
import { exampleRun } from "./method-picker-example";

// The paid questions whose run code is in ee/analyses: all twelve.
const MOVED = ["change-point", "after-date", "bridge", "top-share", "pareto", "matrix", "rank", "partial", "lag", "moves", "needs", "what-if"] as const;

// The set-up registers ee/analyses for every test; these tests take it out and put it back.
beforeEach(() => unregisterAnalysisRunners());
afterEach(() => registerPaidAnalyses());

describe("without ee/analyses", () => {
  it("still lists all sixteen questions", () => {
    expect(ENTRIES).toHaveLength(16);
  });
  it("runs the four free questions", () => {
    for (const id of EVERYDAY_ANALYSES) {
      const { takeaway } = exampleRun(id, "month", "1,234.5");
      expect(takeaway.refusal ?? "", id).not.toBe(ANALYSIS_NOT_INCLUDED);
      expect(takeaway.sentence || takeaway.refusal, id).toBeTruthy();
    }
  });
  it("answers the plan sentence for a paid question, whether or not its code was ever there", () => {
    expect(ANALYSIS_NOT_INCLUDED).toBe(FROM_GATE);
    for (const id of MOVED) {
      const { takeaway } = exampleRun(id, "month", "1,234.5");
      expect(takeaway.refusal, id).toBe(ANALYSIS_NOT_INCLUDED);
      expect(takeaway.sentence, id).toBeFalsy();
    }
  });
});

describe("the twelve", () => {
  it("are every paid question, and ee/analyses registers exactly them", () => {
    expect([...MOVED].sort()).toEqual([...PAID_ANALYSES].sort());
    registerPaidAnalyses();
    for (const id of PAID_ANALYSES) expect(registeredRunner(id), id).toBeDefined();
    for (const id of EVERYDAY_ANALYSES) expect(registeredRunner(id), id).toBeUndefined();
  });
});

describe("the registration", () => {
  it("lets a registered question run and an unregistered one go back to the plan sentence", () => {
    registerAnalysisRunners({ bridge: (w, p) => ({ ...exampleRun("forecast", "month", "1,234.5").takeaway, sentence: `ran ${w.metrics.length}${Object.keys(p.slots).length}` }) });
    expect(registeredRunner("bridge")).toBeDefined();
    expect(exampleRun("bridge", "month", "1,234.5").takeaway.sentence).toMatch(/^ran /);
    unregisterAnalysisRunners(["bridge"]);
    expect(exampleRun("bridge", "month", "1,234.5").takeaway.refusal).toBe(ANALYSIS_NOT_INCLUDED);
  });
});
