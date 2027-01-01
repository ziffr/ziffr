// @vitest-environment happy-dom
// A new deck from a Deck Template (GLOSSARY: Deck Template, Slot, Slide; spec 0069): what is said of a template drawn in
// the old editor, and that a left out slide is said before the deck opens.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeckTemplateSummary } from "@ziffr/core/deck-templates";

const calls = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }), usePathname: () => "/decks" }));
vi.mock("@/app/canvas-actions", () => ({ offeredPick: async () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/app/deck-workflow-template-actions", () => ({ createDeckFromTemplate: calls.create }));
vi.mock("@/components/from-a-pack", () => ({ FromAPack: () => null }));
vi.mock("@/app/picker-metric-actions", () => ({ mayMakeMetric: async () => false, makePickerMetric: async () => null, makeWidgetMetric: async () => null }));
vi.mock("./slot-fills", () => ({ SlotFills: () => null }));

import { NewDeckFromTemplate } from "./new-deck-dialog";
import { SlideOverProvider } from "./slide-over-host";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const template = (id: number, name: string, made: boolean) => ({ id, name, made, slides: 3, slots: [], offeredRefused: [], description: "", owner_id: "me" }) as DeckTemplateSummary;
let host: HTMLElement; let root: Root;
const show = async (templates: DeckTemplateSummary[]) => {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<SlideOverProvider><NewDeckFromTemplate templates={templates} metrics={[]} people={{}} /></SlideOverProvider>); });
};
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });
const button = (words: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === words)!;
const press = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const choose = async () => {
  await press(button("From a Deck Template"));
  await press(document.querySelector<HTMLInputElement>('input[name="deck-template"]')!);
  await press(button("Create deck"));
};

describe("a template drawn in the old editor", () => {
  it("is offered, and says that Ziffr makes its own slides", async () => {
    await show([template(1, "Drawn", false), template(2, "Made", true)]);
    await press(button("From a Deck Template"));
    expect(document.body.textContent).toContain("Drawn");
    expect(document.body.textContent!.split("Ziffr makes its own slides")).toHaveLength(2);
  });
});

describe("making the deck", () => {
  it("says which slide was left out and why, and opens the deck only then", async () => {
    calls.create.mockResolvedValue({ href: "/decks/7/slides", notes: [{ slide: 4, type: "bridge", made: false, why: "It needs a Total." }] });
    await show([template(2, "Made", true)]);
    await choose();
    expect(document.body.textContent).toContain("slide 4 of the template: not made. It needs a Total.");
    expect(calls.push).not.toHaveBeenCalled();
    await press(button("Open the deck"));
    expect(calls.push).toHaveBeenCalledWith("/decks/7/slides");
  });

  it("opens the deck at once when nothing was left out", async () => {
    calls.create.mockResolvedValue({ href: "/decks/8/slides", notes: [] });
    await show([template(2, "Made", true)]);
    await choose();
    expect(calls.push).toHaveBeenCalledWith("/decks/8/slides");
  });
});
