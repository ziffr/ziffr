// @vitest-environment happy-dom
// The New dashboard window (spec 0072; GLOSSARY: Dashboard, Dashboard Template, Pack): three ways with Empty first and
// chosen (templates where the opening button speaks of them), only the chosen way's content, the Pack way only for who may add a Pack, no question about Packs before it is
// chosen, and "Set it up" leading to that Pack's own set-up.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardTemplateSummary } from "@ziffr/core/dashboard-templates";

const calls = vi.hoisted(() => ({ offer: vi.fn(), draw: vi.fn(), empty: vi.fn(async () => 7), template: vi.fn(async () => ({ id: 8, leftOut: [] })), push: vi.fn(), may: vi.fn(async () => false), make: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }), usePathname: () => "/dashboards" }));
vi.mock("sonner", () => ({ toast: { error() {} } }));
vi.mock("@/app/canvas-actions", () => ({ createDashboardNamed: calls.empty }));
vi.mock("@/app/dashboard-template-actions", () => ({ createFromDashboardTemplate: calls.template }));
vi.mock("@/app/pack-actions", () => ({ offerDashboardPacks: calls.offer, drawMarketplacePacks: calls.draw }));
vi.mock("@/app/settings/starter-kits/marketplace-card", () => ({ PackCardPicture: () => null }));
vi.mock("@/app/picker-metric-actions", () => ({ mayMakeMetric: calls.may, makePickerMetric: calls.make, makeWidgetMetric: vi.fn() }));
vi.mock("./preview", () => ({ DashboardTemplatePreview: () => null }));
vi.mock("./template-browser", () => ({ WhenVisible: () => null }));
import { marketplaceSetUpPath, packSetUpPath } from "@/app/use-pack/paths";
import { PackOffers } from "./from-a-pack";
import { SlideOverProvider } from "./slide-over-host";
import { NewDashboardButton, NewDashboardDialog } from "./new-dashboard-dialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const templates = [{ id: "overview", name: "Overview", description: "", widgets: 1, owner_id: null, slots: [{ label: "The number", multiple: false }], tagFillable: [] }] as unknown as DashboardTemplateSummary[];
const listed = (n: number) => ({ id: `ziffr/pack-${n}`, version: "1.0.0", name: `Pack ${n}`, description: null, summary: `Summary ${n}`, author: null, newCreator: false, installed: false });
const drawing = (dashboard: boolean, needsOwner = false) => ({ line: null, dashboard, needsOwner, picture: null });

let host: HTMLElement; let root: Root;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const show = async ({ may = true, metrics = [{ id: 1, name: "Revenue" }] } = {}) => {
  await act(async () => { root.render(<PackOffers may={may}><SlideOverProvider><NewDashboardDialog open onOpenChange={() => {}} templates={templates} metrics={metrics} numberStyle={"1,234.5"} /></SlideOverProvider></PackOffers>); });
  await tick();
};
const box = () => document.querySelector<HTMLElement>("[data-slide-over]")!;
const text = () => box().textContent!;
const radios = (name: string) => [...box().querySelectorAll<HTMLInputElement>(`input[type=radio][name=${name}]`)];
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); await tick(); };
const choose = (way: string) => click(box().querySelector<HTMLInputElement>(`input[name=way][value=${way}]`)!);
const primary = () => box().querySelector<HTMLButtonElement>("button[type=submit]")!;
const nameField = () => box().querySelector<HTMLInputElement>("[data-slot=panel-footer] input");
async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nameField(), value);
    nameField()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.offer.mockResolvedValue({ from: "included", packs: [{ ...listed(1), drawing: drawing(true) }] });
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; vi.restoreAllMocks(); });

