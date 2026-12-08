// The way out of First Steps (specs 0067 and 0093): Finish later or Back to Home under the screen; Sign out and
// Download my data are the frame's, in the person's menu.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Shell } from "./shell";

const page = (made: boolean, home: boolean) => renderToStaticMarkup(
  <Shell screen="who" made={made} home={home} onBack={null} onStartOver={() => {}} onLater={() => {}}>x</Shell>,
);

describe("the way out of First Steps", () => {
  it("is none on the screen itself while the person has no Workspace", () => {
    expect(page(false, false)).not.toContain("Back to Home");
    expect(page(false, false)).not.toContain("Finish later");
  });

  it("is Home for someone who starts one more Workspace", () => {
    expect(page(false, true)).toContain("Back to Home");
  });

  it("draws no side panel and no main of its own, as the app frame has both", () => {
    expect(page(true, true)).not.toMatch(/<aside|<main/);
  });

  it("is Finish later once the Workspace is made", () => {
    expect(page(true, true)).toContain("Finish later");
    expect(page(true, true)).not.toContain("Back to Home");
  });
});
