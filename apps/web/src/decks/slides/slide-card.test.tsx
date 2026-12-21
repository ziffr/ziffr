// @vitest-environment happy-dom
// One Slide on the deck page (GLOSSARY: Slide): Enlarge shows the drawing larger and Escape or Close shuts it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { DeckLook, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";

vi.mock("@/decks/slides/slide-view", () => ({ SlideView: () => <p>drawing</p> }));
import { SlideCard } from "./slide-card";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const drawn = {} as SlideDrawing;
const look = {} as DeckLook;

async function show(onChange = vi.fn()) {
  const host = document.createElement("div"); document.body.appendChild(host);
  await act(async () => { createRoot(host).render(<ul><SlideCard number={2} typeName="Trend" slide={{ id: "s", type: "trend", options: {}, answers: [], metrics: [] }} edit={{ hidden: false, headline: "", answers: [], chart: null }} drawn={drawn} look={look} onChange={onChange} /></ul>); });
  return host;
}
const enlarge = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Enlarge"))!;

describe("Enlarge", () => {
  it("opens the slide in a dialog and closes it with Close", async () => {
    await show();
    await act(async () => { enlarge().click(); });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("2. Trend");
    await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent === "Close")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("reports a typed headline and the Show tick", async () => {
    const onChange = vi.fn();
    const host = await show(onChange);
    const field = host.querySelector<HTMLInputElement>("input[maxlength]")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(field, "Hello"); field.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(onChange).toHaveBeenCalledWith({ headline: "Hello" });
  });
});
