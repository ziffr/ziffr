// @vitest-environment happy-dom
// The Full screen button and the Maximise menu open a view over the page, close on Escape and give focus back to what opened it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FullScreenButton, MaximiseMenu } from "./full-screen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const render = (ui: React.ReactNode) => act(async () => { root.render(ui); });
const byName = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;

beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const escape = () => act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

describe("FullScreenButton", () => {
  it("draws its content only while open, closes on Escape and returns focus to the button", async () => {
    await render(<FullScreenButton name="Revenue"><p id="chart">the chart</p></FullScreenButton>);
    expect(document.getElementById("chart")).toBeNull();
    const button = byName("Full screen: Revenue");
    button.focus();
    await act(async () => button.click()); await tick();
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(document.getElementById("chart")).not.toBeNull();
    await escape(); await tick();
    expect(document.getElementById("chart")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes with its Close button", async () => {
    await render(<FullScreenButton name="Cost vs. Visits"><p id="chart">x</p></FullScreenButton>);
    await act(async () => byName("Full screen: Cost vs. Visits").click()); await tick();
    expect(document.getElementById("chart")).not.toBeNull();
    await act(async () => byName("Close").click()); await tick();
    expect(document.getElementById("chart")).toBeNull();
  });
});

describe("MaximiseMenu", () => {
  it("opens the view from the ⋯ menu and returns focus to the menu button", async () => {
    await render(<MaximiseMenu name="Revenue"><p id="chart">the chart</p></MaximiseMenu>);
    expect(document.querySelector("[role=menu]")).toBeNull();
    const button = byName("Options for Revenue");
    button.focus();
    await act(async () => button.click()); await tick();
    const item = document.querySelector<HTMLElement>("[role=menuitem]")!;
    expect(item.textContent).toContain("Maximise");
    await act(async () => item.click()); await tick(); await tick();
    expect(document.getElementById("chart")).not.toBeNull();
    await escape(); await tick();
    expect(document.getElementById("chart")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
