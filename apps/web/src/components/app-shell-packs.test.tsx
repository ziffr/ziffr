// @vitest-environment happy-dom
// Starter Kits in the sidebar and under More (spec 0072; GLOSSARY: Starter Kit): there only when the layout says so, the
// one row marked on a kit's page; on the list itself the sidebar holds the list's views and filters instead of the menu.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ path: "/settings/starter-kits" }));
// The Setup Guide's server actions reach the core, which a component test never loads (spec 0052).
vi.mock("@/app/setup/actions", () => ({ hideSetup: vi.fn(), reopenSetup: vi.fn(), skipStep: vi.fn(), readSetupSteps: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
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
async function show(packs: boolean, path = "/settings/starter-kits") {
  at.path = path;
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<AppShell workspace={workspaceTree("owner", packs)} settings={settingsGroups("owner", packs)} pinned={[]} due={0} account={null} guide="/guide" collapsed={false}>page</AppShell>); });
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const sidebar = () => document.querySelector('nav[aria-label="Main"]')!;
const rows = (box: ParentNode) => [...box.querySelectorAll("a")].map((a) => a.textContent);
const marked = () => [...sidebar().querySelectorAll('[aria-current="page"], [data-active="true"]')].map((e) => e.textContent);
const settingsList = () => document.querySelector('main nav:not([aria-label="breadcrumb"])');

describe("Packs in the sidebar", () => {
  it("is a row of the Workspace group before Settings, the one row marked, and shows no Settings list beside the page", async () => {
    await show(true, "/settings/starter-kits/installed");
    const r = rows(sidebar());
    expect(r.indexOf("Starter Kits")).toBe(r.indexOf("Connections") + 1);
    expect(r.slice(r.indexOf("Starter Kits") + 1, r.indexOf("Settings") + 1)).toEqual(["Settings"]);
    expect(sidebar().querySelector('a[href="/settings/starter-kits"]')).not.toBeNull();
    expect(marked()).toEqual(["Starter Kits"]);
    expect(settingsList()).toBeNull();
  });

  it("gives its list the sidebar, with a way back to the Workspace and no menu", async () => {
    for (const packs of [true, false]) {
      await show(packs);
      const bar = document.querySelector('aside[aria-label="Sidebar"]')!;
      expect(bar.querySelector('nav[aria-label="Main"]')).toBeNull();
      expect([...bar.querySelectorAll("a")].map((a) => a.textContent!.trim())).toContain("Workspace");
      // The Settings list stays for phones only, never as a second column.
      if (settingsList()) expect(settingsList()!.closest(".md\\:hidden")).not.toBeNull();
      await act(async () => root.unmount()); document.body.innerHTML = "";
    }
    await show(true);
  });

  it("is also in the Workspace part of More on a phone, not beside Analyze", async () => {
    await show(true);
    await act(async () => [...document.querySelectorAll<HTMLElement>('nav[aria-label="Tabs"] button')].find((b) => b.textContent === "More")!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(rows(dialog)).not.toContain("Starter Kits");
    await act(async () => [...dialog.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Workspace settings")!.click());
    const more = rows(dialog);
    expect(more.indexOf("Starter Kits")).toBe(more.indexOf("Connections") + 1);
  });

  it("stays in the Settings list for everyone else", async () => {
    await show(false, "/settings/starter-kits/installed");
    expect(rows(sidebar())).not.toContain("Starter Kits");
    expect(settingsList()!.querySelector('a[href="/settings/starter-kits"]')).not.toBeNull();
  });
});
