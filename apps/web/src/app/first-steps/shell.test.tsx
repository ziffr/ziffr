// The list of First Steps (specs 0067 and 0093): one step open, finished ones as a line, Change only on the first and
// last, and the way out under it. Sign out and Download my data are the frame's, in the person's menu.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { Shell, stepLines } from "./shell";

const NONE = [null, null, null, null];
const page = (screen: FirstStepsScreen, made: boolean, home: boolean, lines: (string | null)[] = NONE) => renderToStaticMarkup(
  <Shell screen={screen} made={made} home={home} lines={lines} onBack={null} onChange={() => {}} onLeave={() => {}} facts="FACTS">SCREEN</Shell>,
);

describe("the four steps", () => {
  it("open one around its screen, with the welcome and the facts on the first two", () => {
    const first = page("workspace", false, false);
    expect(first).toContain("Step 1 of 4: Your Workspace");
    expect(first).toContain("Welcome to Ziffr");
    expect(first).toContain("FACTS");
    const third = page("value", true, true, ["Nord Co", "Visitors", null, null]);
    expect(third).toContain("Step 3 of 4: Send its first value");
    expect(third).not.toContain("Welcome to Ziffr");
    expect(third).not.toContain("FACTS");
  });

  it("offer Change on the first and last finished step only", () => {
    const html = page("first", true, true, ["Nord Co", null, "42 for November 2026", "You"]);
    expect(html).toContain("Change: Your Workspace");
    expect(html).toContain("Change: Who sends it from now on");
    expect(html).not.toContain("Change: Send its first value");
  });

  it("are gone in the finished state", () => {
    expect(page("done", true, true)).toBe(page("done", false, false));
    expect(page("done", true, true)).not.toContain("<ol");
  });

  it("never offer Start over", () => {
    expect(page("sender", true, true, ["Nord Co", "Visitors", "42", null])).not.toContain("Start over");
  });

  it("keep a skipped step unfinished", () => {
    const held = { workspace: "Nord Co", set: null, metrics: ["Visitors"], value: null, open: true, asked: "Nobody yet", invitesLocked: true, dashboard: null };
    expect(stepLines({ resume: "value", answers: { name: "Nord Co" } }, held)).toEqual(["Nord Co", "Visitors", null, null]);
  });
});

describe("the way out of First Steps", () => {
  it("is none on the screen itself while the person has no Workspace", () => {
    expect(page("workspace", false, false)).not.toMatch(/Back to Home|Finish later|Not now/);
  });

  it("is Home for someone who starts one more Workspace", () => {
    expect(page("workspace", false, true)).toContain("Back to Home");
  });

  it("draws no side panel and no main of its own, as the app frame has both", () => {
    expect(page("first", true, true)).not.toMatch(/<aside|<main/);
  });

  it("is Not now, to Metrics, while there is no Metric", () => {
    const html = page("first", true, true, ["Nord Co", null, null, null]);
    expect(html).toContain('href="/metrics"');
    expect(html).toContain("Not now");
  });

  it("is Finish later once there is one", () => {
    const html = page("value", true, true, ["Nord Co", "Visitors", null, null]);
    expect(html).toContain("Finish later");
    expect(html).not.toContain("Not now");
  });
});
