// @vitest-environment happy-dom
// The chat mark in a Widget's header (spec 0050): a button with a name that says how many and for what, which opens
// the panel for the Widget's Metrics through the address. The server action is replaced.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const answer = vi.hoisted(() => ({ actions: [] as unknown[], notes: [] as unknown[], moreNotes: false }));
vi.mock("@/app/metric-actions-actions", () => ({ metricActions: async () => answer }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search), usePathname: () => window.location.pathname }));
import { isViewLinkPath, MetricActionsHost, OpenActionsButton } from "./metric-actions-panel";
import { actionsPanel } from "@/lib/panel-param";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
afterEach(() => { act(() => root.unmount()); host.remove(); window.history.replaceState(null, "", "/"); });

describe("OpenActionsButton", () => {
  it("is a button named by the count and the Widget, and opens the Actions of its Metrics", async () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<OpenActionsButton slugs={["revenue", "costs"]} actions={3} notes={1} about="Revenue" />); });
    const b = host.querySelector("button")!;
    expect(b.getAttribute("aria-label")).toBe("3 open questions or tasks and 1 note for Revenue");
    expect(b.textContent).toBe("4");
    expect(b.getAttribute("type")).toBe("button");
    await act(async () => { b.click(); });
    expect(new URL(window.location.href).searchParams.get("panel")).toBe(actionsPanel(["revenue", "costs"]));
  });
});

describe("OpenActionsButton without anything to show", () => {
  it("draws nothing", async () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<OpenActionsButton slugs={["revenue"]} actions={0} about="Revenue" />); });
    expect(host.innerHTML).toBe("");
  });
});

describe("the panel with more notes than it lists", () => {
  it("says that there are more", async () => {
    answer.notes = [{ id: 1, words: "Two new hires.", author: "Sara", at: "2026-01-01", metric: { slug: "payroll", name: "Payroll" }, periodLabel: "Jan 2026" }];
    answer.moreNotes = true;
    window.history.replaceState(null, "", `?panel=${actionsPanel(["payroll"])}`);
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<MetricActionsHost />); });
    expect(document.body.textContent).toContain("Only the newest 1 notes are shown");
  });
});

describe("isViewLinkPath", () => {
  it("is true on a View Link page only", () => {
    expect(isViewLinkPath("/v/abc")).toBe(true);
    expect(isViewLinkPath("/dashboards/1")).toBe(false);
    expect(isViewLinkPath("/vision")).toBe(false);
  });
});
