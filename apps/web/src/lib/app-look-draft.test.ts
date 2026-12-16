import { describe, expect, it } from "vitest";
import { APP_LOOK_NAMES, DEFAULT_APP_LOOK } from "@ziffr/core/app-look";
import { LOOK_GROUPS, LOOK_PROPERTIES, applyToStyle, checkDraft, contrastNotes, draftVars, fixLook, groupCauses, keepInStep, groupOf, labelOf, notesFor, parseCssColour, pickVariable } from "./app-look-draft";

/** A style object that remembers what is set, like `element.style`. */
function fakeStyle(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { m, getPropertyValue: (n: string) => m.get(n) ?? "", setProperty: (n: string, v: string) => void m.set(n, v), removeProperty: (n: string) => { const o = m.get(n) ?? ""; m.delete(n); return o; } };
}

describe("groups", () => {
  it("list every variable an App Look may set exactly once", () => {
    const names = LOOK_GROUPS.flatMap((g) => g.variables.map((v) => v.name));
    expect([...names].sort()).toEqual([...APP_LOOK_NAMES].sort());
    expect(new Set(names).size).toBe(names.length);
  });
  it("name the seven jobs and fonts, corners and shadow", () => {
    expect(LOOK_GROUPS.map((g) => g.label)).toEqual(["Brand", "Backgrounds", "Text", "Borders", "Status", "Sidebar", "Charts", "Fonts", "Corners", "Shadow"]);
    expect(groupOf("--color-card")?.id).toBe("backgrounds");
    expect(labelOf("--color-card")).toBe("Cards");
    expect(labelOf("--nope")).toBe("--nope");
  });
});

