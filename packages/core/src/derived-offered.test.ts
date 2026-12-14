// The audience of a calculated Metric over offered inputs (spec 0104 decision 4; GLOSSARY: Derived Metric, Offered Metric): the source sets the
// ceiling, the target only narrows. A table over the switch matrix: Beyond members x Allow use in calculated Metrics x own inputs mixed in.
import { describe, expect, it } from "vitest";
import { calculatedAudience, type AudienceInput } from "./derived-offered";
import { formulaInputs, offeredInputIds } from "./formula";

const off = (beyondMembers: boolean, allowCalculations = true): AudienceInput => ({ source: "offered", beyondMembers, allowCalculations });
const own: AudienceInput = { source: "own" };

describe("calculatedAudience", () => {
  const table: [string, AudienceInput[], string][] = [
    ["no offered input: the owner's usual rules", [own, own], "own"],
    ["one offered, Beyond members off", [off(false)], "members"],
    ["one offered, Beyond members on", [off(true)], "beyond"],
    ["one offered, Beyond members off, calculations off (stopped)", [off(false, false)], "stopped"],
    ["one offered, Beyond members on, calculations off (stopped)", [off(true, false)], "stopped"],
    ["offered off + own: an own input never widens", [off(false), own], "members"],
    ["offered on + own: follows the switch", [off(true), own], "beyond"],
    ["two offered, both on", [off(true), off(true)], "beyond"],
    ["two offered, one off: the strictest", [off(true), off(false)], "members"],
    ["two offered, one off, plus own: still the strictest", [own, off(true), off(false)], "members"],
    ["two offered, one stopped, the other beyond", [off(true), off(true, false)], "stopped"],
  ];
  for (const [name, inputs, want] of table) it(name, () => expect(calculatedAudience(inputs)).toBe(want));

  it("is the same whatever the order of the inputs", () => {
    const a = [off(true), own, off(false)];
    expect(calculatedAudience([...a].reverse())).toBe(calculatedAudience(a));
  });
});

describe("offered inputs in a formula", () => {
  it("are read by id, each once, and never as a slug of this Workspace", () => {
    expect(offeredInputIds("{offered:12} / {offered:7} + {offered:12} + {revenue}")).toEqual([12, 7]);
    expect(formulaInputs("{offered:12} - {revenue}")).toEqual(["offered:12", "revenue"]);
  });
  it("ignore anything that is not a plain positive id", () => {
    expect(offeredInputIds("{offered:0} + {offered:01} + {offered:-3} + {offered:1.5} + {offered:} + {offered:abc}")).toEqual([]);
    expect(offeredInputIds("{offered:99999999999999999999}")).toEqual([]);
  });
});
