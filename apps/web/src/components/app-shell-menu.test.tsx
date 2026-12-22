// @vitest-environment happy-dom
// The menu (spec 0080, ticket #1671; GLOSSARY: Home, Schedule): Home first, Schedule between Metrics and Decks with the
// count of what waits for the person, and the phone tab bar with Schedule in it and Search at the top.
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

  it("puts the count on Schedule alone, and Home has none", async () => {
    await show(3);
    const home = sidebar().querySelector('a[href="/"]')!;
    const schedule = sidebar().querySelector('a[href="/schedule"]')!;
    expect(schedule.getAttribute("aria-label")).toBe("Schedule, 3 waiting for you");
    expect(home.getAttribute("aria-label")).toBeNull();
    expect(home.textContent).toBe("Home");
  });

  it("shows no count when nothing waits, and marks only Home on Home", async () => {
    await show(0);
    expect(sidebar().querySelector('a[href="/schedule"]')!.textContent).toBe("Schedule");
    expect([...sidebar().querySelectorAll('[aria-current="page"]')].map((e) => e.textContent)).toEqual(["Home"]);
  });
});

describe("the phone tab bar", () => {
  it("is Home, Dashboards, Metrics, Schedule with the count, and More", async () => {
    await show(2);
    expect([...tabs().querySelectorAll("a, button")].map((e) => e.textContent?.replace(/\d+$/, ""))).toEqual(["Home", "Dashboards", "Metrics", "Schedule", "More"]);
    expect(tabs().querySelector('a[href="/schedule"]')!.getAttribute("aria-label")).toBe("Schedule, 2 waiting for you");
  });

  it("keeps Search at the top, and More without Schedule or a guided tour row", async () => {
    await show(0, "/schedule");
    expect(document.querySelector('header button[aria-label="Search"]')).not.toBeNull();
    await act(async () => [...tabs().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "More")!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(labels(dialog).slice(0, 2)).toEqual(["Decks", "Analyze"]);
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

describe("the phone top bar", () => {
  it("shows the Workspace button instead of the Help button on a phone", async () => {
    at.path = "/";
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    const account = { name: "Ann", workspaces: [{ id: "a", name: "Acme" }, { id: "b", name: "Beta" }], current: "a" } as never;
    await act(async () => { root.render(<AppShell workspace={workspaceTree("owner", true)} settings={settingsGroups("owner", true)} pinned={[]} due={0} account={account} guide="/guide" collapsed={false}>page</AppShell>); });
    const trigger = document.querySelector<HTMLElement>('header button[aria-label^="Workspace: Acme"]')!;
    expect(trigger.className).toContain("md:hidden");
    expect(trigger.textContent).toBe("Acme");
    expect(trigger.querySelector(".truncate")).not.toBeNull();
    expect(document.querySelector("header button[aria-label='Help for this screen']")!.className).toContain("max-md:hidden");
  });
  it("keeps the Help button in the demo, which has no Workspaces", async () => {
    await show(0);
    expect(document.querySelector("header button[aria-label='Help for this screen']")!.className).not.toContain("max-md:hidden");
  });
});
