// @vitest-environment happy-dom
// Values from a Feed under a Metric's Who submits (GLOSSARY: Feed, Submitter): with no Feed left, who may makes one right
// here and it is added to the Metric; who may not is told who can; a closed Workspace says so; with Feeds left the picker stays.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ createFeed: vi.fn(async () => ({ ok: true, value: "feed-1" })), addFeedToMetric: vi.fn(async () => ({ ok: true })), removeFeedFromMetric: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/feed-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/action-error", () => ({ shown: (e: unknown) => String(e), unwrap: (r: unknown) => (r as { value?: unknown }).value ?? r }));
import { FeedControls } from "./feed-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(node: React.ReactNode) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(node); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); vi.clearAllMocks(); });
const button = (words: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === words)!;
const metric = { id: 7, name: "Revenue" };

describe("values from a Feed", () => {
  it("with no Feed left, offers Create a Feed to who may, and adds the new Feed to the Metric", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="may" />);
    expect(host.querySelector("select")).toBeNull();
    expect(host.textContent).toContain("no Feed left to add");
    await act(async () => { button("Create a Feed…").click(); });
    const input = document.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "HubSpot");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button("Create and add").click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.createFeed).toHaveBeenCalledWith("HubSpot");
    expect(actions.addFeedToMetric).toHaveBeenCalledWith(7, "feed-1");
  });

  it("with no Feed left, tells who may not whom to ask, with no control", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="ask" />);
    expect(host.textContent).toContain("Ask an Owner or Admin to make a Feed.");
    expect(host.querySelector("button")).toBeNull();
  });

  it("in a closed Workspace says a Feed cannot be made", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="closed" />);
    expect(host.textContent).toContain("A Feed cannot be made here");
    expect(host.querySelector("button")).toBeNull();
  });

  it("with Feeds left keeps the picker and adds Create a Feed beside it", async () => {
    await mount(<FeedControls metric={metric} choices={[{ id: "f1", name: "n8n" }]} taken={[]} make="may" />);
    expect(host.querySelector("select")?.disabled).toBe(false);
    expect(button("Add")).toBeTruthy();
    expect(button("Create a Feed…")).toBeTruthy();
  });
});
