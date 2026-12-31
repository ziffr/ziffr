// First Steps' answers in the browser (spec 0067; GLOSSARY: First Steps): what is read back from the browser's storage,
// what the browser's settings propose, and which screen `?step=` opens.
import { describe, expect, it } from "vitest";
import { NO_ANSWERS, screenBefore, screenFor } from "@ziffr/core/first-steps-screens";
import { browserDefaults } from "./browser";
import { draftKey, readDraft, toldAbout } from "./draft";

describe("the kept draft", () => {
  it("is one per person, and one per Workspace once it exists", () => {
    expect(draftKey("ada", null)).not.toBe(draftKey("bo", null));
    expect(draftKey("ada", "w1")).not.toBe(draftKey("ada", null));
  });

  it("reads back what was answered", () => {
    const answers = { ...NO_ANSWERS, name: "Corner Shop", country: "DE", currency: "EUR", timeZone: "Europe/Berlin", weekStart: 1 };
    expect(readDraft(JSON.stringify(answers))).toEqual(answers);
  });

  it("takes nothing from a text that is not answers", () => {
    for (const text of [null, "", "no json", "[1]", "7", "null"]) expect(readDraft(text)).toBeNull();
  });

  it("drops every field that is not on its list, and anything unknown", () => {
    const read = readDraft(JSON.stringify({ who: "everyone", role: "__proto__", industry: 3, segment: {}, topic: "x", name: "n".repeat(5000), country: "XX", currency: "no", timeZone: "z".repeat(100), weekStart: 4, email: "a colleague" }));
    expect(read).toEqual({ ...NO_ANSWERS, name: "n".repeat(120) });
  });
});

describe("the browser's own settings", () => {
  it("propose a country and its currency only from a region the language names", () => {
    expect(browserDefaults("de-CH", "Europe/Zurich")).toMatchObject({ country: "CH", currency: "CHF", timeZone: "Europe/Zurich", weekStart: 1 });
    expect(browserDefaults("de", undefined)).toMatchObject({ country: null, currency: null, timeZone: null });
  });

  it("say nothing rather than fail on what they cannot read", () => {
    expect(browserDefaults("not a language!", "Mars/Olympus")).toEqual({ country: null, currency: null, timeZone: null, weekStart: null });
  });
});

describe("the screen a step opens", () => {
  it("is the plan while there is no Workspace, unless a chapter that needs none is asked for", () => {
    for (const asked of [null, "sets", "first", "nonsense"]) expect(screenFor(asked, null), String(asked)).toBe("plan");
    expect(screenFor("who", null)).toBe("workspace");
    expect(screenFor("who", "dashboard")).toBe("workspace");
  });

  it("resumes where the Workspace is, starting at the suggestions", () => {
    expect(screenFor(null, "start")).toBe("first");
    expect(screenFor("start", "start")).toBe("first");
    expect(screenFor(null, "dashboard")).toBe("dashboard");
    expect(screenFor(null, "finished")).toBe("done");
    expect(screenFor("workspace", "dashboard")).toBe("workspace");
    expect(screenFor("sets", "start")).toBe("sets");
  });

  it("steps back the way it came", () => {
    expect(screenBefore("set")).toBe("sets");
    for (const screen of ["sets", "own", "value", "dashboard"] as const) expect(screenBefore(screen), screen).toBe("first");
    expect(screenBefore("sender")).toBe("value");
    expect(screenBefore("first")).toBe("workspace");
  });
});

describe("what About you sends", () => {
  it("leaves out the browser's note that the name was given first, which the core would refuse", () => {
    expect(toldAbout({ name: "Ann", company: "", area: "", industry: "", named: true })).toEqual({ name: "Ann", company: "", area: "", industry: "" });
  });
});