describe("the draft on the page", () => {
  it("writes only checked forms, with Ziffr's colours for what the draft leaves out", () => {
    const { vars } = draftVars({ light: { "--color-primary": "#112233" }, dark: {} });
    expect(vars["--primary"]).toMatch(/^light-dark\(#112233, #[0-9A-F]{6}\)$/);
    expect(vars["--card"]).toBe(`light-dark(${DEFAULT_APP_LOOK.light["--color-card"]}, ${DEFAULT_APP_LOOK.dark["--color-card"]})`);
    for (const v of Object.values(vars)) expect(v).not.toMatch(/url\(|var\(|;|\}/);
  });
  it("puts the draft on a style and restores the saved look on close", () => {
    const style = fakeStyle({ "--primary": "light-dark(#AA0000, #FF8888)", "--radius": "4px", "--other": "keep" });
    const restore = applyToStyle(style, { "--primary": "light-dark(#112233, #AABBCC)", "--card": "light-dark(#FFFFFF, #000000)", "--notlook": "x" });
    expect(style.m.get("--primary")).toBe("light-dark(#112233, #AABBCC)");
    expect(style.m.has("--radius")).toBe(false); // the saved corner the draft cleared falls back at once
    expect(style.m.has("--notlook")).toBe(false); // only look properties are ever written
    expect(style.m.get("--other")).toBe("keep");
    restore();
    expect(style.m.get("--primary")).toBe("light-dark(#AA0000, #FF8888)");
    expect(style.m.get("--radius")).toBe("4px");
    expect(style.m.has("--card")).toBe(false);
    expect(LOOK_PROPERTIES).toContain("--primary");
  });
});

describe("contrast beside the swatch", () => {
  it("says which pair fails, in plain words, with the ratio and the need", () => {
    const c = checkDraft({ light: { "--color-card-foreground": "#EEEEEE" }, dark: {} });
    expect(c.ok).toBe(false);
    const sentence = c.notes.find((n) => n.names[0] === "--color-card-foreground")?.sentence ?? "";
    expect(sentence).toMatch(/^"Text on cards" is too faint against "Cards" in light \(1\.\d to 1, needs 4\.5\)\.$/);
    expect(notesFor(c.notes, "--color-card")).toHaveLength(c.notes.filter((n) => n.names.includes("--color-card")).length);
  });
  it("passes Ziffr's own look and has no notes", () => {
    expect(checkDraft({ light: {}, dark: {} }).ok).toBe(true);
    expect(contrastNotes({ light: {}, dark: {} })).toEqual([]);
  });
  it("gives the reason for a value that is not of its kind, as text", () => {
    const c = checkDraft({ light: { "--color-card": "url(x)", "--radius": "99px" }, dark: {} });
    expect(c.ok).toBe(false);
    expect(c.ok ? [] : c.reasons).toEqual([expect.stringContaining("Cards: write a colour"), expect.stringContaining("Corners: a corner is")]);
  });
});

describe("pick mode", () => {
  const c = (r: number, g: number, b: number): [number, number, number, number] => [r, g, b, 1];
  const colours = { background: c(244, 243, 239), card: c(255, 255, 255), foreground: c(28, 27, 24), "card-foreground": c(28, 27, 24), primary: c(28, 27, 24), border: c(227, 225, 217) };
  it("reads the colours a browser reports", () => {
    expect(parseCssColour("rgb(1, 2, 3)")).toEqual([1, 2, 3, 1]);
    expect(parseCssColour("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3, 0.5]);
    expect(parseCssColour("rgb(1 2 3 / 50%)")).toEqual([1, 2, 3, 0.5]);
    expect(parseCssColour("color(srgb 1 0 0)")).toEqual([255, 0, 0, 1]);
    expect(parseCssColour("lab(1 2 3)")).toBeNull();
  });
  it("finds the variable a colour belongs to, preferring the text that belongs on the ground", () => {
    expect(pickVariable(c(255, 255, 255), "background", colours)).toBe("--color-card");
    expect(pickVariable(c(28, 27, 24), "text", colours, "card")).toBe("--color-card-foreground");
    expect(pickVariable(c(28, 27, 24), "text", colours, "background")).toBe("--color-foreground");
    expect(pickVariable(c(227, 225, 217), "border", colours)).toBe("--color-border");
  });
  it("says nothing when no variable draws that colour", () => {
    expect(pickVariable(c(1, 2, 3), "background", colours)).toBeNull();
  });
});

describe("one cause, one calm line", () => {
  const bad = { light: { "--color-card": "#504949" }, dark: {} };
  it("groups the refusals of one dark Card colour into one sentence without ratios", () => {
    const look = { light: bad.light, dark: {} };
    const notes = contrastNotes(look);
    expect(notes.length).toBeGreaterThan(3);
    const causes = groupCauses(notes, look);
    expect(causes).toHaveLength(1);
    expect(causes[0]).toMatchObject({ name: "--color-card", mode: "light" });
    expect(causes[0].sentence).toMatch(/^Cards \(light\) is too dark: /);
    expect(causes[0].sentence).not.toMatch(/\d to \d|needs/);
    expect(causes[0].details).toHaveLength(notes.length);
  });
  it("fixes it with small steps so that the core accepts the look", () => {
    const fixed = fixLook(bad);
    expect(fixed).not.toBeNull();
    expect(checkDraft(fixed!).ok).toBe(true);
  });
  it("leaves a look that cannot be read alone", () => {
    expect(fixLook({ light: { "--color-card": "nope" }, dark: {} })).toBeNull();
  });
});

describe("matching colours in step", () => {
  it("moves only unpinned partners when a surface moves, and names them", () => {
    const f = { light: { "--color-sidebar": "#1B2A4A", "--color-sidebar-foreground": "#2B2B2B" }, dark: {} };
    const r = keepInStep(f, new Set(["light:--color-sidebar"]));
    expect(r.moved).toContain("Text in the sidebar");
    expect(r.fields.light["--color-sidebar"]).toBe("#1B2A4A");
    expect(r.fields.light["--color-sidebar-foreground"]).not.toBe("#2B2B2B");
    expect(checkDraft(r.fields).ok).toBe(true);
  });
  it("never changes a pinned partner, and the failure is left for the calm message", () => {
    const f = { light: { "--color-sidebar": "#1B2A4A", "--color-sidebar-foreground": "#2B2B2B" }, dark: {} };
    const r = keepInStep(f, new Set(["light:--color-sidebar", "light:--color-sidebar-foreground"]));
    expect(r.fields.light["--color-sidebar-foreground"]).toBe("#2B2B2B");
    expect(r.fields.light["--color-sidebar"]).toBe("#1B2A4A");
    expect(checkDraft(r.fields).ok).toBe(false);
  });
  it("moves nothing when everything passes", () => {
    expect(keepInStep({ light: {}, dark: {} }, new Set())).toEqual({ fields: { light: {}, dark: {} }, moved: [] });
  });
});
