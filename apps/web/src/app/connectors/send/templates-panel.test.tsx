// @vitest-environment happy-dom
// The Templates panel (GLOSSARY: Feed): a download that cannot start says why, in plain words, and a first Metric is ticked.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadFeedTemplate, emailTemplateSteps } from "@/app/feed-template-actions";
import { downloadBlocker, periodBlocker, TemplatesPanel } from "./templates-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/app/feed-template-actions", () => ({ downloadFeedTemplate: vi.fn(), makeZapierBlocks: vi.fn(), emailTemplateSteps: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("downloadBlocker", () => {
  it("names what is missing", () => {
    expect(downloadBlocker({ ticked: 0, feed: "f", newName: "" })).toBe("Tick at least one Metric.");
    expect(downloadBlocker({ ticked: 201, feed: "f", newName: "" })).toBe("One download takes 200 Metrics: untick 1.");
    expect(downloadBlocker({ ticked: 1, feed: "", newName: "  " })).toBe("Name the new Feed.");
    expect(downloadBlocker({ ticked: 1, feed: "", newName: "HR" })).toBeNull();
    expect(downloadBlocker({ ticked: 1, feed: "f", newName: "" })).toBeNull();
  });
});

let host: HTMLElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const t = { id: "send-values", label: "Send values to a Feed", reads: "Nothing", needs: "Make", rows: false };
const plain = { period: null, figures: [], sheet: false, login: null };
const props = { open: true, onOpenChange: () => {}, feeds: [], templates: [{ ...t, ...plain, id: "x", label: "Google Sheets", group: "Spreadsheets and tables" }], makeTemplates: [t], currentMetricId: null, defaultFeedId: null, initialTemplate: "x" };
const draw = (metrics: { id: number; name: string; period: string }[]) => act(() => root.render(<TemplatesPanel {...props} metrics={metrics} />));
/** The panel is drawn in a portal, so look in the whole page. */
const button = (name: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name);

describe("TemplatesPanel", () => {
  it("ticks the first Metric and names the new Feed, so the download can start", () => {
    draw([{ id: 1, name: "Headcount", period: "month" }, { id: 2, name: "Churn", period: "month" }]);
    expect(document.body.querySelector('[role="checkbox"][aria-checked="true"]')).not.toBeNull();
    expect((button("Download Google Sheets") as HTMLButtonElement).disabled).toBe(false);
    expect((document.body.querySelector('[aria-label="Name of the new Feed"]') as HTMLInputElement).value).toBe("Headcount Feed");
  });

  it("starts on a new Feed, warns that a key covers a whole existing Feed, and unticks the key after a download", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.mocked(downloadFeedTemplate).mockResolvedValue({ fileName: "z.json", workflow: "{}", startSheet: null, feed: { id: "f2", name: "Headcount Feed" }, key: { secret: "zk_x", expiresOn: "2027-01-01" }, metrics: [], next: { steps: [], watch: [] } } as never);
    act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "HR", metricCount: 3 }]} metrics={[{ id: 1, name: "Headcount", period: "month" }]} />));
    const select = document.body.querySelector('select[aria-label="Feed"]') as HTMLSelectElement;
    expect(select.value).toBe("");
    const choose = (value: string) => act(() => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); });
    choose("f1");
    expect(document.body.textContent).toContain("all Metrics of this Feed (3 now)");
    choose("");
    await act(async () => { button("Download Google Sheets")!.click(); });
    expect(downloadFeedTemplate).toHaveBeenLastCalledWith(expect.objectContaining({ feedId: null, newFeedName: "Headcount Feed", makeKey: true }));
    expect(document.body.textContent).toContain("that second file has no key");
    await act(async () => { button("Download Google Sheets")!.click(); });
    expect(downloadFeedTemplate).toHaveBeenLastCalledWith(expect.objectContaining({ feedId: "f2", makeKey: false }));
  });

  it("does not tick a new key for a Feed that already has one, so a repeat download adds no second key", () => {
    act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "HR", metricCount: 1, hasKey: true }]} defaultFeedId="f1" metrics={[{ id: 1, name: "Headcount", period: "month" }]} />));
    expect(document.body.textContent).toContain("An existing key cannot be read back");
  });

  it("shows only the chosen template, picked in the side panel", () => {
    const two = [...props.templates, { ...props.templates[0]!, id: "y", label: "Excel" }];
    act(() => root.render(<TemplatesPanel {...props} templates={two} initialTemplate={undefined} metrics={[{ id: 1, name: "Headcount", period: "month" }]} />));
    expect(button("Download Google Sheets")).toBeFalsy();
    expect(button("Download Excel")).toBeFalsy();
    act(() => button("Choose a template")!.click());
    act(() => (document.body.querySelector('[data-template="y"]') as HTMLButtonElement).click());
    expect(button("Download Excel")).toBeTruthy();
    expect(button("Download Google Sheets")).toBeFalsy();
    act(() => button("Remove the template")!.click());
    expect(button("Download Excel")).toBeFalsy();
  });

  it("does not warn about a Feed that has only the ticked Metrics", () => {
    const draw = (knownFeed?: { id: string; metricIds: number[] }) => act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "HR" }]} defaultFeedId="f1" knownFeed={knownFeed} metrics={[{ id: 1, name: "Headcount", period: "month" }]} />));
    draw({ id: "f1", metricIds: [1] });
    expect(document.body.textContent).not.toContain("all Metrics of this Feed");
    act(() => root.unmount());
    root = createRoot(host);
    draw({ id: "f1", metricIds: [1, 2] });
    expect(document.body.textContent).toContain("all Metrics of this Feed");
  });

  it("offers Make as a second tool with its own file", () => {
    draw([{ id: 1, name: "Headcount", period: "month" }]);
    act(() => button("Make")!.click());
    expect(button("Download Send values to a Feed")).toBeTruthy();
    expect(button("Download Google Sheets")).toBeFalsy();
  });

  it("with no Metric says so and links to create one", () => {
    draw([]);
    expect(document.body.textContent).toContain("You have no Metric yet");
    expect([...document.body.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/metrics/new")).toBe(true);
  });

  it("after a download shows the next steps with the person's own values, a link to make the Feed Key, and emails them on request", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.mocked(downloadFeedTemplate).mockResolvedValue({ fileName: "ziffr-x.json", workflow: "{}", startSheet: null, feed: { id: "f1", name: "HR sheet" }, key: null, metrics: [{ slug: "headcount", name: "Headcount" }],
      next: { steps: [{ text: "Open **Connections** and make a Feed Key.", link: "feeds" }, { text: "Your address is `https://ziffr.example.org`." }], watch: ["The run ends green."] } } as never);
    vi.mocked(emailTemplateSteps).mockResolvedValue({ sent: true } as never);
    act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "HR sheet" }]} defaultFeedId="f1" metrics={[{ id: 7, name: "Headcount", period: "month" }]} />));
    await act(async () => { button("Download Google Sheets")!.click(); });
    const text = document.body.textContent ?? "";
    expect(text).toContain("Next steps");
    expect(text).toContain("https://ziffr.example.org");
    expect(text).toContain("The run ends green.");
    // The steps sit under the Download buttons, not above them, so they are on screen after a download (#3576).
    expect(text.indexOf("Next steps")).toBeGreaterThan(text.indexOf("Download"));
    const link = [...document.body.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/connectors/coming-in/feeds");
    expect(link).toBeTruthy();
    expect(emailTemplateSteps).not.toHaveBeenCalled(); // nothing is mailed by a download
    await act(async () => { button("Email me these steps")!.click(); });
    expect(emailTemplateSteps).toHaveBeenCalledWith({ tool: "n8n", template: "x", metrics: [7], feedId: "f1", keyInFile: false });
    expect(button("Sent to your email")).toBeTruthy();
    expect((button("Sent to your email") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("TemplatesPanel and a template's own period and figures", () => {
  const forecast = { ...t, ...plain, id: "forecast", label: "CRM forecast", group: "CRM", period: "month" as const };

  it("shows a template that needs another period as not offered, with the reason", () => {
    act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "CRM" }]} defaultFeedId="f1" templates={[forecast]} initialTemplate="forecast" metrics={[{ id: 1, name: "Pipeline", period: "week" }]} />));
    expect((button("Download CRM forecast") as HTMLButtonElement).disabled).toBe(true);
    expect(document.body.textContent).toContain(periodBlocker(forecast as never, [{ id: 1, name: "Pipeline", period: "week" }])!);
  });

  it("offers it for a Metric of its period, with a new Feed Key ticked", () => {
    act(() => root.render(<TemplatesPanel {...props} feeds={[{ id: "f1", name: "CRM" }]} defaultFeedId="f1" templates={[forecast]} initialTemplate="forecast" metrics={[{ id: 1, name: "Pipeline", period: "month" }]} />));
    expect((button("Download CRM forecast") as HTMLButtonElement).disabled).toBe(false);
    expect(document.body.textContent).toContain("can send values");
  });
});
