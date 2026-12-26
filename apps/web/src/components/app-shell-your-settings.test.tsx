// @vitest-environment happy-dom
// Your settings (GLOSSARY: Workspace Role, Demo Mode): the person's own pages carry one list beside them, with the rows that
// person may use.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ path: "/" }));
vi.mock("@/app/setup/actions", () => ({ hideSetup: vi.fn(), reopenSetup: vi.fn(), skipStep: vi.fn(), readSetupSteps: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/pack-guide-actions", () => ({ readPackGuides: async () => [], readPackGuide: async () => null }));
vi.mock("@/app/feedback-actions", () => ({ sendFeedback: async () => ({}), myFeedback: async () => [] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({}));
vi.mock("@/lib/auth", () => ({}));
vi.mock("@/app/auth-actions", () => ({ signOut: async () => {}, switchWorkspace: async () => {} }));
vi.mock("@/app/actions", () => ({ setViewer: async () => {} }));
const saved = vi.hoisted(() => vi.fn(async (choice: string) => { void choice; return {}; }));
vi.mock("@/app/settings-actions", () => ({ setAppearance: saved }));
import { AppShell } from "./app-shell";
import type { Account } from "./nav-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!window.matchMedia) window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const account: Account = { name: "Ada", workspaces: [{ id: "w", name: "Acme" }], current: "w", plan: true };
let host: HTMLElement; let root: Root;
async function show(path: string, as: Account | null, demo = false, due = 0) {
  at.path = path;
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  const people = demo ? { profiles: [], current: "p" } : undefined;
  await act(async () => { root.render(<AppShell workspace={[]} settings={[]} pinned={[]} due={due} account={as} people={people} guide="/guide" collapsed={false}>page</AppShell>); });
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const list = () => document.querySelector('nav[aria-label="Your settings"]');
const rows = () => [...(list()?.querySelectorAll("a") ?? [])].map((a) => a.textContent);

describe("Your settings", () => {
  it("lists the person's pages beside each of them", async () => {
    await show("/settings/profile", account);
    expect(rows()).toEqual(["Profile", "Channels", "Emails", "Alerts", "Appearance", "Connected assistants", "Access Keys", "Webhooks"]);
    expect(list()!.querySelector('[aria-current="page"]')!.textContent).toBe("Profile");
  });

  it("gives a Guest no Access Keys and no Webhooks", async () => {
    await show("/settings/alerts", { ...account, guest: true, plan: false });
    expect(rows()).toEqual(["Profile", "Channels", "Emails", "Alerts", "Appearance", "Connected assistants"]);
  });

  it("gives the demo only the five pages it has", async () => {
    await show("/settings/appearance", null, true);
    expect(rows()).toEqual(["Profile", "Channels", "Emails", "Alerts", "Appearance"]);
  });

  it("is not beside other pages", async () => {
    await show("/settings/plan", account);
    expect(list()).toBeNull();
  });

  it("is one row in More, with Plan and billing and no Setup Guide", async () => {
    await show("/", account);
    await act(async () => [...document.querySelectorAll<HTMLElement>('nav[aria-label="Tabs"] button')].find((b) => b.textContent === "More")!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect([...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(expect.arrayContaining(["/settings/profile", "/settings/plan"]));
    expect(dialog.querySelector('a[href="/settings/alerts"]')).toBeNull();
    expect(dialog.textContent).not.toContain("Setup Guide");
  });
});

describe("Appearance in the menus", () => {
  const press = async (e: HTMLElement) => act(async () => e.click());
  const openMore = () => press([...document.querySelectorAll<HTMLElement>('nav[aria-label="Tabs"] button')].find((b) => b.textContent === "More")!);
  const button = (text: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) => b.textContent!.startsWith(text))!;

  it.each([["a Member", account, false], ["a Guest", { ...account, guest: true }, false], ["the demo", null, true]] as const)("is chosen in More by %s", async (_who, as, demo) => {
    await show("/", as, demo);
    await openMore();
    await press(button("Appearance"));
    await press(button("Dark"));
    expect(document.documentElement.dataset.appearance).toBe("dark");
    expect(saved).toHaveBeenLastCalledWith("dark");
    delete document.documentElement.dataset.appearance;
  });

  it("is in the account menu at the bottom of the sidebar", async () => {
    await show("/", account);
    await press(document.querySelector<HTMLElement>('button[title="Ada"]')!);
    const items = [...document.querySelectorAll('[role="menuitemradio"]')].map((i) => i.textContent);
    expect(items).toEqual(["System", "Light", "Dark", "High contrast"]);
  });
});

// A Guest's shorter menu (#3086): the sidebar, the bar and More list the same rows.
describe("a Guest's menu", () => {
  const guest: Account = { ...account, guest: true, plan: false };
  const side = () => [...document.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.getAttribute("href"));
  const tabs = () => [...document.querySelectorAll('nav[aria-label="Tabs"] a, nav[aria-label="Tabs"] button')].map((a) => a.textContent);
  const more = async () => {
    await act(async () => [...document.querySelectorAll<HTMLElement>('nav[aria-label="Tabs"] button')].find((b) => b.textContent === "More")!.click());
    return document.querySelector('[role="dialog"]')!;
  };

  it("has Dashboards and Decks, no Home, Metrics or Analyze, and no Schedule while nothing waits", async () => {
    await show("/dashboards", guest);
    expect(side()).toEqual(["/dashboards", "/decks"]);
    expect(tabs()).toEqual(["Dashboards", "Decks", "More"]);
    const dialog = await more();
    expect(["/schedule", "/analyze", "/metrics", "/"].filter((h) => dialog.querySelector(`a[href="${h}"]`))).toEqual([]);
  });

  it("has Schedule in the sidebar and the tab bar when something waits", async () => {
    await show("/dashboards", guest, false, 2);
    expect(side()).toEqual(["/dashboards", "/schedule", "/decks"]);
    expect(tabs().map((t) => t?.replace(/\d+$/, ""))).toEqual(["Dashboards", "Decks", "Schedule", "More"]);
  });

  it("leaves a Member's menu as it was", async () => {
    await show("/", account);
    expect(side()).toEqual(["/", "/dashboards", "/metrics", "/schedule", "/decks", "/analyze"]);
  });
});
