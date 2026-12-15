// @vitest-environment happy-dom
// The Analyze screen (#827, #988, #3175). Outside the demo the server keeps the canvas; in the demo its database refuses every write, so the
// canvas must take the Metric without asking the server, or nothing ever lands. The sentence at the foot shows the Metrics on it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "./picker.fixtures";
import { pickInto, type Answers } from "./picker-ask";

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
import { metricsText } from "./sentence-bar";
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


const part = (label: string) => host.querySelector<HTMLButtonElement>(`[data-sentence] button[aria-label^="${label}"]`)!;
const entryOf = (id: string, ids: number[]) => fromSample(ids).groups.flatMap((g) => g.entries).find((e) => e.id === id)!;

describe("Metrics picked in the Choose a Metric sheet (#3178)", () => {
  const [a, b, c] = data.metrics;
  it("a Metric picked with + shows in the sentence, and a single Slot takes the next one in its place", async () => {
    listing = fromSample;
    await mount(true);
    await act(async () => { metricPart().click(); });
    await act(async () => { addButton(a.name).click(); });
    expect(sentence()).toBe(`Show me what is usual for ${a.name}`);
    await act(async () => { addButton(b.name).click(); });
    expect(sentence()).toBe(`Show me what is usual for ${b.name}`);
    // The one that was replaced is still on the canvas, so the sheet can say so; the one in the question says "Added".
    expect(document.body.querySelector(`button[aria-label="Add ${a.name}"]`)).not.toBeNull();
    expect(document.body.querySelector(`button[aria-label="${b.name} is on the canvas"]`)).not.toBeNull();
  });

  it("a Metric can be taken out of the question again", async () => {
    listing = fromSample;
    await mount(true, [a.id, b.id], a.id);
    await act(async () => { metricPart().click(); });
    await act(async () => { document.body.querySelector<HTMLButtonElement>(`button[aria-label="Take ${a.name} out of the question"]`)!.click(); });
    expect(sentence()).toContain("choose a Metric");
  });

  it("a Slot that takes several takes each pick and says how many", async () => {
    const ids = [a.id, b.id, c.id];
    expect(metricsText([])).toBe("choose a Metric");
    expect(metricsText(["Cost", "Revenue"])).toBe("Cost and Revenue");
    expect(metricsText(["Cost", "Revenue", "Sales", "Tax"])).toBe("Cost +3");
    const matrix = entryOf("matrix", ids);
    let answers = { slots: { metrics: [] as number[] }, settings: {} };
    for (const id of ids) answers = pickInto(matrix, answers, id);
    expect(answers.slots.metrics).toEqual(ids);
    expect(pickInto(matrix, answers, a.id)).toBe(answers);
  });

  it("two Slots: the first goes to the first Slot, the next to the Slot that takes several, then the last single one is replaced", () => {
    const ids = data.metrics.slice(0, 4).map((m) => m.id);
    const moves = entryOf("moves", ids);
    let answers: Answers = { slots: { metric: [], drivers: [] }, settings: {} };
    answers = pickInto(moves, answers, ids[0]);
    answers = pickInto(moves, answers, ids[1]);
    answers = pickInto(moves, answers, ids[2]);
    expect(answers.slots).toEqual({ metric: [ids[0]], drivers: [ids[1], ids[2]] });
    const lag = entryOf("lag", ids);
    let two: Answers = { slots: { first: [], second: [] }, settings: {} };
    for (const id of ids.slice(0, 3)) two = pickInto(lag, two, id);
    expect(two.slots).toEqual({ first: [ids[0]], second: [ids[2]] });
  });

  it("a pick stays when the list is read again for the new canvas, and drops out when the server refuses it", async () => {
    listing = fromSample;
    await mount(false);
    await act(async () => { metricPart().click(); });
    await act(async () => { addButton(a.name).click(); });
    expect(add).toHaveBeenCalledWith([a.id]);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(sentence()).not.toContain(a.name);
  });
});

describe("coming from a Metric (#3179)", () => {
  const [a, b] = data.metrics;
  it("names the Metric in the sentence at once, before the list has been read", async () => {
    listing = fromSample;
    listed.mockImplementationOnce(() => new Promise(() => {}));
    await mount(false, [a.id, b.id], b.id, [], false);
    expect(sentence()).toContain(b.name);
  });
  it("starts the question on that Metric, not on the one that was first on the canvas", async () => {
    listing = (ids) => fromSample([b.id, ...ids.filter((i) => i !== b.id)]);
    await mount(false, [a.id, b.id], b.id);
    expect(listed.mock.calls.at(-1)).toEqual([[a.id, b.id], b.id]);
    expect(sentence()).toBe(`Show me what is usual for ${b.name}`);
  });
});
