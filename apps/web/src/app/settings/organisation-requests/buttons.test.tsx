// @vitest-environment happy-dom
// The Owners' "add without asking" switch (GLOSSARY: Organisation Request; spec 0114, #3008): it shows the new state at
// once, stays disabled while the server answers, and goes back with a plain message when the server refuses.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ set: vi.fn(), error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: hoisted.error, success: hoisted.success } }));
vi.mock("./actions", () => ({ approveRemoval: vi.fn(), approveRequest: vi.fn(), declineRequest: vi.fn(), setAddWithoutAskingSwitch: hoisted.set }));
import { AddWithoutAskingSwitch } from "./buttons";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.clearAllMocks(); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const box = () => host.querySelector('[data-slot="checkbox"]') as HTMLElement;
const draw = () => act(() => root.render(<AddWithoutAskingSwitch on={false} by={null} warning="Careful." />));

describe("AddWithoutAskingSwitch", () => {
  it("shows the new state before the server answers and blocks a second tap", async () => {
    let finish!: (v: unknown) => void;
    hoisted.set.mockReturnValue(new Promise((r) => { finish = r; }));
    draw();
    expect(host.textContent).toContain("Off.");
    await act(async () => { box().click(); });
    expect(host.textContent).toContain("On.");
    expect(box().hasAttribute("disabled") || box().getAttribute("aria-disabled") === "true" || box().hasAttribute("data-disabled")).toBe(true);
    await act(async () => { finish({ ok: true }); });
    expect(host.textContent).toContain("On.");
    expect(box().hasAttribute("data-disabled") || box().hasAttribute("disabled")).toBe(false);
  });

  it("goes back and says so when the server refuses", async () => {
    hoisted.set.mockRejectedValue(new Error("No"));
    draw();
    await act(async () => { box().click(); });
    expect(host.textContent).toContain("Off.");
    expect(hoisted.error).toHaveBeenCalled();
  });
});
