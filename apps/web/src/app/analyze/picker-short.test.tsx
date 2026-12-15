// @vitest-environment happy-dom
// A question with too little history (GLOSSARY: Analysis Canvas, Method): the row says how close it is in place of "not now".
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EntryView, PickerList, ShortView } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "./picker.fixtures";

vi.mock("server-only", () => ({}));
const pushed: string[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (href: string) => pushed.push(href) }) }));
vi.mock("@/app/paste-actions", () => ({ pasteTemplateFile: vi.fn() }));
vi.mock("@/app/canvas-actions", () => ({ saveToPool: vi.fn(), canvasSet: vi.fn() }));
const asked = vi.fn();
vi.mock("@/app/picker-actions", () => ({
  standingRun: vi.fn(), standingState: vi.fn(),
  pickerExample: async (entry: string, span: string) => {
    asked(entry, span);
    return { ok: true, style: "1,234.5", yearStart: { month: 1, day: 1 }, about: ["Orders"], takeaway: { kind: "answer", sentence: "Orders is usually 1,200.", refusal: null, notes: [], basis: "", cautions: [], assumptions: [], numbers: [], track: null, footer: null } };
  },
}));
import { QuestionSheet } from "./question-sheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHORT: ShortView = { words: "1 of 8 days. Ready on 4 Dec 2026 if you add one each day.", metric: { id: 1, name: "Steps", slug: "steps" }, span: "day", mayAddEarlier: true };
const withShort = (list: PickerList, id: EntryView["id"], short: ShortView): PickerList => ({ ...list, groups: list.groups.map((g) => ({ ...g, entries: g.entries.map((e) => (e.id === id ? { ...e, short } : e)) })) });

let host: HTMLElement; let root: Root;
async function mount(list: PickerList) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<QuestionSheet open onOpenChange={() => {}} list={list} failed={false} writes={false} onPick={() => {}} />); });
}
afterEach(() => { act(() => root.unmount()); host.remove(); });
const row = (name: string) => [...document.body.querySelectorAll("li")].find((li) => li.querySelector("button")?.textContent?.startsWith(name))!;
const list = () => withShort(listFor([fact(1, "Steps", { period: "day", periods: 1 })]), "usual", SHORT);

describe("a question with too little history", () => {
  it("says how close it is in place of not now", async () => {
    await mount(list());
    const usual = row("What is usual");
    expect(usual.textContent).toContain(SHORT.words);
    expect(usual.textContent).not.toContain("Not now.");
    // Another reason is still said as before.
    expect(row("Does A move with B?").textContent).toContain("Not now.");
  });

  it("opens Fill past periods for that Metric, with a way back to Analyze", async () => {
    await mount(list());
    const add = [...row("What is usual").querySelectorAll("button")].find((b) => b.textContent?.includes("Add earlier values"))!;
    await act(async () => { add.click(); });
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
    expect(dialog.textContent).toContain("Fill past periods of Steps");
    expect(dialog.textContent).not.toMatch(/Ask my assistant|Send from another system/);
    await act(async () => { [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Open Paste history")!.click(); });
    expect(pushed).toEqual(["/paste-values?metric=steps&from=analyze"]);
  });

  it("shows an example on Sample Data, labelled as made up, and hides it again", async () => {
    await mount(list());
    const button = (words: string) => [...row("What is usual").querySelectorAll("button")].find((b) => b.textContent?.includes(words))!;
    await act(async () => { button("See an example").click(); });
    expect(asked).toHaveBeenCalledWith("usual", "day");
    const example = row("What is usual").querySelector('[aria-label="Example on Sample Data"]')!;
    expect(example.textContent).toContain("Made-up numbers of Orders, not yours. Nothing is saved.");
    expect(example.textContent).toContain("Orders is usually 1,200.");
    await act(async () => { button("Hide the example").click(); });
    expect(row("What is usual").textContent).not.toContain("Orders is usually");
  });

  it("offers no way to add values to someone who may not", async () => {
    await mount(withShort(list(), "usual", { ...SHORT, mayAddEarlier: false }));
    expect(row("What is usual").textContent).not.toContain("Add earlier values");
  });
});
