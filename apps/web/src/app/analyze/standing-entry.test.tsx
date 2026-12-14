// @vitest-environment happy-dom
// "Where does each stand?" in the methods panel (GLOSSARY: Peer standing; spec 0097, ticket 3): the Metrics are ticked, Work it out
// waits for three, a Workspace that allows fewer peers greys it with the reason, and what is sent is only ids and a day.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const sent: unknown[] = [];
const state = { allowed: 3, greyed: false, reason: null as string | null };
vi.mock("server-only", () => ({}));
vi.mock("@/app/canvas-actions", () => ({ saveToPool: async () => ({ ok: true }) }));
vi.mock("@/app/picker-actions", () => ({
  standingRun: async (request: unknown) => { sent.push(request); return { ok: false, message: "No period has a final value for at least 3 of these Metrics." }; },
  standingState: async (n: number) => (n > 3 ? { allowed: 3, greyed: true, reason: "Your Ziffr includes 3 peers" } : state),
}));
import { StandingEntry } from "./standing-entry";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const canvas = [1, 2, 3, 4].map((id) => ({ id, name: `Peer ${id}`, period: "month" as const }));
const flush = () => act(async () => { await Promise.resolve(); });
const click = (el: Element) => act(async () => { (el as HTMLElement).click(); });
async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root.render(<StandingEntry canvas={canvas} />); });
}
afterEach(() => { act(() => root.unmount()); host.remove(); sent.length = 0; });
const button = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Work it out"))!;

describe("Where does each stand?", () => {
  it("opens in place, waits for three Metrics, and sends only their ids", async () => {
    await mount();
    expect(host.textContent).toContain("Where does each stand?");
    await click(host.querySelector("button")!);
    await flush();
    expect(button().disabled).toBe(true);
    const boxes = [...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    for (const b of boxes.slice(0, 3)) await click(b);
    await flush();
    expect(button().disabled).toBe(false);
    await click(button());
    await flush();
    expect(sent).toEqual([{ peers: [1, 2, 3], on: undefined }]);
    expect(host.querySelector("[role=alert]")?.textContent).toContain("at least 3");
  });

  it("starts with the suggested Metrics ticked and says why a calculated one is not (#2843)", async () => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root.render(<StandingEntry canvas={canvas} suggested={[2, 3, 4]} calculated={[1]} />); });
    await click(host.querySelector("button")!);
    await flush();
    expect([...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].map((b) => b.checked)).toEqual([false, true, true, true]);
    expect(host.textContent).toContain("Peer 1Calculated from others here");
    await click(button());
    await flush();
    expect(sent).toEqual([{ peers: [2, 3, 4], on: undefined }]);
  });

  it("greys the button with the reason when more are picked than the Workspace allows", async () => {
    await mount();
    await click(host.querySelector("button")!);
    for (const b of host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) await click(b);
    await flush();
    expect(button().disabled).toBe(true);
    expect(host.textContent).toContain("Your Ziffr includes 3 peers");
  });
});
