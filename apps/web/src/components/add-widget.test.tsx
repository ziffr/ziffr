// @vitest-environment happy-dom
// A dashboard's Add widget panel (#1338): it offers the Note Widget, every style, the Metrics, saved widgets and templates, and
// no free layout; + asks nothing for a style of one Metric; beside the dashboard a card is dragged, in the Slide-over it is tapped; and
// Escape closes it. Server actions and the drawings are replaced.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { Widget, WidgetTemplate } from "@ziffr/core/types";

const { deleteSavedWidget } = vi.hoisted(() => ({ deleteSavedWidget: vi.fn<(id: number) => Promise<undefined>>(async () => undefined) }));
vi.mock("@/app/canvas-actions", () => ({ deleteSavedWidget, offeredPick: async () => null }));
vi.mock("@/app/metric-about-actions", () => ({ metricAboutAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/dashboards/1" }));
// The drawings are tested in preview.test.tsx; the template menu imports server actions.
vi.mock("./preview", () => ({ Preview: () => <div data-testid="preview" />, TemplatePreview: () => <div data-testid="sample" /> }));
vi.mock("./template-menu", () => ({ TemplateMenu: () => null }));
vi.mock("./template-browser", () => ({ WhenVisible: ({ children }: { children: () => React.ReactNode }) => <div>{children()}</div> }));
import { AddWidget } from "./add-widget";
import { SlideOverProvider } from "./slide-over-host";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sample = sampleCanvasData("sara", "1,234.5");
const template = { id: 7, kind: "widget", name: "Revenue card", description: "One number to watch.", owner_id: "sara", view: "number", w: 3, h: 4, slots: [{ label: "The number", multiple: false }], body: { metricSlots: [0], settings: {} } } as unknown as WidgetTemplate;
const data = { ...sample, templates: [template] };
const metric = data.metrics.find((m) => m.period === "month" && !Object.keys(data.breakdowns[m.id] ?? {}).length)!;
const saved = [{ id: 31, template: "number", metric_ids: [metric.id], settings: {}, title: "My kept number", w: 3, h: 4 }, { id: 32, template: "canvas", metric_ids: [], settings: {}, title: "My kept layout", w: 8, h: 10 }] as unknown as Widget[];

let host: HTMLElement; let root: Root;
const onAdd = vi.fn(); const onClose = vi.fn(); const onPick = vi.fn(); const onDrag = vi.fn();
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
async function mount(docked: boolean) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => {
    root.render(<SlideOverProvider><AddWidget docked={docked} onClose={onClose} data={data} saved={saved} metricId={metric.id} onPick={onPick} onAdd={onAdd} onDrag={docked ? onDrag : undefined} /></SlideOverProvider>);
  });
  await tick();
}
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; vi.clearAllMocks(); });

