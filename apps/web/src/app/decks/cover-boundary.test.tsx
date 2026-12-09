import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverBoundary } from "./cover-boundary";

describe("the cover picture boundary", () => {
  it("shows its picture when drawing works", () => {
    expect(renderToStaticMarkup(<CoverBoundary><p>picture</p></CoverBoundary>)).toContain("picture");
  });
  it("falls back to the quiet box after a render error", () => {
    expect(CoverBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const box = new CoverBoundary({ children: <p>picture</p> });
    box.state = { failed: true };
    expect(renderToStaticMarkup(<>{box.render()}</>)).toContain("desk aspect-video");
  });
});
