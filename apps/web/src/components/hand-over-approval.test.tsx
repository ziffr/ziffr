// @vitest-environment happy-dom
// "Hand over approval" (spec 0094; GLOSSARY: Approval): no names in the page before the press, and the chosen person
// goes to the server action. The server actions are replaced; their rules are tested in the core.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const takers = vi.fn(async () => [{ id: "mia", name: "Mia" }]);
const handOver = vi.fn(async () => undefined);
vi.mock("@/app/approval-hand-over-actions", () => ({ approvalTakers: takers, handOverApproval: handOver }));
const { HandOverApproval } = await import("./hand-over-approval");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const press = async (words: string) => { await act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === words)!.click(); }); };

beforeEach(async () => {
  vi.clearAllMocks();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<HandOverApproval actionId={7} />); });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Hand over approval", () => {
  it("fetches the people only on a press, and hands over to the chosen one", async () => {
    expect(takers).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain("Mia");
    await press("Hand over approval");
    const select = host.querySelector("select")!;
    await act(async () => { select.value = "mia"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await press("Hand over");
    expect(handOver).toHaveBeenCalledWith(7, "mia");
    expect(refresh).toHaveBeenCalled();
  });

  it("says so when nobody can take it", async () => {
    takers.mockResolvedValueOnce([]);
    await press("Hand over approval");
    expect(host.textContent).toContain("Nobody else can take this approval now.");
    expect(host.querySelector("select")).toBeNull();
  });
});
