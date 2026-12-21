import { describe, expect, it } from "vitest";
import { APP_LOOK_NAMES, DEFAULT_APP_LOOK } from "@ziffr/core/app-look";
import { LOOK_GROUPS, checkDraft, contrastNotes, draftVars, fixLook, groupCauses, keepInStep, groupOf, labelOf, notesFor } from "./app-look-draft";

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

describe("the draft in the preview", () => {
  it("writes only checked forms, with Ziffr's colours for what the draft leaves out", () => {
    const { vars } = draftVars({ light: { "--color-primary": "#112233" }, dark: {} });
    expect(vars["--primary"]).toMatch(/^light-dark\(#112233, #[0-9A-F]{6}\)$/);
    expect(vars["--card"]).toBe(`light-dark(${DEFAULT_APP_LOOK.light["--color-card"]}, ${DEFAULT_APP_LOOK.dark["--color-card"]})`);
    for (const v of Object.values(vars)) expect(v).not.toMatch(/url\(|var\(|;|\}/);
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
