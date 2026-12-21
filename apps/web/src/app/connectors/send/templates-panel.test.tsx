// @vitest-environment happy-dom
// The Templates panel (GLOSSARY: Feed): a download that cannot start says why, in plain words, and a first Metric is ticked.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBlocker, TemplatesPanel } from "./templates-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/app/feed-template-actions", () => ({ downloadFeedTemplate: vi.fn(), makeZapierBlocks: vi.fn() }));

describe("downloadBlocker", () => {
  it("names what is missing", () => {
    expect(downloadBlocker({ ticked: 0, feed: "f", newName: "" })).toBe("Tick at least one Metric.");
    expect(downloadBlocker({ ticked: 1, feed: "", newName: "  " })).toBe("Name the new Feed.");
    expect(downloadBlocker({ ticked: 1, feed: "", newName: "HR" })).toBeNull();
    expect(downloadBlocker({ ticked: 1, feed: "f", newName: "" })).toBeNull();
  });
});

let host: HTMLElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const t = { id: "send-values", label: "Send values to a Feed", reads: "Nothing", needs: "Make", rows: false };
const props = { open: true, onOpenChange: () => {}, feeds: [], templates: [{ ...t, id: "x", label: "Google Sheets" }], makeTemplates: [t], currentMetricId: null, defaultFeedId: null };
const draw = (metrics: { id: number; name: string }[]) => act(() => root.render(<TemplatesPanel {...props} metrics={metrics} />));
/** The panel is drawn in a portal, so look in the whole page. */
const button = (name: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name);

describe("TemplatesPanel", () => {
  it("ticks the first Metric, so the download can start, and names a missing new Feed", () => {
    draw([{ id: 1, name: "Headcount" }, { id: 2, name: "Churn" }]);
    expect(document.body.querySelector('[role="checkbox"][aria-checked="true"]')).not.toBeNull();
    expect((button("Download Google Sheets") as HTMLButtonElement).disabled).toBe(true);
    expect(document.body.textContent).toContain("Name the new Feed.");
  });

  it("offers Make as a second tool with its own file", () => {
    draw([{ id: 1, name: "Headcount" }]);
    act(() => button("Make")!.click());
    expect(button("Download Send values to a Feed")).toBeTruthy();
    expect(button("Download Google Sheets")).toBeFalsy();
  });

  it("with no Metric says so and links to create one", () => {
    draw([]);
    expect(document.body.textContent).toContain("You have no Metric yet");
    expect([...document.body.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/metrics/new")).toBe(true);
  });
});
