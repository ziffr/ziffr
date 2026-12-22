// @vitest-environment happy-dom
// The three sample buttons of a Practice Workspace (GLOSSARY: Practice Workspace): each asks for its own kind, and the
// outcome, a refusal included, is said.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/app/connector-actions", () => ({ sendPracticeSample: send, showPracticeMe: vi.fn(), showPracticeMeInOwn: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
import { PracticeSamples } from "./practice-samples";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks(); });
async function press(name: string) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<PracticeSamples />); });
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent === name)!;
  await act(async () => { button.click(); await new Promise((r) => setTimeout(r, 20)); });
}

describe("sample message buttons", () => {
  it.each([["Send me a sample Prompt", "prompt"], ["Send me a Round-up", "roundup"], ["Send me an Alert", "alert"]])("%s asks for that kind and says it is in the Inbox", async (name, kind) => {
    send.mockResolvedValue({ state: "inbox", note: null });
    await press(name);
    expect(send).toHaveBeenCalledWith(kind);
    expect(toast.success).toHaveBeenCalledWith("It is in your Inbox.");
  });
  it("says why nothing was made", async () => {
    send.mockResolvedValue({ error: "Slow down a little" });
    await press("Send me an Alert");
    expect(toast.error).toHaveBeenCalledWith("Slow down a little");
  });
});
