// @vitest-environment happy-dom
// The template picker (GLOSSARY: Automation Template): search over name and description, "Any system" staying, and every
// shipped template having a group the picker lists.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import index from "../../../../docs/automations/feed-templates.json";
import { TEMPLATE_GROUPS, TemplatePicker } from "./template-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TemplatePicker", () => {
  it("has a listed group for every shipped template", () => {
    for (const t of index.templates) expect(TEMPLATE_GROUPS, t.id).toContain(t.group);
  });

  it("searches name and description, and keeps Anything else when nothing is found", async () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    const templates = index.templates.map((t) => ({ ...t, period: null, figures: [] }));
    await act(async () => { root.render(<TemplatePicker id="x" value="" onChange={() => {}} templates={templates} why={() => null} />); });
    await act(async () => { document.body.querySelector<HTMLButtonElement>('[aria-label="Choose a template"]')!.click(); });
    const search = async (value: string) => act(async () => {
      const el = document.body.querySelector<HTMLInputElement>('input[type="search"]')!;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const shown = () => [...document.body.querySelectorAll<HTMLElement>("[data-template]")].map((b) => b.dataset.template);
    expect(shown()).toHaveLength(templates.length);
    expect(shown().at(-1)).toBe("any");
    await search("stripe");
    expect(shown()).toEqual(["stripe", "any"]);
    await search("zzz");
    expect(shown()).toEqual(["any"]);
    expect(document.body.textContent).toContain("No template matches");
    act(() => root.unmount()); document.body.replaceChildren();
  });
});