/** Unfolds a section by its title, if it is folded. */
const heads = () => [...document.querySelectorAll<HTMLButtonElement>("section > h3 > button")];
const unfold = async (title: string) => {
  const head = heads().find((b) => b.textContent!.startsWith(title))!;
  if (head.getAttribute("aria-expanded") === "false") await act(async () => { head.click(); });
};
const unfoldAll = async () => { for (const t of ["Your words", "Views", "Analyses", "Findings", "Metrics", "The team’s templates"]) await unfold(t); };
const button = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
const card = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
const type = (value: string) => act(async () => {
  const input = document.querySelector<HTMLInputElement>("[aria-label='Search what you can add']")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("Add widget beside the dashboard", () => {
  it("shows the picked Metric, every section with My widgets first and open, the rest folded, and takes the focus", async () => {
    await mount(true);
    const panel = document.querySelector<HTMLElement>("aside[aria-label='Add widget']")!;
    expect(document.activeElement).toBe(panel);
    expect(panel.querySelector("select")!.value).toBe(String(metric.id));
    expect([...panel.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).toEqual(["My widgets", "Your words", "Views", "Analyses", "Findings", "Metrics", "The team’s templates"]);
    expect(heads().map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "false", "false", "false", "false", "false", "false"]);
    expect(card("w31")).not.toBeNull();
    expect(card("bbars")).toBeNull();
  });

  it("folds and unfolds a section with its header, which says how much is inside", async () => {
    await mount(true);
    const views = heads().find((b) => b.textContent!.startsWith("Views"))!;
    expect(views.textContent).toMatch(/\d+$/);
    await act(async () => { views.click(); });
    expect(views.getAttribute("aria-expanded")).toBe("true");
    expect(card("bbars")).not.toBeNull();
    await act(async () => { views.click(); });
    expect(card("bbars")).toBeNull();
  });

  it("opens the Views first when nothing is saved yet", async () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<SlideOverProvider><AddWidget docked onClose={onClose} data={data} saved={[]} metricId={metric.id} onPick={onPick} onAdd={onAdd} onDrag={onDrag} /></SlideOverProvider>); });
    await tick();
    expect(heads().filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.textContent)).toEqual([expect.stringMatching(/^Views/)]);
  });

  it("sets the Metric the cards are drawn with from a chip, as the Show list does", async () => {
    await mount(true);
    const chips = [...document.querySelectorAll<HTMLButtonElement>("[aria-label='Show with a recent Metric'] button")];
    expect(chips.length).toBeGreaterThan(1);
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    await act(async () => { chips[1].click(); });
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(chips[1].getAttribute("aria-pressed")).toBe("true");
    expect(chips[0].getAttribute("aria-pressed")).toBe("false");
    expect(Number(document.querySelector("select")!.value)).toBe(onPick.mock.calls[0][0]);
  });

  it("adds a note widget with no question and no Metric", async () => {
    await mount(true);
    await unfold("Your words");
    await act(async () => { button("Add Note widget").click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "spec", template: "note", metricIds: [] }, [metric.id]);
  });

  it("offers no free layout, new or saved", async () => {
    await mount(true);
    await unfoldAll();
    expect([...document.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).not.toContain("Layout");
    expect(card("bcanvas")).toBeNull();
    expect(card("w32")).toBeNull();
    expect(card("w31")).not.toBeNull();
  });

  it("adds a style for one Metric with it and no question; one of several Metrics asks for its Slots, starting from it", async () => {
    await mount(true);
    await unfoldAll();
    await act(async () => { button("Add Line chart").click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "spec", template: "line", metricIds: [metric.id] }, [metric.id]);
    await act(async () => { button("Add Correlation").click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "spec", template: "correlation", metricIds: [] }, [metric.id]);
    expect(onAdd).toHaveBeenCalledTimes(2);
  });

  it("adds a Metric, a saved widget and a team template", async () => {
    await mount(true);
    await unfoldAll();
    await act(async () => { button(`Add ${metric.name}`).click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "metric", id: metric.id }, [metric.id]);
    await act(async () => { button("Add My kept number").click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "widget", id: 31 }, [metric.id]);
    await act(async () => { button("Add Revenue card").click(); });
    expect(onAdd).toHaveBeenLastCalledWith({ type: "template", id: 7 }, [metric.id]);
  });

  it("carries a card to the dashboard, and a click on the card itself adds nothing", async () => {
    await mount(true);
    await unfold("Views");
    const bars = card("bbars");
    expect(bars.getAttribute("draggable")).toBe("true");
    const set = vi.fn();
    await act(async () => {
      const e = new Event("dragstart", { bubbles: true });
      Object.defineProperty(e, "dataTransfer", { value: { setData: set } });
      bars.dispatchEvent(e);
    });
    expect(onDrag).toHaveBeenLastCalledWith([metric.id]);
    expect(JSON.parse(set.mock.calls[0][1])).toEqual({ type: "spec", template: "bars", metricIds: [metric.id] });
    await act(async () => { bars.dispatchEvent(new Event("dragend", { bubbles: true })); });
    expect(onDrag).toHaveBeenLastCalledWith(null);
    await act(async () => { bars.click(); });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("searches everything it offers, opens only the sections with a match and marks it, and says when nothing matches", async () => {
    await mount(true);
    await type("kept");
    expect([...document.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).toEqual(["My widgets"]);
    expect(heads()[0].getAttribute("aria-expanded")).toBe("true");
    expect(heads()[0].textContent).toContain("1 of 1");
    expect(card("w31").querySelector("mark")!.textContent).toBe("kept");
    await type("line");
    expect(heads().every((b) => b.getAttribute("aria-expanded") === "true")).toBe(true);
    expect(card("bline")).not.toBeNull();
    await type("");
    expect(heads().filter((b) => b.getAttribute("aria-expanded") === "true")).toHaveLength(1);
    await type("zzzz");
    expect(document.querySelectorAll("section")).toHaveLength(0);
    expect(document.querySelector("[role=status]")!.textContent).toBe("Nothing matches.");
  });

  it("takes a deleted saved widget away", async () => {
    await mount(true);
    await act(async () => { button("Delete My kept number").click(); }); await tick();
    expect(deleteSavedWidget).toHaveBeenCalledWith(31);
    expect(card("w31")).toBeNull();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("closes with its button and with Escape", async () => {
    await mount(true);
    await act(async () => { button("Close Add widget").click(); });
    await act(async () => { document.querySelector("select")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("Add widget in the Slide-over (a narrow screen)", () => {
  it("adds a card by tapping it, once, and nothing is dragged", async () => {
    await mount(false);
    await unfold("Views");
    expect(document.querySelector("[data-slide-over]")!.textContent).toContain("Tap a card to add it to the dashboard.");
    const bars = card("bbars");
    expect(bars.getAttribute("draggable")).toBeNull();
    await act(async () => { bars.click(); });
    expect(onAdd).toHaveBeenCalledTimes(1);
    await act(async () => { button("Add Bars per period").click(); });
    expect(onAdd).toHaveBeenCalledTimes(2);
  });

  it("shows the Goals widgets as cards with a picture, on a plan with Goals", async () => {
    const rating = { ...data.metrics[0], id: 9001, name: "Delivery", kind: "rating" } as (typeof data.metrics)[number];
    const withGoals = { ...data, metrics: [...data.metrics, rating], plan: { analysesPaid: true, recipes: true, goals: true } };
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => { root.render(<SlideOverProvider><AddWidget docked={false} onClose={onClose} data={withGoals} saved={saved} metricId={metric.id} onPick={onPick} onAdd={onAdd} /></SlideOverProvider>); });
    await tick(); await unfold("Goals");
    for (const id of ["goals-overview-all", "goals-below-target-all", "goals-changes-all", "goals-check-ins-all", "goals-heatmap-week"]) {
      expect(card(id), id).not.toBeNull();
      expect(card(id).querySelector("[aria-hidden]"), id).not.toBeNull();
    }
    expect(button("Add Goals overview, all my Ratings").disabled).toBe(false);
    expect(button("Add Goals overview, the ticked Ratings").disabled).toBe(true);
  });
});
