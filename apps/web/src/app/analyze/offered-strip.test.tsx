// @vitest-environment happy-dom
// The Offered Metrics of the Analyze page (#2838): a tap is drawn at once and no button waits for the server.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const add = vi.fn((ids: number[]) => { void ids; return new Promise<object>(() => {}); });
vi.mock("@/app/canvas-actions", () => ({ canvasAdd: (ids: number[]) => add(ids), canvasRemove: async () => ({}) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
import { OfferedStrip } from "./offered-strip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("moves a picked Metric to the canvas row before the server answers, and leaves the others to tap", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => { root.render(<OfferedStrip view={{ onCanvas: [], addable: [{ id: 1, name: "Revenue", source: "North" }, { id: 2, name: "Churn", source: "South" }] }} />); });
  const button = (label: string) => [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label) ?? null;
  await act(async () => { button("Add Revenue from North")!.click(); });
  expect(button("Take Revenue off the canvas")).not.toBeNull();
  expect(button("Add Revenue from North")).toBeNull();
  const next = button("Add Churn from South")!;
  expect(next.disabled).toBe(false);
  await act(async () => { next.click(); });
  expect(button("Take Churn off the canvas")).not.toBeNull();
  act(() => root.unmount());
  host.remove();
});
