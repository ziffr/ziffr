// @vitest-environment happy-dom
// A Slide-over whose read did not come back (GLOSSARY: Slide-over, Quick look): "Try again" reads once more; a server
// action that an update of Ziffr removed asks for a reload instead. The server actions are replaced.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const looks = vi.hoisted(() => ({ metricQuickLook: vi.fn(), metricActions: vi.fn() }));
vi.mock("@/app/quick-look-actions", () => ({ metricQuickLook: looks.metricQuickLook, quickLookTimeline: vi.fn() }));
vi.mock("@/app/metric-actions-actions", () => ({ metricActions: looks.metricActions }));
vi.mock("@/app/update-request-actions", () => ({ cancelUpdate: vi.fn(), previewUpdate: vi.fn(), sendUpdate: vi.fn(), updateRequestState: vi.fn(async () => null) }));
vi.mock("@/app/feed-actions", () => ({ metricFeedRuns: vi.fn(async () => []), runFeed: vi.fn() }));
vi.mock("@/app/metrics/[slug]/record-value", () => ({ RecordValue: () => null }));
vi.mock("@/components/quick-look-timeline", () => ({ QuickLookTimeline: () => null }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(window.location.search), usePathname: () => "/" }));
import { QuickLookHost } from "./metric-quick-look";
import { MetricActionsHost } from "./metric-actions-panel";
import { actionsPanel, lookPanel } from "@/lib/panel-param";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
beforeEach(() => { vi.resetAllMocks(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); window.history.replaceState(null, "", "/"); });

const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text);
const panels = [
  ["Quick look", lookPanel("revenue"), <QuickLookHost key="l" />, looks.metricQuickLook, "The quick look did not load."],
  ["questions, tasks and notes", actionsPanel(["revenue"]), <MetricActionsHost key="a" />, looks.metricActions, "The list did not load."],
] as const;

describe.each(panels)("%s", (_, panel, element, read, words) => {
  const open = async () => {
    window.history.replaceState(null, "", `/?panel=${encodeURIComponent(panel)}`);
    await act(async () => { root.render(element); });
  };

  it("reads again on Try again", async () => {
    read.mockRejectedValue(new Error("network"));
    await open();
    expect(document.body.textContent).toContain(words);
    await act(async () => { button("Try again")!.click(); });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("asks for a reload when the server action is gone", async () => {
    read.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    await open();
    expect(document.body.textContent).toContain("Ziffr was updated. Reload the page.");
    expect(button("Reload")).toBeDefined();
    expect(button("Try again")).toBeUndefined();
  });
});
