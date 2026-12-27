// @vitest-environment happy-dom
// The menu of a pinned card on Home (GLOSSARY: Pinned Metric): the chosen View is marked, a choice and Unpin call the
// server, and a card two Ratings share names each. The server actions are replaced; their rules are tested in the core.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ setPinView: vi.fn(async () => undefined), unpinMetric: vi.fn(async () => undefined) }));
vi.mock("@/app/metric-pin-actions", () => actions);
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
import { PinMenu } from "./pin-menu";
import { lookPanel } from "@/lib/panel-param";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
beforeEach(() => { vi.clearAllMocks(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function opened(el: React.ReactElement) {
  await act(async () => { root.render(el); });
  await act(async () => { host.querySelector("button")!.click(); });
}
const items = () => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
const press = (text: string) => act(async () => { items().find((i) => i.textContent?.trim() === text)!.click(); });

const one = [{ metricId: 4, name: "Visits", slug: "visits" }];
const show = { chosen: "line" as const, views: [{ id: "number" as const, label: "Number" }, { id: "line" as const, label: "Line chart" }] };

describe("a pinned card's menu", () => {
  it("marks the chosen View and saves another, Automatic as none", async () => {
    await opened(<PinMenu pins={one} show={show} />);
    expect(host.querySelector("button")!.getAttribute("aria-label")).toBe("Menu for Visits");
    expect(items().filter((i) => i.getAttribute("aria-checked") === "true").map((i) => i.textContent?.trim())).toEqual(["Line chart"]);
    expect(items().map((i) => i.textContent?.trim())).toEqual(["Automatic", "Number", "Line chart", "Quick look", "Open Metric", "Unpin"]);
    await press("Automatic");
    expect(actions.setPinView).toHaveBeenCalledWith(4, null);
  });

  it("opens the Quick look through the address", async () => {
    await opened(<PinMenu pins={one} show={show} />);
    await press("Quick look");
    expect(new URL(window.location.href).searchParams.get("panel")).toBe(lookPanel("visits"));
    window.history.replaceState(null, "", "/");
  });

  it("unpins", async () => {
    await opened(<PinMenu pins={one} show={show} />);
    await press("Unpin");
    expect(actions.unpinMetric).toHaveBeenCalledWith(4);
  });

  it("names both Ratings on the card they share, with nothing to show as", async () => {
    await opened(<PinMenu pins={[...one, { metricId: 5, name: "Mood", slug: "mood" }]} show={undefined} />);
    expect(items().map((i) => i.textContent?.trim())).toEqual(["Quick look at Visits", "Quick look at Mood", "Open Visits", "Open Mood", "Unpin Visits", "Unpin Mood"]);
    await press("Unpin Mood");
    expect(actions.unpinMetric).toHaveBeenCalledWith(5);
  });
});
