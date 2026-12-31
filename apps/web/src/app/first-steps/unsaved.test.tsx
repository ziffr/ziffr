// The words shown when an answer of First Steps was not saved (spec 0151; GLOSSARY: First Steps): they name a way that exists.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Unsaved } from "./parts";

describe("an answer that was not saved", () => {
  it("points to the chapters at the top, which can be opened and saved again", () => {
    expect(renderToStaticMarkup(<Unsaved />)).toContain("Go back to About you or Your Workspace with the bar at the top, then press Save.");
  });
});
