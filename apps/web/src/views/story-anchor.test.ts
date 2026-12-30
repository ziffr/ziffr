// Annotation anchors (GLOSSARY: Annotation): a stored anchor lacking its field hides the annotation.
import { describe, expect, it } from "vitest";
import { resolveAnchor } from "./story-panels";

describe("resolveAnchor", () => {
  const items = [{ label: "A", value: 1 }];
  it("finds nothing for an anchor without its field", () => {
    for (const type of ["row", "period", "rule"]) expect(resolveAnchor(items, { type } as never)).toBeUndefined();
    expect(resolveAnchor(items, { type: "row", label: "a" })).toBe(items[0]);
  });
});
