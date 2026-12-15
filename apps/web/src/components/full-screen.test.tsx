// @vitest-environment happy-dom
// The Full screen / Maximise button opens a view over the page, closes on Escape and gives focus back to the button.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FullScreenButton } from "./full-screen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const render = (ui: React.ReactNode) => act(async () => { root.render(ui); });
const byName = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;

beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

describe("FullScreenButton", () => {
  it("draws its content only while open, closes on Escape and returns focus to the button", async () => {
    await render(<FullScreenButton label="Maximise" name="Revenue"><p id="chart">the chart</p></FullScreenButton>);
    expect(document.getElementById("chart")).toBeNull();
    const button = byName("Maximise: Revenue");
    button.focus();
    await act(async () => button.click()); await tick();
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(document.getElementById("chart")).not.toBeNull();
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await tick();
    expect(document.getElementById("chart")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes with its Close button and says Full screen by default", async () => {
    await render(<FullScreenButton name="Cost vs. Visits"><p id="chart">x</p></FullScreenButton>);
    await act(async () => byName("Full screen: Cost vs. Visits").click()); await tick();
    expect(document.getElementById("chart")).not.toBeNull();
    await act(async () => byName("Close").click()); await tick();
    expect(document.getElementById("chart")).toBeNull();
  });
});
