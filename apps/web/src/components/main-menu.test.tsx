// @vitest-environment happy-dom
// The main menu as a file (spec 0036; GLOSSARY: Home, Workspace): main-menu.json names the sidebar's entries in order, and
// pages outside the app draw their copy of the menu from it. This test fails when the sidebar and the file differ.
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
import MENU from "./main-menu.json";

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

const DIFFERS = "The sidebar differs from components/main-menu.json. The billing page draws a copy of this menu; update this file, and the copy there will be flagged by its own check.";
/** The row's icon by the name the file gives it (lucide also writes an icon's older names as classes), else by the name it has now. */
const icon = (row: Element, named?: string) => {
  const classes = row.querySelector("svg")!.classList;
  return named && classes.contains(`lucide-${named}`) ? named : [...classes].find((c) => c.startsWith("lucide-"))?.slice("lucide-".length);
};

describe("main-menu.json", () => {
  it("is the sidebar's labels, order, links and icons", async () => {
    await show(0);
    // The Workspace row opens its pages instead of linking; shrunk to icons it leads to the first of them.
    const rows = [...document.querySelectorAll('nav[aria-label="Main"] :is(a, button)')].map((row, i) => ({
      label: row.textContent,
      href: row.getAttribute("href") ?? workspaceTree("owner", true)[0].href,
      icon: icon(row, MENU[i]?.icon),
    }));
    expect(rows, DIFFERS).toEqual(MENU);
  });
});
