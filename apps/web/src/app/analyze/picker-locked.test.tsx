// @vitest-environment happy-dom
// The twelve paid questions in the picker (spec 0116, ticket #3123): all sixteen stay listed; the locked ones are greyed with the one line
// "Included in Business", open to a button to the Plan page (or a calm line for who cannot open it) in place of the run fields, and run nothing.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PAID_ANALYSES } from "@ziffr/core/analyses-gate";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "./picker.fixtures";
import { pickerList } from "@/app/picker-actions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ran: unknown[] = [];
let help: "link" | "ask" = "link";
vi.mock("server-only", () => ({}));
vi.mock("@/app/paste-actions", () => ({ pasteTemplateFile: vi.fn() }));
// What the server answers for a person without the grant: the flag is the server's, the screen only shows it.
vi.mock("@/app/picker-actions", () => ({
  pickerList: async (): Promise<PickerList & { key: string }> => {
    const l = listFor([fact(1, "Revenue"), fact(2, "Visits"), fact(3, "Price")]);
    return { ...l, key: "1,2,3:", planHelp: help, groups: l.groups.map((g) => ({ ...g, entries: g.entries.map((e) => ((PAID_ANALYSES as readonly string[]).includes(e.id) ? { ...e, locked: true as const } : e)) })) };
  },
  pickerRun: async (r: unknown) => { ran.push(r); return { ok: false as const, message: "no" }; },
}));
vi.mock("@/app/canvas-actions", () => ({ saveToPool: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));
import { QuestionSheet } from "./question-sheet";

let host: HTMLElement; let root: Root;
async function mount() {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  const list = await pickerList([1, 2, 3], null) as PickerList & { key: string };
  await act(async () => { root.render(<QuestionSheet open onOpenChange={() => {}} list={list} failed={false} writes={false} onPick={(id) => picked.push(id)} />); });
}
afterEach(() => { act(() => root.unmount()); host.remove(); ran.length = 0; picked.length = 0; });
const cards = () => [...document.body.querySelectorAll("section > ul > li")];
const picked: string[] = [];

describe("locked questions", () => {
  it("lists all sixteen, with the line on exactly the twelve and none on the four free ones", async () => {
    help = "link";
    await mount();
    expect(cards()).toHaveLength(16);
    const locked = cards().filter((li) => li.textContent?.includes("Included in Business"));
    expect(locked).toHaveLength(12);
    for (const free of ["Where is Revenue heading?", "What is usual for Revenue?"]) {
      const li = cards().find((c) => c.querySelector("button")?.textContent?.startsWith(free))!;
      expect(li.textContent).not.toContain("Included in Business");
    }
  });

  it("opens a locked question to a link to the Plan page and no run control", async () => {
    help = "link";
    await mount();
    const li = cards().find((c) => c.textContent?.includes("Included in Business"))!;
    await act(async () => { li.querySelector("button")!.click(); });
    const a = li.querySelector("a")!;
    expect(a.textContent).toBe("See the Business plan");
    expect(a.getAttribute("href")).toBe("/settings/plan");
    expect(li.querySelector("form")).toBeNull();
    expect(li.querySelector('button[type="submit"]')).toBeNull();
    expect(ran).toEqual([]);
  });

  it("says whom to ask where the person cannot open the Plan page", async () => {
    help = "ask";
    await mount();
    const li = cards().find((c) => c.textContent?.includes("Included in Business"))!;
    await act(async () => { li.querySelector("button")!.click(); });
    expect(li.querySelector("a")).toBeNull();
    expect(li.textContent).toContain("Ask an Owner of this Workspace");
    expect(li.querySelector("form")).toBeNull();
  });

  it("ends with one upsell row naming how many questions are Included in Business, and leaves it out under Free", async () => {
    help = "link";
    await mount();
    const text = () => document.body.textContent ?? "";
    expect(text()).toContain("12 more questions are Included in Business");
    expect(document.body.querySelector('a[href="/settings/plan"]')).not.toBeNull();
    await act(async () => { [...document.body.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Free"))!.click(); });
    expect(text()).not.toContain("more questions are Included in Business");
  });

  it("a locked question is never picked", async () => {
    await mount();
    const li = cards().find((c) => c.textContent?.includes("Included in Business"))!;
    await act(async () => { li.querySelector("button")!.click(); });
    expect(picked).toEqual([]);
  });
});
