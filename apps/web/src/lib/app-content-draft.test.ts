import { describe, expect, it } from "vitest";
import { STANDARD_THEMES } from "@ziffr/core/standard-themes";
import type { ThemeTokens } from "@ziffr/core/types";
import { colourAt, contentCauses, contentLabel, contentNotes, fixContent, keepContentInStep, withColour } from "./app-content-draft";

const base: ThemeTokens = STANDARD_THEMES[0].tokens;

describe("App Content draft", () => {
  it("names colours in plain words", () => {
    expect(contentLabel("ink")).toBe("Text and values");
    expect(contentLabel("data.1")).toBe("Data colour 2");
  });
  it("reads and writes a colour by key without touching the rest", () => {
    const t = withColour(base, "data.0", "#112233");
    expect(colourAt(t, "data.0")).toBe("#112233");
    expect(t.data.slice(1)).toEqual(base.data.slice(1));
    expect(withColour(base, "ink", "#000000").surface).toBe(base.surface);
  });
  it("finds pale text on a pale card and groups it into one calm cause", () => {
    const t = withColour(withColour(base, "surface", "#FFFFFF"), "ink", "#EEEEEE");
    const notes = contentNotes(t);
    expect(notes.length).toBeGreaterThan(0);
    const causes = contentCauses(notes, new Set(["ink"]));
    expect(causes.map((c) => c.name)).toContain("ink");
    expect(causes[0].sentence).not.toMatch(/\d to 1/);
    expect(causes[0].details[0]).toMatch(/to 1, needs/);
  });
  it("fixes it for me, and the result reads", () => {
    const t = withColour(withColour(base, "surface", "#FFFFFF"), "ink", "#EEEEEE");
    const fixed = fixContent(t, new Set(["ink"]));
    expect(fixed).not.toBeNull();
    expect(contentNotes(fixed!)).toEqual([]);
  });
  it("keeps a colour set by hand and moves the ones that follow it", () => {
    const t = withColour(base, "surface", "#101010");
    const r = keepContentInStep(t, new Set(["surface"]));
    expect(colourAt(r.tokens, "surface")).toBe("#101010");
    expect(r.moved.length).toBeGreaterThan(0);
  });
  it("leaves a Theme that reads alone", () => {
    expect(keepContentInStep(base, new Set()).moved).toEqual([]);
  });
  it("does not treat a colour that is not hex as a note", () => {
    expect(contentNotes({ ...base, ink: "red" }).some((n) => n.names.includes("ink"))).toBe(false);
  });
  it("has no note for any Standard Theme, so the advice never fights Ziffr's own designs", () => {
    for (const s of STANDARD_THEMES) expect(contentNotes(s.tokens), s.key).toEqual([]);
  });
  it("brings the text and the ground along when the cards turn dark, and ends reading", () => {
    const r = keepContentInStep(withColour(base, "surface", "#101010"), new Set(["surface"]));
    expect(contentNotes(r.tokens).map((n) => n.sentence)).toEqual([]);
    expect(r.moved).toContain("Text and values");
  });
});
