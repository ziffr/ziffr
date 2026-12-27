// @vitest-environment happy-dom
// Values from a Feed under a Metric's Who submits (GLOSSARY: Feed, Submitter): with no Feed left, who may makes one right
// here and it is added to the Metric; who may not is told who can; a closed Workspace says so; with Feeds left the picker stays.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ createFeed: vi.fn(async () => ({ ok: true, value: "feed-1" })), addFeedToMetric: vi.fn(async () => ({ ok: true })), removeFeedFromMetric: vi.fn(async () => ({ ok: true })), setFeedFigure: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/feed-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/connectors/send/templates-panel", () => ({ TemplatesPanel: (p: { defaultFeedId: string | null; currentMetricId: number; initialTemplate?: string }) => <div data-testid="templates">{`${p.currentMetricId}|${p.defaultFeedId}|${p.initialTemplate ?? ""}`}</div> }));
vi.mock("@/lib/action-error", () => ({ shown: (e: unknown) => String(e), unwrap: (r: unknown) => (r as { value?: unknown }).value ?? r }));
import { FeedControls, FeedFigure } from "./feed-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(node: React.ReactNode) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(node); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); vi.clearAllMocks(); });
const button = (words: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === words)!;
const metric = { id: 7, name: "Revenue", period: "monthly" };

describe("values from a Feed", () => {
  it("with no Feed left, offers Create a Feed to who may, and adds the new Feed to the Metric", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="may" />);
    expect(host.querySelector("select")).toBeNull();
    expect(host.textContent).toContain("no Feed left to add");
    await act(async () => { button("Create a Feed…").click(); });
    const input = document.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "HubSpot");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { button("Create and add").click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.createFeed).toHaveBeenCalledWith("HubSpot", undefined);
    expect(actions.addFeedToMetric).toHaveBeenCalledWith(7, "feed-1");
  });

  it("with a template chosen, does not say the key comes next under Connections", async () => {
    const template = { id: "google-sheets", label: "Google Sheets", group: "Spreadsheets and tables", reads: "Rows", needs: "A login", period: null, figures: [], rows: true, sheet: true, login: null };
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="may" offer={{ templates: [template], makeTemplates: [] }} />);
    await act(async () => { button("Create a Feed…").click(); });
    expect(document.body.textContent).toContain("Its key comes next");
    await act(async () => { document.querySelector<HTMLButtonElement>('[aria-label="Choose a template"]')!.click(); });
    await act(async () => { document.querySelector<HTMLButtonElement>('[data-template="google-sheets"]')!.click(); });
    expect(document.body.textContent).not.toContain("Its key comes next");
    expect(document.body.textContent).toContain("Its template comes next, and makes its key.");
  });

  it("with no Feed left, tells who may not whom to ask, with no control", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="ask" />);
    expect(host.textContent).toContain("Ask an Owner or Admin to make a Feed.");
    expect(host.querySelector("button")).toBeNull();
  });

  it("in a closed Workspace says a Feed cannot be made", async () => {
    await mount(<FeedControls metric={metric} choices={[]} taken={[]} make="closed" />);
    expect(host.textContent).toContain("A Feed cannot be made here");
    expect(host.querySelector("button")).toBeNull();
  });

  it("with Feeds left keeps the picker and adds Create a Feed beside it", async () => {
    await mount(<FeedControls metric={metric} choices={[{ id: "f1", name: "n8n" }]} taken={[]} make="may" />);
    expect(host.querySelector("select")?.disabled).toBe(false);
    expect(button("Add")).toBeTruthy();
    expect(button("Create a Feed…")).toBeTruthy();
  });
});

const typeInto = async (input: HTMLInputElement, text: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("the figure of a Feed", () => {
  it("shows what is set, saves a changed text and clears an emptied one, with a field a phone does not zoom into", async () => {
    await mount(<FeedFigure metricId={7} feedId="feed-1" name="CRM" figure="closed" canNarrow />);
    const input = document.querySelector<HTMLInputElement>("input")!;
    expect(input.value).toBe("closed");
    expect(input.className).toContain("text-base");
    expect(document.querySelector("label")!.textContent).toBe("Figure for CRM");
    expect(button("Save").disabled).toBe(true);
    await typeInto(input, "closed:owner=1234567");
    await act(async () => { button("Save").click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.setFeedFigure).toHaveBeenCalledWith(7, "feed-1", "closed:owner=1234567");
    await typeInto(input, "");
    await act(async () => { button("Save").click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.setFeedFigure).toHaveBeenLastCalledWith(7, "feed-1", "");
  });

  it("tells a person who is not an Admin that a figure for one person is the Admin's, and does not send it", async () => {
    await mount(<FeedFigure metricId={7} feedId="feed-1" name="CRM" figure={null} canNarrow={false} />);
    const input = document.querySelector<HTMLInputElement>("input")!;
    await typeInto(input, "closed");
    expect(button("Save").disabled).toBe(false);
    await typeInto(input, "closed:owner=1234567");
    expect(host.textContent).toContain("Only an Admin can choose a figure for one person.");
    expect(button("Save").disabled).toBe(true);
  });

  it("says what is allowed and does not send an odd text", async () => {
    await mount(<FeedFigure metricId={7} feedId="feed-1" name="CRM" figure={null} canNarrow />);
    const input = document.querySelector<HTMLInputElement>("input")!;
    await typeInto(input, "Closed; drop");
    expect(host.textContent).toContain("Small letters, digits and : = . _ - only");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(button("Save").disabled).toBe(true);
    expect(actions.setFeedFigure).not.toHaveBeenCalled();
  });
});

describe("the Templates button under Who submits", () => {
  const offer = { templates: [], makeTemplates: [] };
  const choices = [{ id: "f1", name: "n8n" }, { id: "f2", name: "HubSpot" }];
  const panel = () => host.querySelector('[data-testid="templates"]')?.textContent;

  it("opens the templates for this Metric with its Feed", async () => {
    await mount(<FeedControls metric={metric} choices={choices} taken={["f2"]} make="may" offer={offer} />);
    expect(panel()).toBeUndefined();
    await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Templates")!.click(); });
    expect(panel()).toBe("7|f2|");
  });

  it("opens at once on the template a new Metric was made with", async () => {
    await mount(<FeedControls metric={metric} choices={choices} taken={["f1"]} make="may" offer={{ ...offer, initial: { template: "google-sheets", feedId: "f1" } }} />);
    expect(panel()).toBe("7|f1|google-sheets");
  });

  it("is not there for who may not make a Feed", async () => {
    await mount(<FeedControls metric={metric} choices={choices} taken={["f1"]} make="ask" offer={offer} />);
    expect(host.textContent).not.toContain("Templates");
  });
});
