// @vitest-environment happy-dom
// Home's "Give" rows (GLOSSARY: Home, Undo): after a value is sent the answer and its Undo stay for the whole Undo window and
// Home refreshes once, after it. The server actions are replaced; their rules are tested in the core.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/app/workflow-actions", () => ({ approveValue: vi.fn(), sendValueBack: vi.fn() }));
vi.mock("@/app/metrics/[slug]/undo-value-button", () => ({ UndoValue: () => <button type="button">Undo</button> }));
vi.mock("@/app/home-waiting-actions", () => ({
  approvalAbout: vi.fn(),
  giveAllForm: async () => [{ slug: "visits", period: "2026-12-03", name: "Visits", placeholder: "" }],
  giveAllValues: async () => [{ slug: "visits", period: "2026-12-03", ok: true, detail: "Recorded 5 for Thu 3 Dec 2026.", undo: { recording: 1 } }],
}));
import { GiveAllButton } from "./row-actions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const flush = async () => { await act(async () => { await Promise.resolve(); }); };

beforeEach(async () => {
  vi.useFakeTimers(); refresh.mockClear();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<GiveAllButton numbers={[{ slug: "visits", period: "2026-12-03" }]} label="Give it" primary={false} title="Visits" />); });
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

describe("after a value is given", () => {
  it("keeps the answer with Undo for the whole window, says nothing else, then refreshes Home once", async () => {
    await act(async () => { host.querySelector("button")!.click(); }); await flush();
    const input = host.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "5");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await flush();
    expect(host.textContent).toContain("Recorded 5 for Thu 3 Dec 2026.");
    expect(host.textContent).not.toContain("Nothing left to give here.");
    await act(async () => { vi.advanceTimersByTime(11_000); });
    expect(refresh).not.toHaveBeenCalled();
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Undo")).toBe(true);
    await act(async () => { vi.advanceTimersByTime(1_500); });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
