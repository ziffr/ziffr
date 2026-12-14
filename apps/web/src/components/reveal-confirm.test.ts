// The words of the question asked before a Metric is shown to more people (#2949).
import { describe, expect, it } from "vitest";
import { revealWords } from "./reveal-confirm";

describe("revealWords", () => {
  it("names the people the editor may see, the owner, and a Guest", () => {
    expect(revealWords({ count: 3, names: ["Ben"], owner: "Ana", guests: 1, metrics: 1 })).toBe("3 people will also see this Metric: Ben, 1 more, including Ana, the owner. One of them is a Guest. Add it?");
  });
  it("gives a count alone when no name may be shown", () => {
    expect(revealWords({ count: 1, names: [], owner: null, guests: 0, metrics: 2 })).toBe("1 person will also see these Metrics. Add it?");
  });
});
