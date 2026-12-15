// @vitest-environment happy-dom
// The Analyze screen (#827, #988, #3175). Outside the demo the server keeps the canvas; in the demo its database refuses every write, so the
// canvas must take the Metric without asking the server, or nothing ever lands. The sentence at the foot shows the Metrics on it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "./picker.fixtures";

const refused = { error: "The demo is read-only." };
const add = vi.fn(async (ids: number[]) => { void ids; return refused; });
const set = vi.fn(async (ids: number[]) => { void ids; return refused; });
const remove = vi.fn(async (id: number) => { void id; return refused; });
const shownError = vi.fn();
const explain = vi.fn(async (id: number) => { void id; return {}; });
// What the picker answers: nothing by default (no Method fits), or the list the registry gives for the Metrics asked about.
let listing: (ids: number[]) => PickerList = () => ({ canvas: [], groups: [] });
const listed = vi.fn(async (ids: number[], mark?: number | null) => { void mark; return { ...listing(ids), key: ids.join(",") }; });
vi.mock("@/app/picker-actions", () => ({ standingRun: vi.fn(), standingState: vi.fn(), pickerExample: vi.fn(), pickerList: (ids: number[], mark?: number | null) => listed(ids, mark), pickerRun: async () => ({ ok: false, message: "" }) }));
vi.mock("@/app/canvas-actions", () => ({
  canvasExplain: (id: number) => explain(id),
  canvasAdd: (ids: number[]) => add(ids),
  canvasSet: (ids: number[]) => set(ids),
  canvasRemove: (id: number) => remove(id),
  deleteSavedWidget: vi.fn(),
}));
// Server action modules the Pool and widgets import, never called here.
vi.mock("server-only", () => ({}));
// The picker offers Fill past periods, whose actions are the server's.
vi.mock("@/app/paste-actions", () => ({ pasteTemplateFile: vi.fn() }));
vi.mock("@/lib/viewer", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/analyze", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { error: (t: string, o?: { description?: string }) => shownError(o?.description ?? t), info: vi.fn(), success: vi.fn() } }));
import { AnalyzeScreen } from "./screen";
import { SlideOverProvider } from "@/components/slide-over-host";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const data = sampleCanvasData("sara", "1,234.5");
const first = data.metrics[0];
let host: HTMLElement; let root: Root;
async function mount(demo: boolean, onCanvas: number[] = [], explained: number | null = null, offeredIds: number[] = [], open = false) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<SlideOverProvider><AnalyzeScreen data={data} onCanvas={onCanvas} explained={explained} demo={demo} offeredIds={offeredIds} open={open} /></SlideOverProvider>); });
}
const sentence = () => host.querySelector("[data-sentence]")!.textContent!.replace(/\s+/g, " ").trim();
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]');
const byText = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent?.trim() === text);
const metricPart = () => host.querySelector<HTMLButtonElement>('[data-sentence] button[aria-label^="Metric:"]')!;
const addButton = (name: string) => document.body.querySelector<HTMLButtonElement>(`button[aria-label="Add ${name}"]`)!;
const fromSample = (ids: number[]) => listFor(ids.map((id) => fact(id, data.metrics.find((m) => m.id === id)!.name)));
afterEach(() => { act(() => root.unmount()); host.remove(); add.mockClear(); set.mockClear(); remove.mockClear(); shownError.mockClear(); listing = () => ({ canvas: [], groups: [] }); listed.mockClear(); });

describe("adding a Metric to the Analysis Canvas", () => {
  it("in the demo, + puts it on the canvas without asking the server", async () => {
    listing = fromSample;
    await mount(true);
    await act(async () => { metricPart().click(); });
    await act(async () => { addButton(first.name).click(); });
    expect(sentence()).toContain(first.name);
    expect(add).not.toHaveBeenCalled();
    expect(shownError).not.toHaveBeenCalled();
  });

  it("outside the demo, + asks the server, which keeps the canvas, and says why when it refuses", async () => {
    listing = fromSample;
    await mount(false);
    await act(async () => { metricPart().click(); });
    await act(async () => { addButton(first.name).click(); });
    expect(add).toHaveBeenCalledWith([first.id]);
    expect(shownError).toHaveBeenCalledWith(refused.error);
    // What is drawn is what the server sends: nothing, until the page comes back with the Metric on it.
    expect(sentence()).not.toContain(first.name);
  });

  it("draws each pick at once, so the next one does not wait for the server (#2838)", async () => {
    listing = fromSample;
    const [a, b] = data.metrics;
    const answers: (() => void)[] = [];
    add.mockImplementation(() => new Promise((done) => answers.push(() => done(refused))));
    await mount(false);
    await act(async () => { metricPart().click(); });
    await act(async () => { addButton(a.name).click(); });
    await act(async () => { addButton(b.name).click(); });
    expect(add).toHaveBeenCalledTimes(2);
    await act(async () => { while (answers.length) answers.shift()!(); });
    await act(async () => { while (answers.length) answers.shift()!(); });
    expect(sentence()).not.toContain(a.name);
    add.mockImplementation(async (ids: number[]) => { void ids; return refused; });
  });
});

describe("what the picker is asked", () => {
  const [a, b] = data.metrics;
  it("is the Metrics on the canvas with the one to explain, and an offered Metric once", async () => {
    listing = fromSample;
    await mount(false, [a.id, b.id], b.id, [987654, a.id]);
    expect(listed.mock.calls.at(-1)).toEqual([[a.id, b.id, 987654], b.id]);
  });
  it("starts the question on the first Metric when none is marked", async () => {
    listing = fromSample;
    await mount(false, [a.id, b.id]);
    expect(listed.mock.calls.at(-1)![1]).toBe(a.id);
    expect(sentence()).toBe(`Show me what is usual for ${a.name}`);
  });
});

describe("the empty page", () => {
  it("is friendly: what to do, three questions to start from, and an example when one fits", async () => {
    listing = fromSample;
    await mount(true);
    expect(host.textContent).toContain("Nothing asked yet.");
    for (const q of ["What is usual for a Metric?", "Where is a Metric heading?", "Will a Metric reach its Target?"]) expect(byText(host, q)).toBeDefined();
    expect(dialog()).toBeNull();
    expect(byText(host, "Work it out")!.disabled).toBe(true);
  });

  it("an example puts its Metrics on the canvas and fills the sentence, and runs nothing", async () => {
    listing = fromSample;
    await mount(true);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => { byText(host, "See an example")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(sentence()).toContain("for ");
    expect(host.querySelector('[role="region"][aria-label="Results"]')).toBeNull();
  });
});

describe("the sheets", () => {
  it("open from the sentence, and the question sheet opens from the start when the page says so", async () => {
    listing = fromSample;
    await mount(true, [first.id], first.id, [], true);
    expect(dialog()!.textContent).toContain("Choose a question");
    await act(async () => { dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(dialog()).toBeNull();
  });
});
