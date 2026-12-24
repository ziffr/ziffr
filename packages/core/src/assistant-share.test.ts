// What a spoken yes does not read out of a View Link (spec 0134, section 5, ticket #3600; GLOSSARY: Share Proposal, View Link).
import { describe, expect, it } from "vitest";
import { unspoken } from "./assistant-share";
import type { ViewPayload } from "./view-links";

const view = (over: { title?: string | null; settings?: object; rows?: object[] } = {}) => ({
  type: "dashboard", id: 1, name: "Week", intro: "",
  data: { breakdowns: { 7: { "2026-03-01": over.rows ?? [] } } },
  widgets: [{ id: 1, title: over.title ?? null, settings: over.settings ?? {} }],
}) as unknown as ViewPayload;

describe("what a View Link says beyond the read-back", () => {
  it("counts a widget title, a View Design and any setting not known to be wordless as written text", () => {
    expect(unspoken(view({ settings: { window: 6, showTarget: true, headline: "", panels: [] } })).words).toBe(false);
    for (const over of [{ title: "We let two go" }, { settings: { design: { id: 1, body: { text: "secret" } } } }, { settings: { headline: "x" } }, { settings: { someLaterSetting: "x" } }]) {
      expect(unspoken(view(over)).words).toBe(true);
    }
  });

  it("notices a changed label of a part of a Breakdown row, but not a changed number", () => {
    const rows = (part: string, value = 1) => [{ label: "DE", value, parts: [{ label: "Berlin", value, parts: [{ label: part, value }] }] }];
    const print = (r: object[]) => unspoken(view({ rows: r })).print;
    expect(print(rows("Mitte", 2))).toBe(print(rows("Mitte")));
    expect(print(rows("Secret"))).not.toBe(print(rows("Mitte")));
  });
});
