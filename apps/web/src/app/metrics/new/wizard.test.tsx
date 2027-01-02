// @vitest-environment happy-dom
// "New metric" in three steps (spec 0150; GLOSSARY: Metric, Rating, Submitter, Derived Metric): nothing is saved before
// step 3, Back keeps what was typed, and each way of getting the number posts only its own fields.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ createMetric: vi.fn(), createDerivedMetric: vi.fn(), createTotal: vi.fn(), createMetricToConnect: vi.fn(async () => ({ id: 7, partly: false })), createRatingAction: vi.fn(async () => ({ slug: "mood" })) }));
vi.mock("@/app/actions", () => ({ createMetric: actions.createMetric, createMetricToConnect: actions.createMetricToConnect, createDerivedMetric: actions.createDerivedMetric }));
vi.mock("../connect-actions", () => ({ connectData: vi.fn(async () => ({ connection: { id: 7, name: "Deals" } })) }));
vi.mock("../connect-step", () => ({ ConnectStep: ({ way }: { way: string }) => <p>Connect by {way}</p> }));
vi.mock("@/app/first-steps/dashboard-actions", () => ({ sendFirstNumber: vi.fn() }));
vi.mock("@/app/total-actions", () => ({ createTotal: actions.createTotal }));
vi.mock("./rating/actions", () => ({ createRatingAction: actions.createRatingAction }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/metrics/new" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/metrics-side-panel", () => ({ MetricsSidePanel: () => null }));
vi.mock("../name-field", () => ({ NameField: () => null }));
vi.mock("@/components/retention-form", () => ({ draftOf: () => ({}), settingOf: () => null, RetentionFields: () => null }));
vi.mock("./name-start", () => ({ NameStart: ({ defaultValue }: { defaultValue: string }) => <input id="new-name" name="name" required defaultValue={defaultValue} />, StartFrom: () => null }));
vi.mock("@/app/sources/spreadsheet/spreadsheet-screen", () => ({ SpreadsheetScreen: ({ draft }: { draft: { later: (made: null) => void } }) => <><p>Drop your spreadsheet here</p><button type="button" onClick={() => draft.later(null)}>Save without values</button></> }));

import { MetricWizard, type WizardInitial } from "./wizard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const choices = { viewer: "u1", members: [], groups: [], workflows: [], offerTargets: [], tags: [], dashboards: [], feeds: [], allowedRange: false, sources: [] } as never;

async function mount(initial: Partial<WizardInitial> = {}, name = "", more: Record<string, unknown> = {}) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => {
    root.render(
      <MetricWizard
        once="x" initial={{ rating: false, source: "someone", way: "formula", ...initial }}
        start={{ name, description: "", calculationNote: "", unit: "", unitPosition: "after", format: "number", decimals: 0, period: "month", polarity: "higher", targetMin: null, targetMax: null, fromCatalogId: null, duplicateOf: null }}
        data={{ people: [{ id: "u1", name: "Ada", role: "owner", color: "#000" }], submitters: ["u1"], viewer: "u1", feeds: [{ id: "f1", name: "n8n" }], mayCreateFeeds: true, templates: [], demo: false, askMe: { email: "ada@example.com", ways: ["email"], workflowId: "", workflows: [], ...more }, formulas: [], totals: [], yearStart: { month: 1, day: 1 } as never, today: "2026-12-31", choices, workflow: null, isCopy: false, hidden: false }}
        ratingsAvailable ownerName="Ada" money={{ unit: "€", unit_position: "after" }} numberStyle={"en" as never}
        catalog={[]} own={[]} packs={[]} fit={null} fromFile={false} moreOptions={null}
      />,
    );
  });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); vi.clearAllMocks(); });

