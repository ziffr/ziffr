// @vitest-environment happy-dom
// A new deck from a Deck Template (GLOSSARY: Deck Template, Slot, Slide; spec 0069): which templates are offered where
// the slide editor cannot show, and that a left out slide is said before the deck opens.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeckTemplateSummary } from "@ziffr/core/deck-templates";

const calls = vi.hoisted(() => ({ editor: true as boolean | null, push: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/app/deck-workflow-template-actions", () => ({ createDeckFromTemplate: calls.create }));
vi.mock("@/decks/use-slide-editor", () => ({ useSlideEditorShows: () => calls.editor }));
vi.mock("@/components/from-a-pack", () => ({ FromAPack: () => null }));
vi.mock("./slot-fills", () => ({ SlotFills: () => null }));

import { NewDeckFromTemplate } from "./new-deck-dialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const template = (id: number, name: string, made: boolean) => ({ id, name, made, slides: 3, slots: [], description: "", owner_id: "me" }) as DeckTemplateSummary;
let host: HTMLElement; let root: Root;
const show = async (templates: DeckTemplateSummary[]) => {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<NewDeckFromTemplate templates={templates} metrics={[]} people={{}} />); });
};
afterEach(() => { act(() => root.unmount()); host.remove(); calls.editor = true; vi.clearAllMocks(); });
const button = (words: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === words)!;
const press = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const choose = async () => {
  await press(button("From a Deck Template"));
  await press(document.querySelector<HTMLInputElement>('input[name="deck-template"]')!);
  await press(button("Create deck"));
};

describe("where the slide editor cannot show", () => {
  it("offers only the templates of decks Ziffr makes", async () => {
    calls.editor = false;
    await show([template(1, "Drawn", false), template(2, "Made", true)]);
    await press(button("From a Deck Template"));
    expect(document.body.textContent).toContain("Made");
    expect(document.body.textContent).not.toContain("Drawn");
  });

  it("offers nothing when there are only drawn templates", async () => {
    calls.editor = false;
    await show([template(1, "Drawn", false)]);
    expect(host.textContent).toBe("");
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
