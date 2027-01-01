// The chapters of First Steps (specs 0093 and 0151): the bar over the open screen, what can be gone back to, and the way
// out under it. Sign out and Download my data are the frame's, in the person's menu.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("./actions", () => ({ saveName: async () => ({}) }));
import { finishPath, finishTo, screenBefore, screenFor, usableName, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { NameScreen } from "./name-screen";
import { Progress } from "./progress";
import { readAbout } from "./draft";
import { Shell } from "./shell";

const page = (screen: FirstStepsScreen, made: boolean, home: boolean, hasMetric = false) => renderToStaticMarkup(
  <Shell screen={screen} made={made} home={home} hasMetric={hasMetric} onBack={null} onChange={() => {}} onLeave={() => {}}>SCREEN</Shell>,
);

describe("the four chapters", () => {
  it("are not drawn on the plan screen", () => {
    expect(page("plan", false, false)).not.toContain("<ol");
    expect(page("plan", false, false)).not.toMatch(/Back to Home|Finish later|Not now/);
  });

  it("mark the open one", () => {
    expect(page("value", true, true, true)).toContain('aria-current="step"');
  });

  it("are not drawn on the last screen, which has no way out but its own button", () => {
    expect(page("finish", true, true, true)).toBe(page("plan", false, false));
  });

  it("let only the first two be gone back to", () => {
    expect(page("done", true, false, true).match(/<button/g)).toHaveLength(2);
    expect(page("workspace", false, false).match(/<button/g)).toHaveLength(1);
    // Someone starting one more Workspace was not asked About you here.
    expect(page("workspace", false, true)).not.toContain("<button");
  });
});

describe("the chapter bar", () => {
  it("sets a finished chapter that can be opened as high as the others", () => {
    const html = renderToStaticMarkup(<Progress current={1} chapters={[{ title: "About you", short: "You", onOpen: () => {} }, { title: "Your first Metric", short: "Metric" }]} />);
    expect(html.match(/<button[^>]*class="([^"]*)"/)?.[1]).toContain("justify-start");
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
    const html = page("first", true, true);
    expect(html).toContain('href="/metrics"');
    expect(html).toContain("Not now");
  });

  it("is Finish later once there is one", () => {
    const html = page("value", true, true, true);
    expect(html).toContain("Finish later");
    expect(html).not.toContain("Not now");
  });
});

describe("which screen opens", () => {
  it("is the plan before there is a Workspace, then About you and the Workspace", () => {
    expect(screenFor(null, null)).toBe("plan");
    expect(screenFor("first", null)).toBe("plan");
    expect(screenFor("about", null)).toBe("about");
    expect(screenFor("workspace", null)).toBe("workspace");
    expect(screenBefore("workspace")).toBe("about");
    expect(screenBefore("about")).toBe("plan");
  });

  it("is where the person was once there is one", () => {
    expect(screenFor(null, "start")).toBe("first");
    expect(screenFor("about", "dashboard")).toBe("about");
    expect(screenFor("who", "dashboard")).toBe("workspace");
  });
});

describe("the last screen's address", () => {
  it("opens only the pages named here and a Dashboard by its number", () => {
    expect(finishPath("team")).toBe("/team");
    expect(finishPath("42")).toBe("/dashboards/42");
    for (const to of [null, "", "toString", "//evil.test", "https://evil.test", "4/../../team", "0"]) expect(finishPath(to)).toBe("/");
  });

  it("is what every way out goes through, and a set-up that returns is not one", () => {
    for (const url of ["/", "/metrics", "/team", "/connectors", "/dashboards/7"]) expect(finishPath(finishTo(url))).toBe(url);
    expect(finishTo("/first-steps?step=dashboard")).toBeNull();
    expect(finishTo("/use-pack/a")).toBeNull();
    expect(screenFor("finish", "finished")).toBe("finish");
    expect(screenBefore("finish")).toBe("done");
  });
});

describe("the kept About you answers", () => {
  it("drop what is not on the list and survive nonsense", () => {
    expect(readAbout("nonsense")).toBeNull();
    expect(readAbout(JSON.stringify({ name: "Ann", area: "nope", industry: 3 }))).toEqual({ name: "Ann", company: "", area: "", industry: "" });
  });
});

describe("the name before the plan", () => {
  it("is asked alone, and an address as written is no name while the same letters in capitals are", () => {
    const html = renderToStaticMarkup(<NameScreen onNamed={() => {}} />);
    expect(html).toContain("What should I call you?");
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(usableName("sara", "sara@example.test")).toBe("");
    expect(usableName("Sara", "sara@example.test")).toBe("Sara");
  });
});
