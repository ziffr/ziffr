// The registration of the paid Analyses and the questions about what changed and how numbers relate: the table names only paid entries, and registering it
// makes the open core run them (their numbers are tested with the Methods, in packages/core/src/method-picker.test.ts).
import { afterEach, describe, expect, it } from "vitest";
import { registeredRunner, unregisterAnalysisRunners } from "@ziffr/core/analyses-runners";
import { PAID_ANALYSES } from "@ziffr/core/analyses-gate";
import { PAID_RUNNERS, registerPaidAnalyses } from "./index";

afterEach(() => registerPaidAnalyses());

describe("the table", () => {
  it("holds the eight questions moved so far, all of them paid", () => {
    expect(Object.keys(PAID_RUNNERS).sort()).toEqual(["after-date", "bridge", "change-point", "matrix", "pareto", "partial", "rank", "top-share"]);
    for (const id of Object.keys(PAID_RUNNERS)) expect((PAID_ANALYSES as readonly string[]).includes(id)).toBe(true);
  });
  it("is registered with the open core, and only by the call", () => {
    unregisterAnalysisRunners();
    expect(registeredRunner("bridge")).toBeUndefined();
    registerPaidAnalyses();
    for (const id of Object.keys(PAID_RUNNERS)) expect(registeredRunner(id)).toBe(PAID_RUNNERS[id]);
  });
});
