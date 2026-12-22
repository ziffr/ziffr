// @vitest-environment happy-dom
// The slug row on a Metric's Settings card (GLOSSARY: Metric, Feed): shows the slug read only, copies it, and is absent without one.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { SlugRow } from "./slug-row";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(slug: string | null) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<dl><SlugRow slug={slug} /></dl>); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); });

describe("Name in Feeds and the API", () => {
  it("shows the slug as text, not a field, under its label", async () => {
    await mount("pipeline-value");
    expect(host.textContent).toContain("Name in Feeds and the API");
    expect(host.querySelector("code")?.textContent).toBe("pipeline-value");
    expect(host.querySelector("input, textarea")).toBeNull();
  });
  it("copies the slug", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await mount("pipeline-value");
    await act(async () => { host.querySelector("button")!.click(); });
    expect(writeText).toHaveBeenCalledWith("pipeline-value");
  });
  it("is absent for a Metric without a slug", async () => {
    await mount(null);
    expect(host.textContent).toBe("");
  });
});
