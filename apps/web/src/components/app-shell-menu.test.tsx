// @vitest-environment happy-dom
// The menu (spec 0080, ticket #1671; GLOSSARY: Home, Schedule): Home first with the count of what waits for the person,
// Schedule between Metrics and Decks without a count, and the phone tab bar with Schedule first in More.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ path: "/", search: "" }));
vi.mock("@/app/setup/actions", () => ({ hideSetup: vi.fn(), reopenSetup: vi.fn(), skipStep: vi.fn(), readSetupSteps: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("@/app/pack-guide-actions", () => ({ readPackGuides: async () => [], readPackGuide: async () => null }));
vi.mock("@/app/feedback-actions", () => ({ sendFeedback: async () => ({}), myFeedback: async () => [] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({}));
vi.mock("@/lib/auth", () => ({}));
vi.mock("@/app/auth-actions", () => ({ signOut: async () => {} }));
vi.mock("@/app/actions", () => ({ setViewer: async () => {}, switchWorkspace: async () => {} }));
import { settingsGroups, workspaceTree } from "@/lib/settings-links";
import { AppShell } from "./app-shell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!window.matchMedia) window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let host: HTMLElement; let root: Root;
async function show(due: number, path = "/") {
  at.path = path;
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<AppShell workspace={workspaceTree("owner", true)} settings={settingsGroups("owner", true)} pinned={[]} due={due} account={null} guide="/guide" collapsed={false}>page</AppShell>); });
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const sidebar = () => document.querySelector('nav[aria-label="Main"]')!;
const tabs = () => document.querySelector('nav[aria-label="Tabs"]')!;
const labels = (box: ParentNode) => [...box.querySelectorAll("a")].map((a) => a.textContent);

describe("the sidebar", () => {
  it("lists Home first, then Dashboards, Metrics, Schedule, Decks and Analyze", async () => {
    await show(3);
    const r = labels(sidebar());
    expect(r.slice(0, 5).map((t) => t?.replace(/\d+$/, ""))).toEqual(["Home", "Dashboards", "Metrics", "Schedule", "Decks"]);
    expect(r).toContain("Analyze");
  });

  it("puts the count on Home alone, and Schedule has none", async () => {
    await show(3);
    const home = sidebar().querySelector('a[href="/"]')!;
    const schedule = sidebar().querySelector('a[href="/schedule"]')!;
    expect(home.getAttribute("aria-label")).toBe("Home, 3 waiting for you");
    expect(schedule.getAttribute("aria-label")).toBeNull();
    expect(schedule.textContent).toBe("Schedule");
  });

  it("shows no count when nothing waits, and marks only Home on Home", async () => {
    await show(0);
    expect(sidebar().querySelector('a[href="/"]')!.getAttribute("aria-label")).toBe("Home");
    expect([...sidebar().querySelectorAll('[aria-current="page"]')].map((e) => e.textContent)).toEqual(["Home"]);
  });
});

describe("the phone tab bar", () => {
  it("is Home with the count, Dashboards, Metrics, Search and More", async () => {
    await show(2);
    expect([...tabs().querySelectorAll("a, button")].map((e) => e.textContent?.replace(/\d+$/, ""))).toEqual(["Home", "Dashboards", "Metrics", "Search", "More"]);
    expect(tabs().querySelector('a[href="/"]')!.getAttribute("aria-label")).toBe("Home, 2 waiting for you");
  });

  it("lists Schedule first in More, and no guided tour row", async () => {
    await show(0, "/schedule");
    await act(async () => [...tabs().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "More")!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(labels(dialog).slice(0, 3)).toEqual(["Schedule", "Decks", "Analyze"]);
    expect(dialog.textContent).not.toContain("Guided tour");
  });
});

describe("a Pack's set-up", () => {
  it("marks Home when it began in First Steps (spec 0093), else not", async () => {
    at.search = "from=first-steps";
    await show(0, "/use-pack/ziffr--sales");
    expect([...sidebar().querySelectorAll('[aria-current="page"]')].map((e) => e.textContent)).toEqual(["Home"]);
    await act(async () => root.unmount()); host.remove();
    at.search = "";
    await show(0, "/use-pack/ziffr--sales");
    expect(sidebar().querySelector('a[href="/"]')!.getAttribute("aria-current")).toBeNull();
  });
});
