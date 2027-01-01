import { describe, expect, it } from "vitest";
import { isRecipeOf, missingQuestion, questionsOfDesign, questionsOfWidget, templateRecipe } from "./analyses-design";
import { BUILT_IN_DESIGNS } from "./built-in-designs";

describe("the questions a View Design asks", () => {
  it("names what the built-in analysis views compute, with no `analysis` block", () => {
    expect(questionsOfWidget("forecast", {})).toContain("forecast");
    expect(questionsOfWidget("correlation", {})).toEqual(["correlation"]);
    expect(questionsOfWidget("drivers", {})).toEqual(["moves"]);
    expect(questionsOfWidget("matrix", {})).toEqual(["matrix"]);
    expect(questionsOfWidget("number", {})).toEqual([]);
    expect(questionsOfWidget("bars", {})).toEqual([]);
  });
  it("asks a forecast on a line only with \"Show forecast\" on", () => {
    expect(questionsOfDesign(BUILT_IN_DESIGNS.line, {})).toEqual([]);
    expect(questionsOfDesign(BUILT_IN_DESIGNS.line, { showForecast: true })).toEqual(["forecast"]);
  });
  it("finds the first question a plan lacks, and none where no plan is known", () => {
    const team = { analysesPaid: false, analysesBasic: true };
    expect(missingQuestion(["forecast", "moves"], team)).toBe("moves");
    expect(missingQuestion(["forecast"], { analysesPaid: false, analysesBasic: false })).toBe("forecast");
    expect(missingQuestion(["moves"], undefined)).toBeUndefined();
  });
  it("keeps a result only for the recipe the widget names now", () => {
    expect(templateRecipe("line", [1])).toBeNull();
    expect(isRecipeOf(templateRecipe("forecast", [1]), "forecast", [1])).toBe(true);
    expect(isRecipeOf(templateRecipe("forecast", [1]), "forecast", [2])).toBe(false);
    expect(isRecipeOf(templateRecipe("correlation", [1, 2]), "correlation", [2, 1])).toBe(false);
  });
});
