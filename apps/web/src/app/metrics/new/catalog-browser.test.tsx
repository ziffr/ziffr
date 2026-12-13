// @vitest-environment happy-dom
// The Examples panel's two tabs (GLOSSARY: Metric Catalog): Business holds the business categories, Personal the
// private-life entries, and search works inside the tab shown.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogMetric } from "@ziffr/core/types";

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
import { CatalogBrowser } from "./catalog-browser";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const entry = (id: number, category: string, name: string): CatalogMetric => ({ id, category, name, description: `${name} described.`, calculation_note: null, unit: "", unit_position: "after", format: "number", decimals: 0, period: "day", submission_rule: "overwrite", polarity: "higher", aggregation: "sum", target_min: null, target_max: null, sources: ["web_form"], industries: null, segments: null }) as unknown as CatalogMetric;
const ITEMS = [entry(1, "Sales", "Conversion rate"), entry(2, "Finance", "Cash balance"), entry(3, "Personal", "Steps"), entry(4, "Personal", "Mood")];

let host: HTMLElement; let root: Root;
afterEach(() => { act(() => root.unmount()); host.remove(); });
async function mount(items = ITEMS) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<CatalogBrowser items={items} money={{ unit: "€", unit_position: "after" }} numberStyle="1,234.5" compact />); });
}
const names = () => [...host.querySelectorAll("a .font-medium")].map((n) => n.textContent);
const click = async (label: RegExp) => { const b = [...host.querySelectorAll("button")].find((x) => label.test(x.textContent ?? ""))!; await act(async () => { b.click(); }); };

describe("CatalogBrowser tabs", () => {
  it("starts on Business and keeps the personal entries off it", async () => {
    await mount();
    expect(names()).toEqual(["Conversion rate", "Cash balance"]);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Business (2)");
  });
  it("shows only the personal entries on the Personal tab, without category chips", async () => {
    await mount();
    await click(/^Personal/);
    expect(names()).toEqual(["Steps", "Mood"]);
    expect(host.querySelector('[aria-label="Category"]')).toBeNull();
  });
  it("searches inside the tab shown", async () => {
    await mount();
    await click(/^Personal/);
    const input = host.querySelector("input")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "mood"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(names()).toEqual(["Mood"]);
  });
  it("shows no tabs when there are no personal entries", async () => {
    await mount(ITEMS.slice(0, 2));
    expect(host.querySelector('[role="tablist"]')).toBeNull();
  });
});
