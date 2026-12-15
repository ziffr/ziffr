// @vitest-environment happy-dom
// Adding a Metric to the Analysis Canvas (#827). Outside the demo the server keeps the canvas; in the demo its
// database refuses every write, so the canvas must take the Metric without asking the server, or nothing ever lands.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "../picker.fixtures";

const refused = { error: "The demo is read-only." };
const add = vi.fn(async (ids: number[]) => { void ids; return refused; });
const set = vi.fn(async (ids: number[]) => { void ids; return refused; });
const remove = vi.fn(async (id: number) => { void id; return refused; });
const shownError = vi.fn();
const explain = vi.fn(async (id: number) => { void id; return {}; });
// What the picker answers: nothing by default (no Method fits), or the list the registry gives for the Metrics asked about.
let listing: (ids: number[]) => PickerList = () => ({ canvas: [], groups: [] });
const listed = vi.fn(async (ids: number[], mark?: number | null) => { void mark; return listing(ids); });
vi.mock("@/app/picker-actions", () => ({ pickerList: (ids: number[], mark?: number | null) => listed(ids, mark), pickerRun: async () => ({ ok: false, message: "" }) }));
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
async function mount(demo: boolean, onCanvas: number[] = [], explained: number | null = null, offeredIds: number[] = []) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<SlideOverProvider><AnalyzeScreen data={data} onCanvas={onCanvas} explained={explained} demo={demo} offeredIds={offeredIds} /></SlideOverProvider>); });
}
const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const opener = (kind: "metrics" | "methods") => host.querySelector<HTMLButtonElement>(`[data-canvas] button[data-opens="${kind}"]`)!;
const addPanel = () => act(async () => { opener("metrics").click(); });
const onCanvas = () => [...host.querySelectorAll("button[aria-label^='Take ']")].map((b) => b.getAttribute("aria-label")!.replace(/^Take | off the canvas$/g, ""));
afterEach(() => { act(() => root.unmount()); host.remove(); add.mockClear(); set.mockClear(); remove.mockClear(); shownError.mockClear(); });

