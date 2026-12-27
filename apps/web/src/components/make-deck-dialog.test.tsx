// @vitest-environment happy-dom
// "Make a deck" of a dashboard with too many Sections (GLOSSARY: Section, Deck): the window says so before anything is made, lets the person leave Sections out, and sends that choice.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const makeDeck = vi.hoisted(() => vi.fn());
vi.mock("@/app/convert-actions", () => ({ makeDeck, makeDeckFromSnapshot: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/dashboards/1", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { MakeDeckDialog } from "./make-deck-dialog";
import { SlideOverProvider } from "./slide-over-host";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement; let root: Root;
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("says a deck would be too long and makes it without the Sections unticked", async () => {
  makeDeck.mockResolvedValueOnce({ tooLong: { slides: 44, sections: [{ id: 7, name: "Sales", slides: 3 }, { id: 8, name: "Costs", slides: 6 }] } }).mockResolvedValueOnce({ ok: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<SlideOverProvider><MakeDeckDialog source={{ dashboardId: 1, snapshots: [] }} onClose={() => {}} /></SlideOverProvider>));
  const submit = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Make deck")!;
  const status = () => document.querySelector("[role=status]")!.textContent;
  await act(async () => { submit().click(); });
  expect(makeDeck).toHaveBeenLastCalledWith(1, []);
  expect(status()).toContain("would have 44 slides");
  expect(submit().disabled).toBe(true);
  const costs = [...document.querySelectorAll("label")].find((l) => l.textContent?.includes("Costs"))!;
  await act(async () => { costs.querySelector<HTMLElement>("input")!.click(); });
  expect(status()).toContain("about 38 slides");
  expect(submit().disabled).toBe(false);
  await act(async () => { submit().click(); });
  expect(makeDeck).toHaveBeenLastCalledWith(1, [8]);
});
