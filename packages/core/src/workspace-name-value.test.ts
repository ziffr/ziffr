// Words made safe to stand in a Combined Prompt (Workspace names, Metric names): none can spell the place of the link.
import { describe, expect, it } from "vitest";
import { withoutLinkPlace } from "./workspace-name-value";

const PLACE = "[the one page for your numbers]";

describe("withoutLinkPlace", () => {
  it("leaves no place or bracket from a split, doubled or nested one", () => {
    for (const name of ["a[the one pa[the one page for your numbers]ge for your numbers]b", `${PLACE}${PLACE}`, "[the one [the one page for your numbers]page for your numbers]", "[the one\u0007 page for your numbers]", "[the one ​page for your numbers]"]) {
      const out = withoutLinkPlace(name, PLACE);
      expect(out).not.toContain(PLACE);
      expect(out).not.toMatch(/[[\]]/);
    }
  });
  it("keeps ordinary words and tidies white space", () => {
    expect(withoutLinkPlace("  Sales   per\nweek ", PLACE)).toBe("Sales per week");
  });
});