describe("the New dashboard window", () => {
  it("starts empty with the cursor in the name, shows nothing below the ways, and asks nothing about Packs", async () => {
    await show();
    expect(radios("way").map((r) => [r.value, r.checked])).toEqual([["empty", true], ["template", false], ["pack", false]]);
    expect(radios("template")).toHaveLength(0);
    expect(radios("pack")).toHaveLength(0);
    expect(document.activeElement).toBe(nameField());
    expect(primary().textContent).toBe("Create dashboard");
    expect(primary().disabled).toBe(true); // no name yet
    await type("Mine");
    await click(primary());
    expect(calls.empty).toHaveBeenCalledWith("Mine");
    expect(calls.push).toHaveBeenCalledWith("/dashboards/7");
    expect(calls.template).not.toHaveBeenCalled();
    expect(calls.offer).not.toHaveBeenCalled();
  });

  it.each([["template" as const, "template"], [undefined, "empty"]])("opened by a button that starts with %s, it has %s chosen", async (startWith, way) => {
    await act(async () => { root.render(<PackOffers may><SlideOverProvider><NewDashboardButton templates={templates} metrics={[{ id: 1, name: "Revenue" }]} numberStyle={"1,234.5"} startWith={startWith} label="Open" /></SlideOverProvider></PackOffers>); });
    await click(host.querySelector("button")!);
    expect(radios("way").find((r) => r.checked)!.value).toBe(way);
    expect(radios("template")).toHaveLength(way === "template" ? 1 : 0);
    expect(document.activeElement).toBe(way === "template" ? box().querySelectorAll("[role=radio]")[1] : nameField());
    expect(calls.offer).not.toHaveBeenCalled();
  });

  it("shows the templates once A template is chosen, and asks for one besides the name", async () => {
    await show();
    await choose("template");
    expect(radios("template")).toHaveLength(1);
    expect(radios("template")[0].checked).toBe(false);
    await type("Mine");
    expect(primary().disabled).toBe(true); // no template picked yet
    expect(calls.offer).not.toHaveBeenCalled();
  });

  it("lists Ziffr's own Packs once the Pack way is chosen, and leads to the picked one's set-up", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    await show();
    await choose("pack");
    expect(text()).toContain("Pack 1");
    expect(box().querySelector('a[href="/settings/starter-kits"]')!.textContent).toContain("All Starter Kits");
    expect(radios("template")).toHaveLength(0);
    expect(nameField()).toBeNull();
    expect(primary().textContent).toBe("Set it up");
    expect(primary().disabled).toBe(true);
    await click(radios("pack")[0]);
    await click(primary());
    expect(assign).toHaveBeenCalledWith(packSetUpPath("ziffr/pack-1"));
    await choose("empty");
    await choose("pack");
    expect(calls.offer).toHaveBeenCalledTimes(1);
    expect(calls.draw).not.toHaveBeenCalled();
  });

  it("offers Marketplace Packs that make a dashboard only, at most six", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    calls.offer.mockResolvedValue({ from: "marketplace", reachable: true, owner: true, packs: Array.from({ length: 12 }, (_, i) => listed(i)) });
    // Every second Pack makes a dashboard, and one cannot be drawn.
    calls.draw.mockImplementation(async (some: { packId: string }[]) => some.map((p) => { const n = Number(p.packId.split("-")[1]); return n === 2 ? null : drawing(n % 2 === 0); }));
    await show();
    await choose("pack");
    expect(radios("pack")).toHaveLength(5);
    expect(calls.draw).toHaveBeenCalledTimes(3);
    expect(text()).not.toContain("Pack 1S");
    expect(text()).not.toContain("Summary 2");
    await click(radios("pack")[0]);
    await click(primary());
    expect(assign).toHaveBeenCalledWith(marketplaceSetUpPath("ziffr/pack-0", "1.0.0"));
  });

  it("asks about no more Packs once six are found", async () => {
    calls.offer.mockResolvedValue({ from: "marketplace", reachable: true, owner: true, packs: Array.from({ length: 12 }, (_, i) => listed(i)) });
    calls.draw.mockImplementation(async (some: unknown[]) => some.map(() => drawing(true)));
    await show();
    await choose("pack");
    expect(radios("pack")).toHaveLength(6);
    expect(calls.draw).toHaveBeenCalledTimes(2);
  });

  it.each([[false, ["Pack 1", "Pack 2"]], [true, ["Pack 0", "Pack 1", "Pack 2"]]])("offers a Pack with Themes that is not installed to an Owner only (Owner: %s)", async (owner, names) => {
    // Pack 0 holds a Theme; so does Pack 2, which the Workspace has already.
    calls.offer.mockResolvedValue({ from: "marketplace", reachable: true, owner, packs: [listed(0), listed(1), { ...listed(2), installed: true }] });
    calls.draw.mockImplementation(async (some: { packId: string }[]) => some.map((p) => drawing(true, !p.packId.endsWith("-1"))));
    await show();
    await choose("pack");
    expect([...box().querySelectorAll("ul [data-slot=field-content] > [data-slot=field-label]")].map((e) => e.textContent)).toEqual(names);
  });

  it("says so where the Marketplace cannot be reached, keeps the other ways, and asks again next time", async () => {
    calls.offer.mockResolvedValue({ from: "marketplace", reachable: false, owner: true, packs: [] });
    await show();
    await choose("pack");
    expect(text()).toContain("The Marketplace cannot be reached just now. A template and Empty still work.");
    expect(box().querySelector('a[href="/settings/starter-kits"]')).not.toBeNull();
    await choose("template");
    expect(radios("template")).toHaveLength(1);
    await choose("pack");
    expect(calls.offer).toHaveBeenCalledTimes(2);
  });

  it("points someone who sees no Metrics from the templates to From a Starter Kit", async () => {
    await show({ metrics: [] });
    await choose("template");
    expect(text()).toContain("You see no Metrics yet to fill a template with. To start with ready-made ones, choose From a Starter Kit above.");
  });

  it("offers no Pack to someone who may not add one", async () => {
    await show({ may: false, metrics: [] });
    expect(radios("way").map((r) => [r.value, r.checked])).toEqual([["empty", true], ["template", false]]);
    expect(document.activeElement).toBe(nameField());
    await choose("template");
    expect(text()).toContain("You see no Metrics yet to fill a template with.");
    expect(text()).not.toContain("From a Starter Kit");
    expect(calls.offer).not.toHaveBeenCalled();
  });

  describe("New Metric in a Slot", () => {
    const byWords = (words: string) => [...box().querySelectorAll("button")].find((b) => b.textContent?.trim() === words)!;
    const newName = () => [...box().querySelectorAll("label")].find((l) => l.textContent === "Name of the new Metric")!.control as HTMLInputElement;
    const typeInto = async (el: HTMLInputElement, value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };

    it("makes a Metric with Enter, chooses it in the Slot, keeps the name and creates no dashboard yet", async () => {
      calls.may.mockResolvedValue(true);
      calls.make.mockResolvedValue({ id: 42, name: "Orders" });
      await show({ metrics: [] });
      await choose("template");
      expect(text()).toContain("Pick a template, then choose New Metric below it.");
      await click(radios("template")[0]);
      await typeInto(nameField()!, "Mine");
      expect(box().querySelector("select[aria-label='The number']")).toBeNull();
      await click(byWords("New Metric"));
      await typeInto(newName(), "Orders");
      await act(async () => { newName().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
      await tick();
      expect(calls.make).toHaveBeenCalledWith("Orders");
      expect(calls.template).not.toHaveBeenCalled();
      expect(box().querySelector<HTMLSelectElement>("select[aria-label='The number']")!.value).toBe("42");
      expect(nameField()!.value).toBe("Mine");
      await click(primary());
      expect(calls.template).toHaveBeenCalledWith("overview", "Mine", [[42]], expect.anything());
    });

    it("shows a refusal in its words and keeps the name field", async () => {
      calls.may.mockResolvedValue(true);
      calls.make.mockResolvedValue({ error: "This Workspace is full." });
      await show({ metrics: [] });
      await choose("template");
      await click(radios("template")[0]);
      await click(byWords("New Metric"));
      await typeInto(newName(), "Orders");
      await click(byWords("Create Metric"));
      expect(box().querySelector("[role=alert]")!.textContent).toBe("This Workspace is full.");
      expect(newName().value).toBe("Orders");
    });

    it("is not offered to someone who may not create Metrics", async () => {
      calls.may.mockResolvedValue(false);
      await show({ metrics: [] });
      await choose("template");
      await click(radios("template")[0]);
      expect(byWords("New Metric")).toBeUndefined();
    });
  });
});
