// @vitest-environment happy-dom
// The phone sees only phone pages (spec 0055, #1919 part 4): with the block on and a phone, the sidebar, the bottom bar, More and
// the user menu list no Desktop-first page; on a computer, or with the block off, every entry is there.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/setup/actions", () => ({ hideSetup: vi.fn(), reopenSetup: vi.fn(), skipStep: vi.fn(), readSetupSteps: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/pack-guide-actions", () => ({ readPackGuides: async () => [], readPackGuide: async () => null }));
vi.mock("@/app/feedback-actions", () => ({ sendFeedback: async () => ({}), myFeedback: async () => [] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({}));
vi.mock("@/lib/auth", () => ({}));
vi.mock("@/app/auth-actions", () => ({ signOut: async () => {} }));
vi.mock("@/app/actions", () => ({ setViewer: async () => {}, switchWorkspace: async () => {} }));
import { settingsGroups, workspaceTree } from "@/lib/settings-links";
import { tierOfPath } from "@/lib/phone-block";
import { AppShell } from "./app-shell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!window.matchMedia) window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let host: HTMLElement; let root: Root;
async function show(phoneBlock: { on: boolean; phone: boolean }) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<AppShell phoneBlock={phoneBlock} workspace={workspaceTree("owner", true)} settings={settingsGroups("owner", true)} pinned={[]} due={0} account={null} guide="/guide" collapsed={false}>page</AppShell>); });
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const hrefs = (box: ParentNode) => [...box.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
const tabs = () => document.querySelector('nav[aria-label="Tabs"]')!;
const openMore = async () => {
  await act(async () => [...tabs().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "More")!.click());
  return document.querySelector('[role="dialog"]')!;
};

describe("phone sees only phone pages", () => {
  it("on a phone with the block on, no sidebar, tab bar or More entry leads to a Desktop-first page", async () => {
    await show({ on: true, phone: true });
    const all = [...hrefs(document.querySelector('nav[aria-label="Main"]')!), ...hrefs(tabs()), ...hrefs(await openMore())];
    expect(all.length).toBeGreaterThan(3);
    for (const h of all) expect(tierOfPath(h.split(/[?#]/)[0]), h).not.toBe("desktop-first");
    expect(all).not.toContain("/analyze");
    expect(all).not.toContain("/workflows");
  });
  it("keeps the bottom bar to its five jobs and Schedule first in More", async () => {
    await show({ on: true, phone: true });
    expect([...tabs().querySelectorAll("a, button")].map((e) => e.textContent)).toEqual(["Home", "Dashboards", "Metrics", "Search", "More"]);
    for (const h of hrefs(tabs())) expect(["phone-first", "phone-ok"]).toContain(tierOfPath(h));
    expect(hrefs(await openMore())[0]).toBe("/schedule");
  });
  it("on a computer, or with the block off, Analyze is still listed", async () => {
    await show({ on: true, phone: false });
    expect(hrefs(document.querySelector('nav[aria-label="Main"]')!)).toContain("/analyze");
    await act(async () => root.unmount());
    host.remove();
    await show({ on: false, phone: true });
    expect(hrefs(await openMore())).toContain("/analyze");
  });
});
