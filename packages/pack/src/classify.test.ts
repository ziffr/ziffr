import { describe, expect, it } from "vitest";
import { checkAudience, classificationProblem, type PackAudience } from "./audience.js";
import { CONTAINS, knownContains, knownWorksWith } from "./classify.js";
import { PACK_SCHEMA } from "./pack.js";

const problems = (a: PackAudience, ziffr?: string) => { const found: string[] = []; checkAudience(a, ziffr, (path) => found.push(path)); return found; };

describe("classifying a Starter Kit", () => {
  it("has a tag for every kind the format holds", () => {
    const schema = PACK_SCHEMA as unknown as { properties: { contents: { properties: object } } };
    for (const kind of Object.keys(schema.properties.contents.properties)) expect(CONTAINS).toContain(kind);
  });

  it("drops words a listing may not say", () => {
    expect(knownContains(["metrics", "rockets"])).toEqual(["metrics"]);
    expect(knownWorksWith(["Zuora", 3, "x".repeat(41)])).toEqual(["Zuora"]);
  });

  it("wants every part answered before publishing, with values or Any", () => {
    expect(classificationProblem(undefined)).toContain("Say who this Starter Kit is for");
    expect(classificationProblem({ functions: ["sales"] })).toContain("Industry");
    expect(classificationProblem({ functions: ["sales"], any: ["industries", "employeeBands", "segments"] })).toBeNull();
  });

  it("refuses Any beside values and needs the release that reads it", () => {
    expect(problems({ functions: ["sales"], any: ["functions"] }, ">=0.54")).not.toEqual([]);
    expect(problems({ any: ["functions"] }, ">=0.53")).toContain("ziffr");
    expect(problems({ any: ["functions"] }, ">=0.54")).toEqual([]);
  });
});
