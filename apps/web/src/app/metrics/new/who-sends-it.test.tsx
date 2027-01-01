// @vitest-environment happy-dom
// "From a system" in step 3 of New metric (GLOSSARY: Submitter, Feed, Automation Template): what the form posts for an
// existing Feed, a new one and a template, and that a Member is offered no new Feed.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/metrics-side-panel", () => ({ MetricsSidePanel: () => null }));
import { PeriodField, PeriodProvider } from "./period";
import { WhoSendsIt } from "./who-sends-it";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const template = (id: string, label: string, period: string | null) => ({ id, label, reads: "Rows", needs: "A login", group: "Shop and billing", period, figures: [] });
const templates = [template("google-sheets", "Google Sheets", null), template("stripe", "Stripe", "month")];
async function mount(mayCreateFeeds: boolean, feeds = [{ id: "f1", name: "n8n" }], period = "week") {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<form><PeriodProvider initial={period}><PeriodField /><WhoSendsIt mode="feed" people={[]} initial={[]} viewer="u1" feeds={feeds} mayCreateFeeds={mayCreateFeeds} templates={templates} /></PeriodProvider></form>); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); });
const type = async (selector: string, value: string) => act(async () => {
  const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const posted = (): Record<string, unknown> => { const all: Record<string, unknown> = Object.fromEntries(new FormData(host.querySelector("form")!).entries()); delete all.period; return all; };
const period = () => host.querySelector<HTMLSelectElement>('select[name="period"]')!.value;
const click = (selector: string) => act(async () => { document.body.querySelector<HTMLButtonElement>(selector)!.click(); });
const pick = async (id: string) => { await click('[aria-label$="template"]:not([aria-label^="Remove"])'); await click(`[data-template="${id}"]`); };

describe("A Feed on New metric", () => {
  it("posts nobody picked before the change to From a system, except the viewer", async () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    const people = [{ id: "u1", name: "Ada", role: "owner", color: "red" }, { id: "u2", name: "Ben", role: "member", color: "blue" }];
    const show = (mode: "people" | "feed") => act(async () => { root.render(<form><PeriodProvider initial="week"><WhoSendsIt mode={mode} people={people} initial={["u1", "u2"]} viewer="u1" feeds={[]} mayCreateFeeds={false} outlook={{ mayAddNew: true, companyDomain: null, trial: null, contacts: {}, roles: {} }} /></PeriodProvider></form>); });
    const sent = (name: string) => new FormData(host.querySelector("form")!).getAll(name);
    await show("people");
    await act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Add another person"))!.click(); });
    expect(sent("submitters")).toEqual(["u1", "u2"]);
    expect(sent("new_people")).toHaveLength(1);
    await show("feed");
    expect(sent("submitters")).toEqual(["u1"]);
    expect(sent("new_people")).toEqual([]);
  });


  it("posts a chosen Feed and its template", async () => {
    await mount(true);
    expect(host.querySelector("#new-feed-template")).toBeNull();
    await type("#new-feed", "f1");
    await pick("google-sheets");
    expect(posted()).toMatchObject({ feeds: "f1", template: "google-sheets" });
    expect(posted().new_feed).toBeUndefined();
  });

  it("posts the name of a new Feed, and no template until it has a name", async () => {
    await mount(true);
    await type("#new-feed", "new");
    expect(posted()).toEqual({});
    await type("#new-feed-name", " HubSpot ");
    await pick("google-sheets");
    expect(posted()).toMatchObject({ new_feed: "HubSpot", template: "google-sheets" });
    expect(posted().feeds).toBeUndefined();
  });

  it("offers a Member no new Feed and no template", async () => {
    await mount(false);
    expect(host.querySelector('option[value="new"]')).toBeNull();
    await type("#new-feed", "f1");
    expect(host.querySelector("#new-feed-template")).toBeNull();
  });

  it("sets the period a template needs while the person has not chosen one, and says so", async () => {
    await mount(true);
    await type("#new-feed", "f1");
    await pick("stripe");
    expect(period()).toBe("month");
    expect(host.textContent).toContain("Set to monthly for Stripe.");
    await type('select[name="period"]', "year");
    expect(host.textContent).toContain("Stripe: needs a monthly Metric. It is not used.");
    expect(posted().template).toBeUndefined();
  });

  it("keeps a period the person chose, and greys the templates that do not fit it, at the bottom", async () => {
    await mount(true);
    await type('select[name="period"]', "year");
    await type("#new-feed", "f1");
    await click('[aria-label="Choose a template"]');
    const rows = [...document.body.querySelectorAll<HTMLButtonElement>("[data-template]")];
    expect(rows.map((r) => [r.dataset.template, r.disabled])).toEqual([["google-sheets", false], ["stripe", true]]);
    expect(rows[1]!.textContent).toContain("Needs a monthly Metric.");
    expect(period()).toBe("year");
  });

  it("with no Feed, says who can set one up", async () => {
    await mount(false, []);
    expect(host.textContent).toContain("An Owner or Admin must set one up.");
  });
});
