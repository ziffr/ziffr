// ziffr.widget-template/1 and ziffr.pack/4 (GLOSSARY: Widget Template, Pack): what they hold and what they refuse.
import { describe, expect, it } from "vitest";
import { checkPackValue, PACK_FORMAT_3, PACK_FORMAT_4 } from "./pack.js";
import { checkWidgetTemplateFile } from "./widget-template-file.js";

const widget = { format: "ziffr.widget-template/1", name: "Revenue line", slots: [{ label: "Revenue" }], widget: { view: "line", slots: [0], w: 6, h: 4 } };
const pack = (over: Record<string, unknown> = {}, template: unknown = widget) => ({
  format: PACK_FORMAT_4, id: "ziffr/widgets", name: "Widgets", version: "1.0.0", summary: "One widget.", author: { name: "Ziffr" }, license: "MIT", ziffr: ">=0.22",
  contents: { widgets: [{ key: "revenue-line", template }] }, ...over,
});
const problems = (value: unknown) => {
  const r = checkPackValue(value);
  return r.ok ? [] : r.problems.map((p) => `${p.path}: ${p.message}`);
};

describe("a Widget Template file", () => {
  it("is read on its own", () => {
    expect(checkWidgetTemplateFile(JSON.stringify(widget))).toMatchObject({ ok: true });
  });

  it("names no Pack item outside a Pack", () => {
    const r = checkWidgetTemplateFile(JSON.stringify({ ...widget, slots: [{ label: "Revenue", suggests: "revenue" }] }));
    expect(r.ok).toBe(false);
  });

  it.each([
    ["a Slot it lacks", { ...widget, widget: { ...widget.widget, slots: [1] } }],
    ["no Slot at all", { ...widget, widget: { ...widget.widget, slots: [] } }],
    ["a Section", { ...widget, widget: { ...widget.widget, view: "section" } }],
    ["a Free Layout", { ...widget, widget: { ...widget.widget, view: "canvas" } }],
    ["a place on a grid", { ...widget, widget: { ...widget.widget, x: 0, y: 0 } }],
    ["a design view without a design", { ...widget, widget: { ...widget.widget, view: "design" } }],
    ["an unknown field", { ...widget, code: "alert(1)" }],
    ["markup as its name", { ...widget, name: "<script>" }],
  ])("refuses %s", (_, value) => {
    expect(checkWidgetTemplateFile(JSON.stringify(value)).ok).toBe(false);
  });
});

describe("ziffr.pack/4", () => {
  it("holds Widget Templates, counted as items", () => {
    expect(checkPackValue(pack())).toMatchObject({ ok: true, items: 1 });
  });

  it("states the Ziffr that reads it", () => {
    const { ziffr: _z, ...without } = pack();
    void _z;
    expect(problems(without)[0]).toContain(">=0.22");
    expect(problems(pack({ ziffr: ">=0.21" }))[0]).toContain(">=0.22");
  });

  it("leaves older formats without widgets", () => {
    expect(problems(pack({ format: PACK_FORMAT_3 })).join()).toContain("widgets");
  });

  it("holds a widget to its format and its references to the Pack", () => {
    expect(problems(pack({}, { ...widget, slots: [{ label: "Revenue", suggests: "missing" }] }))[0]).toContain("missing");
    expect(problems(pack({}, { ...widget, widget: { ...widget.widget, h: 1 } }))[0]).toContain("contents.widgets[0].template.widget.h");
  });
});
