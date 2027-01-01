// The starting file of a question of one's own (GLOSSARY: Analyze, Playground) and the two fields kept in step with it.
import { describe, expect, it } from "vitest";
import { checkViewDesign, writeViewDesign } from "@ziffr/core/view-design";
import { fileWords, needs, questionStarter, withFileWords } from "./question";

const file = writeViewDesign(questionStarter());

describe("a question of one's own", () => {
  it("starts as a file that passes the checks and carries an Analysis Recipe", () => {
    const res = checkViewDesign(file);
    expect(res.ok && res.design.analysis?.slots.length).toBe(1);
  });

  it("reads and writes the name and the description in the file", () => {
    expect(fileWords(file)).toEqual({ name: "Is it above its recent average?", description: "Compares each period with the mean of the last three." });
    const next = withFileWords(withFileWords(file, "name", "How is it \"going\"?"), "description", "");
    expect(fileWords(next)).toEqual({ name: "How is it \"going\"?", description: "" });
    expect(next).not.toContain('"description": "Compares');
    const again = withFileWords(next, "description", "One line.");
    expect(Object.keys(JSON.parse(again)).slice(2, 4)).toEqual(["name", "description"]);
    expect(checkViewDesign(withFileWords(file, "name", "New one")).ok).toBe(true);
  });

  it("leaves a file it cannot read alone, and counts Metrics in words", () => {
    expect(fileWords("{ nope")).toBeNull();
    expect(withFileWords("{ nope", "name", "x")).toBe("{ nope");
    expect([needs(1), needs(2)]).toEqual(["1 Metric", "2 Metrics"]);
  });
});
