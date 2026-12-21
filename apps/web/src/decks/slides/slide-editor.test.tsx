// @vitest-environment happy-dom
// The slide editor (GLOSSARY: Slide; spec 0069): one slide selected, stepped through, and nothing typed is lost.
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlideEdit } from "./slide-card";
import { SlideEditor } from "./slide-editor";

vi.mock("@/decks/slides/slide-view", () => ({ SlideView: () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slides = [1, 2, 3].map((n) => ({ id: `sl_${n}`, type: n === 1 ? "summary" : "chart", options: {}, metrics: [n], answers: [] }));

/** Holds what was typed, as the deck page does. */
function Page({ start }: { start?: string }) {
  const [edits, setEdits] = useState<Record<string, SlideEdit>>(() => Object.fromEntries(slides.map((s) => [s.id, { hidden: s.id === "sl_3", headline: "", answers: [], chart: null }])));
  return <SlideEditor slides={slides} edits={edits} drawing={null} start={start} onChange={(id, change) => setEdits((was) => ({ ...was, [id]: { ...was[id]!, ...change } }))} />;
}

let host: HTMLElement; let root: Root;
const show = async (start?: string) => { await act(async () => { root.render(<Page start={start} />); }); };
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); window.history.replaceState(null, "", "/"); });
const button = (words: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === words)!;
const press = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const key = async (on: EventTarget, name: string) => { await act(async () => { on.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); }); };
const headline = () => host.querySelector<HTMLInputElement>('input[placeholder="Ziffr writes one"]')!;
const title = () => host.querySelector("h2")!.textContent;

describe("the slide editor", () => {
  it("steps with Previous, Next, the overview and the arrow keys, and says where it is", async () => {
    await show();
    expect(title()).toBe("1. Summary");
    expect(host.textContent).toContain("1 of 3");
    expect(button("Previous").disabled).toBe(true);
    await press(button("Next"));
    expect(title()).toBe("2. Chart");
    expect(window.location.search).toBe("?slide=sl_2");
    await key(document.body, "ArrowRight");
    expect(title()).toBe("3. Chart");
    expect(button("Next").disabled).toBe(true);
    await press(host.querySelector<HTMLElement>("nav button")!);
    expect(title()).toBe("1. Summary");
  });

  it("scrolls the strip to the whole selected slide, once it has a size and on Next, not the page", async () => {
    let resized = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { resized = run; } observe() {} disconnect() {} });
    // A strip 300 wide with slides 130 apart, which has no size until `laidOut`.
    let laidOut = false;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const rail = this.closest<HTMLElement>("[data-rail]")!;
      const left = this === rail ? 0 : [...rail.querySelectorAll("li button")].indexOf(this) * 130 - rail.scrollLeft;
      return laidOut ? new DOMRect(left, 0, this === rail ? 300 : 120, 0) : new DOMRect();
    });
    await show("sl_3");
    const rail = host.querySelector<HTMLElement>("[data-rail]")!;
    expect(rail.scrollLeft).toBe(0);
    laidOut = true;
    resized();
    expect(rail.scrollLeft).toBe(260 + 120 - 300 + 8);
    await press(button("Previous"));
    await press(button("Previous"));
    // A browser stops at 0; here the margin goes past it.
    expect(rail.scrollLeft).toBeLessThanOrEqual(0);
    expect(window.scrollX).toBe(0);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("leaves the arrow keys to a field that has focus, and marks a hidden slide", async () => {
    await show("sl_2");
    await key(headline(), "ArrowRight");
    expect(title()).toBe("2. Chart");
    expect(host.querySelectorAll("nav li")[2]!.textContent).toContain("Hidden");
  });

  it("keeps what was typed when switching slides, each slide its own", async () => {
    await show("sl_2");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(headline(), "Mine"); headline().dispatchEvent(new Event("input", { bubbles: true })); });
    await press(button("Next"));
    expect(headline().value).toBe("");
    await press(button("Previous"));
    expect(headline().value).toBe("Mine");
  });
});
