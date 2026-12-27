// @vitest-environment happy-dom
// "A Feed" under Who sends it on New metric (GLOSSARY: Submitter, Feed, Automation Template): what the form posts for an
// existing Feed, a new one and a template, and that a Member is offered no new Feed.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/metrics-side-panel", () => ({ MetricsSidePanel: () => null }));
vi.mock("@/components/template-select", () => ({
  TemplateSelect: ({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">No template</option><option value="google-sheets">Google Sheets</option></select>,
}));
import { WhoSendsIt } from "./who-sends-it";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(mayCreateFeeds: boolean, feeds = [{ id: "f1", name: "n8n" }]) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<form><WhoSendsIt people={[]} initial={[]} viewer="u1" feeds={feeds} mayCreateFeeds={mayCreateFeeds} templates={[{ id: "google-sheets" } as never]} /></form>); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); });
const type = async (selector: string, value: string) => act(async () => {
  const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const posted = () => Object.fromEntries(new FormData(host.querySelector("form")!).entries());

describe("A Feed on New metric", () => {
  it("posts a chosen Feed and its template", async () => {
    await mount(true);
    expect(host.querySelector("#new-feed-template")).toBeNull();
    await type("#new-feed", "f1");
    await type("#new-feed-template", "google-sheets");
    expect(posted()).toMatchObject({ feeds: "f1", template: "google-sheets" });
    expect(posted().new_feed).toBeUndefined();
  });

  it("posts the name of a new Feed, and no template until it has a name", async () => {
    await mount(true);
    await type("#new-feed", "new");
    expect(posted()).toEqual({});
    await type("#new-feed-name", " HubSpot ");
    await type("#new-feed-template", "google-sheets");
    expect(posted()).toMatchObject({ new_feed: "HubSpot", template: "google-sheets" });
    expect(posted().feeds).toBeUndefined();
  });

  it("offers a Member no new Feed and no template", async () => {
    await mount(false);
    expect(host.querySelector('option[value="new"]')).toBeNull();
    await type("#new-feed", "f1");
    expect(host.querySelector("#new-feed-template")).toBeNull();
  });

  it("with no Feed, says who can set one up", async () => {
    await mount(false, []);
    expect(host.textContent).toContain("An Owner or Admin must set one up.");
  });
});