describe("adding a Metric to the Analysis Canvas", () => {
  it("in the demo, + puts it on the canvas without asking the server", async () => {
    await mount(true);
    await addPanel();
    await act(async () => { button(`Add ${first.name}`).click(); });
    expect(onCanvas()).toEqual([first.name]);
    expect(add).not.toHaveBeenCalled();
    expect(shownError).not.toHaveBeenCalled();
  });

  it("in the demo, a drop from the Pool lands too, once, and the × takes it off again", async () => {
    await mount(true);
    const canvas = host.querySelector<HTMLElement>("[data-canvas]")!;
    const dropped = () => {
      const e = new Event("drop", { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
      e.dataTransfer = { getData: () => JSON.stringify({ type: "metric", id: first.id }) };
      return e;
    };
    await act(async () => { canvas.dispatchEvent(dropped()); });
    await act(async () => { canvas.dispatchEvent(dropped()); });
    expect(onCanvas()).toEqual([first.name]);
    await act(async () => { button(`Take ${first.name} off the canvas`).click(); });
    expect(onCanvas()).toEqual([]);
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("outside the demo, + asks the server, which keeps the canvas, and says why when it refuses", async () => {
    await mount(false);
    await addPanel();
    await act(async () => { button(`Add ${first.name}`).click(); });
    expect(add).toHaveBeenCalledWith([first.id]);
    expect(shownError).toHaveBeenCalledWith(refused.error);
    // What is drawn is what the server sends: nothing, until the page comes back with the Metric on it.
    expect(onCanvas()).toEqual([]);
  });

  it("draws each pick at once, so the next one does not wait for the server (#2838)", async () => {
    const [a, b] = data.metrics;
    const answers: (() => void)[] = [];
    add.mockImplementation(() => new Promise((done) => answers.push(() => done(refused))));
    await mount(false);
    await addPanel();
    await act(async () => { button(`Add ${a.name}`).click(); });
    expect(onCanvas()).toEqual([a.name]);
    await act(async () => { button(`Add ${b.name}`).click(); });
    expect(onCanvas()).toEqual([a.name, b.name]);
    // Refused: what is drawn goes back to what the server holds.
    await act(async () => { while (answers.length) answers.shift()!(); });
    await act(async () => { while (answers.length) answers.shift()!(); });
    expect(onCanvas()).toEqual([]);
    add.mockImplementation(async (ids: number[]) => { void ids; return refused; });
  });
});

// The Metric to explain (#988): its own mark, shown in words, never the order of the Metrics.
describe("the Metric to explain", () => {
  const [a, b, c] = data.metrics;
  const role = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label$="${name} the one to explain"], button[aria-label="${name} is the one to explain"]`)!;
  const pressed = () => [...host.querySelectorAll("button[aria-pressed='true'][aria-label$='is the one to explain']")].map((x) => x.getAttribute("aria-label")!.replace(" is the one to explain", ""));
  // The picker is asked for the list with the Metric to explain, which starts its Slots.
  const askedWith = async () => { await act(async () => { [...host.querySelectorAll("button")].find((x) => x.textContent?.includes("Pick a question"))!.click(); }); return listed.mock.calls.at(-1)![1]; };

  it("is the first Metric when none is marked, and the marked one wherever it stands, in words", async () => {
    await mount(false, [a.id, b.id, c.id]);
    expect(pressed()).toEqual([a.name]);
    expect(role(b.name).getAttribute("aria-pressed")).toBe("false");
    expect(role(b.name).getAttribute("aria-label")).toBe(`Make ${b.name} the one to explain`);
    expect(await askedWith()).toBe(a.id);
  });

  it("follows the mark, not the order, and the picker is asked with it", async () => {
    await mount(false, [a.id, b.id, c.id], b.id);
    expect(pressed()).toEqual([b.name]);
    expect(await askedWith()).toBe(b.id);
    expect(host.textContent).toContain("Compared with");
  });

  it("asks the picker about an offered Metric on the canvas too, once, and never draws it on the board", async () => {
    await mount(false, [a.id], null, [987654, a.id]);
    await act(async () => { [...host.querySelectorAll("button")].find((x) => x.textContent?.includes("Pick a question"))!.click(); });
    expect(listed.mock.calls.at(-1)![0]).toEqual([a.id, 987654]);
    expect(onCanvas()).toEqual([a.name]);
  });

  it("is asked of the server when another is chosen, and in the demo is kept on the page with nothing deleted", async () => {
    await mount(false, [a.id, b.id, c.id]);
    await act(async () => { role(c.name).click(); });
    expect(explain).toHaveBeenCalledWith(c.id);
    expect(onCanvas()).toEqual([a.name, b.name, c.name]);
    act(() => root.unmount()); host.remove();
    await mount(true, [a.id, b.id, c.id]);
    await act(async () => { role(b.name).click(); });
    expect(pressed()).toEqual([b.name]);
    expect(onCanvas()).toEqual([a.name, b.name, c.name]);
    expect(explain).toHaveBeenCalledTimes(1);
  });

  it("moves to the next Metric when the marked one is taken off, and is the only Metric when one is left", async () => {
    await mount(true, [a.id, b.id, c.id], b.id);
    await act(async () => { button(`Take ${b.name} off the canvas`).click(); });
    expect(pressed()).toEqual([c.name]);
    await act(async () => { button(`Take ${c.name} off the canvas`).click(); });
    expect(host.textContent).toContain("The one to explain");
    expect(pressed()).toEqual([]);
  });
});

const choose = () => host.querySelector<HTMLButtonElement>('[data-canvas] button[data-opens="methods"]');
const dialog = () => document.querySelector<HTMLElement>("[data-slide-over]");
const beside = () => host.querySelector<HTMLElement>("#canvas-panel");
const byText = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent?.trim() === text);
// The focus goes back once the panel has gone, a moment later.
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const wide = window.matchMedia;
const narrow = () => { window.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList; };
afterEach(() => { listing = () => ({ canvas: [], groups: [] }); listed.mockClear(); window.matchMedia = wide; });
const fromSample = (ids: number[]) => listFor(ids.map((id) => fact(id, data.metrics.find((m) => m.id === id)!.name)));

describe("the empty canvas", () => {
  it("shows the three numbered steps and one button, and no panel", async () => {
    await mount(true);
    const steps = [...host.querySelectorAll("ol[aria-label='How it works'] li")].map((li) => li.textContent);
    expect(steps).toEqual(["1Add a Metric.", "2Pick a question.", "3Read the answer."]);
    expect([...host.querySelectorAll("[data-canvas] button")].map((b) => b.textContent?.trim())).toEqual(["Add a Metric"]);
    expect(beside()).toBeNull();
    expect(dialog()).toBeNull();
    expect(host.querySelector("aside[aria-label='Pool']")).toBeNull();
  });

  it("offers an example when one fits, which puts its Metrics on the canvas and opens its question", async () => {
    listing = fromSample;
    await mount(true);
    await settle();
    await act(async () => { byText(host, "See an example")!.click(); });
    await settle();
    expect(onCanvas().length).toBeGreaterThan(1);
    expect(beside()!.getAttribute("aria-label")).toBe("Pick a question");
    expect(beside()!.querySelector("[aria-expanded='true']")).not.toBeNull();
  });
});

describe("Add a Metric, beside the canvas on a wide screen", () => {
  const [a, b] = data.metrics;

  it("stays open while several are added, marks them, and covers nothing", async () => {
    await mount(true);
    await addPanel();
    expect(dialog()).toBeNull();
    expect(byText(beside()!, "Pick a question")).toBeUndefined();
    expect(beside()!.querySelector("li[draggable='true']")).not.toBeNull();
    await act(async () => { button(`Add ${a.name}`).click(); });
    await act(async () => { button(`Add ${b.name}`).click(); });
    expect(onCanvas()).toEqual([a.name, b.name]);
    expect(button(`${a.name} is on the canvas`).textContent).toContain("Added");
    expect(button(`Add ${a.name}`)).toBeNull();
  });

  it("switches to the questions from its foot, and Escape gives the focus back to the button", async () => {
    listing = fromSample;
    await mount(true, [a.id]);
    opener("metrics").focus();
    await addPanel();
    expect(document.activeElement).toBe(beside());
    await act(async () => { byText(beside()!, "Pick a question")!.click(); });
    expect(beside()!.getAttribute("aria-label")).toBe("Pick a question");
    await act(async () => { beside()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await settle();
    expect(beside()).toBeNull();
    expect(document.activeElement).toBe(choose());
  });
});

describe("Add a Metric on a narrow screen", () => {
  const [a, b] = data.metrics;

  it("is one Slide-over: a row is tapped, it is marked, and the foot switches to the questions", async () => {
    narrow();
    listing = fromSample;
    await mount(true);
    await addPanel();
    expect(beside()).toBeNull();
    expect(dialog()!.querySelector("li[draggable='true']")).toBeNull();
    const row = (name: string) => [...dialog()!.querySelectorAll("li")].find((li) => li.textContent?.includes(name))!;
    await act(async () => { row(a.name).click(); });
    await act(async () => { row(b.name).click(); });
    expect(onCanvas()).toEqual([a.name, b.name]);
    expect(dialog()!.querySelector(`button[aria-label="${a.name} is on the canvas"]`)).not.toBeNull();
    await act(async () => { byText(dialog()!, "Pick a question")!.click(); });
    await settle();
    expect(document.querySelectorAll("[data-slide-over]")).toHaveLength(1);
    expect(dialog()!.textContent).toContain("Where is it heading?".replace("it", a.name));
    expect([...dialog()!.querySelectorAll("button")].some((x) => x.textContent?.trim() === "Back")).toBe(false);
    await act(async () => { dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await settle();
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(choose());
  });
});

describe("Pick a question", () => {
  it("is on the canvas once a Metric is there, and opens the list only when asked", async () => {
    listing = fromSample;
    await mount(true, [first.id]);
    expect(beside()).toBeNull();
    await act(async () => { choose()!.click(); });
    expect(beside()!.textContent).toContain("Pick a question");
    expect(beside()!.textContent).toContain("Where is it heading?".replace("it", first.name));
    expect(choose()!.getAttribute("aria-expanded")).toBe("true");
  });

  it("opens from the start when the page says so (from a Metric page)", async () => {
    listing = fromSample;
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<SlideOverProvider><AnalyzeScreen data={data} onCanvas={[first.id]} explained={first.id} open demo={false} /></SlideOverProvider>); });
    expect(beside()).not.toBeNull();
    expect(listed.mock.calls.at(-1)![1]).toBe(first.id);
  });
});