const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label)!;
const press = (label: string) => act(async () => { button(label).click(); });
const type = async (selector: string, value: string) => act(async () => {
  const el = host.querySelector<HTMLInputElement>(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const shown = () => host.querySelector("h2")!.textContent;
const pick = (source: string) => act(async () => { host.querySelector<HTMLInputElement>(`input[value="${source}"]`)!.click(); });
// What a browser posts: happy-dom does not leave out the fields of a disabled fieldset as browsers do.
const form = () => {
  const f = new FormData();
  for (const el of host.querySelectorAll<HTMLInputElement>("form [name]"))
    if (!el.closest("fieldset[disabled]") && (!["radio", "checkbox"].includes(el.type) || el.checked)) f.append(el.name, el.value);
  return f;
};

describe("New metric in three steps", () => {
  it("stays on step 1 without a name, then keeps what was typed through the steps and back", async () => {
    await mount();
    await press("Next");
    expect(shown()).toContain("measure?");
    await type("#new-name", "Deals");
    await press("Next");
    await press("Next");
    expect(shown()).toBe("How do you get the value?");
    await press("Back");
    await press("Back");
    expect(host.querySelector<HTMLInputElement>("#new-name")!.value).toBe("Deals");
    expect(actions.createMetric).not.toHaveBeenCalled();
  });

  it("creates with the person as Submitter, posting no Feed", async () => {
    await mount({}, "Deals");
    await press("Next");
    await press("Next");
    await press("Save and send");
    const posted = actions.createMetric.mock.calls[0]![0] as FormData;
    expect(posted.get("name")).toBe("Deals");
    expect(posted.getAll("submitters")).toEqual(["u1"]);
    expect(posted.has("feeds")).toBe(false);
    expect(posted.has("formula")).toBe(false);
    expect(posted.has("ask_me")).toBe(false);
  });

  it("asks nothing of the person when Ask me now is unticked, and the button says Save", async () => {
    await mount({}, "Deals");
    await press("Next");
    await press("Next");
    expect(host.textContent).toContain("A request goes to you by email (your address: ada@example.com).");
    await act(async () => { host.querySelector<HTMLElement>('label input[type="checkbox"]')!.click(); });
    expect(host.textContent).toContain("This Metric has no Workflow");
    await press("Save");
    expect((actions.createMetric.mock.calls[0]![0] as FormData).get("ask_me")).toBe("0");
  });

  it("offers Ask me every month, ticked, and posts what the box says", async () => {
    const next = { day: "2027-02-01", hour: 8, way: "by email", problem: null, workflowId: null };
    await mount({}, "Deals", { every: { day: next, week: next, month: next, quarter: next, year: next } });
    await press("Next");
    await press("Next");
    expect(host.textContent).toContain("Ask me every month");
    expect(host.textContent).toContain("first request now, then on 1 February at 08:00 by email");
    expect(form().get("ask_every")).toBe("1");
    await act(async () => { host.querySelector<HTMLElement>('label input[type="checkbox"]')!.click(); });
    await press("Save");
    expect((actions.createMetric.mock.calls[0]![0] as FormData).get("ask_every")).toBe("0");
  });

  it("says Next for a spreadsheet file and Create and connect for a system, and posts the Feed only for a system", async () => {
    await mount({}, "Deals");
    await press("Next");
    await press("Next");
    await pick("spreadsheet");
    expect(button("Next")).toBeDefined();
    expect(button("Create and connect")).toBeUndefined();
    expect(form().getAll("submitters")).toEqual(["u1"]);
    await pick("system");
    expect(button("Create and connect")).toBeDefined();
    await act(async () => {
      const el = host.querySelector<HTMLSelectElement>("#new-feed")!;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, "f1");
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(form().get("feeds")).toBe("f1");
    // A fed Metric asks nobody: no "Ask me now", and no button that sends.
    expect(host.textContent).not.toContain("Ask me now");
    expect(button("Save and send")).toBeUndefined();
    await pick("someone");
    expect(form().has("feeds")).toBe(false);
  });

  it("offers a Rating only people, and creates it with its Scale", async () => {
    await mount({ rating: true }, "Mood");
    await press("Next");
    await press("Next");
    expect([...host.querySelectorAll('input[name="get_by"]')].map((i) => (i as HTMLInputElement).value)).toEqual(["someone"]);
    await press("Save and send");
    expect(actions.createRatingAction).toHaveBeenCalledWith(expect.objectContaining({ name: "Mood", period: "week", polarity: "higher", submitters: ["u1"], scalePreset: "1-5" }));
  });

  it("has the calculation preselected by a deep link, with nothing to calculate from disabling the button", async () => {
    await mount({ source: "calculated" }, "Margin");
    await press("Next");
    await press("Next");
    expect(button("Create metric").disabled).toBe(true);
    expect(form().has("submitters")).toBe(false);
  });

  it("saves nothing when a spreadsheet file is chosen: the file comes first", async () => {
    await mount({ source: "spreadsheet" }, "Deals");
    await press("Next");
    await press("Next");
    expect(host.textContent).toContain("Nobody is asked");
    await press("Next");
    expect(host.textContent).toContain("Drop your spreadsheet here");
    expect(actions.createMetricToConnect).not.toHaveBeenCalled();
    expect(actions.createMetric).not.toHaveBeenCalled();
    await press("Save without values");
    const posted = (actions.createMetricToConnect.mock.calls[0] as unknown as [FormData])[0];
    expect(posted.get("connect_way")).toBe("spreadsheet");
    expect(posted.getAll("sources")).toContain("web_form");
  });
});
