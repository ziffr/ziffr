// @vitest-environment happy-dom
// Find a Pack on the Marketplace (spec 0072, #1448 and #1449; GLOSSARY: Marketplace, Pack, Pack Audience, Pack Tag): the
// list that comes with the page, search while typing, filters, tags, and what is sent to Ziffr's server for them.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoundPacks, MarketplaceListing } from "@ziffr/core/marketplace";

const spies = vi.hoisted(() => ({ searchPacks: vi.fn(), readFromMarketplace: vi.fn(), refresh: vi.fn(), openPack: vi.fn(), close: vi.fn(), drawn: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: spies.refresh, push: vi.fn() }) }));
vi.mock("@/components/slide-over-host", () => ({ useSlideOver: () => ({ open: vi.fn(), close: spies.close }) }));
vi.mock("@/app/pack-actions", () => ({ searchPacks: spies.searchPacks, readFromMarketplace: spies.readFromMarketplace, installFromTheMarketplace: vi.fn() }));
vi.mock("./marketplace-pack", () => ({ useOpenMarketplacePack: () => spies.openPack }));
vi.mock("./after-install", () => ({ useAfterInstall: () => vi.fn() }));
vi.mock("./marketplace-card", () => ({
  cardTiles: () => [],
  drawingName: (l: { id: string; version: string }) => `${l.id}@${l.version}`,
  useCardDrawings: (packs: { id: string }[]) => { spies.drawn(packs.map((p) => p.id)); return {}; },
  MarketplacePackCard: ({ listing, because, onOpen }: { listing: MarketplaceListing; because?: string; onOpen: () => void }) => <li data-card><button onClick={onOpen}>{listing.name}</button>{because && <p>Matches {because}</p>}</li>,
  MarketplacePackRow: ({ listing, line, onOpen }: { listing: MarketplaceListing; line?: string; onOpen: () => void }) => <li><button onClick={onOpen}>{listing.name}</button><p>{line ?? listing.summary}</p></li>,
}));
import { FindPacks, TYPING_PAUSE_MS } from "./find";
import { byFit, NO_CHOICE } from "./find-filter";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = (id: string, name: string, more: Partial<MarketplaceListing> = {}) => ({ id, name, version: "1.0.0", author: "Someone", summary: `${name}.`, tags: [], ...more }) as unknown as MarketplaceListing;
const sales = listing("ziffr/sales", "Sales", { audience: { functions: ["sales"] }, tags: ["CRM"] });
const finance = listing("ziffr/finance", "Finance", { audience: { functions: ["finance"] } });
const club = listing("northwind/club", "Club", { tags: ["Sport"] });
const found = (packs: MarketplaceListing[], more: Partial<Extract<FoundPacks, { reachable: true }>> = {}): FoundPacks => ({ reachable: true, packs, full: false, suggested: [], ...more });
const first = found([sales, finance, club], { suggested: [{ id: "ziffr/finance", because: [] }] });

let host: HTMLElement; let root: Root;
const wait = (ms = TYPING_PAUSE_MS + 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = (list: FoundPacks = first, installed: string[] = []) => act(async () => root.render(<FindPacks first={list} installed={installed} viewer="me" numberStyle="1,234.5" />));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim().startsWith(name))!;
const press = async (name: string) => { await act(async () => button(name).click()); await wait(0); };
const type = async (words: string) => {
  const field = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const rows = () => [...host.querySelectorAll("section")].map((s) => [s.querySelector("h2")!.textContent, ...[...s.querySelectorAll("li button")].map((b) => b.textContent)]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  spies.searchPacks.mockResolvedValue(found([sales, finance, club]));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); });

describe("the list that comes with the page", () => {
  it("shows Suggested for you and then More Packs, From Ziffr and Community, no Pack twice, asking nothing", async () => {
    await show();
    await wait();
    expect(rows()).toEqual([["Suggested for you", "Finance"], ["More Starter Kits", "Sales", "Club"]]);
    expect([...host.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["From Ziffr 1", "Community 1"]);
    expect(spies.searchPacks).not.toHaveBeenCalled();
  });

  it("offers a few good first ones where nothing is suggested, not installed ones, and ends the list with Ziffr's own figures", async () => {
    const usage = listing("ziffr/workspace-usage", "Workspace usage");
    const forecast = listing("ziffr/sales-forecast", "Sales forecast");
    await show(found([usage, finance, sales, forecast]), ["ziffr/finance"]);
    expect(rows()).toEqual([["Good to start with", "Sales forecast"], ["More Starter Kits", "Finance", "Sales", "Workspace usage"]]);
    expect(host.querySelectorAll("li[data-card]")).toHaveLength(1);
    expect(spies.drawn).toHaveBeenLastCalledWith(["ziffr/sales-forecast"]);
  });

  it("shows rows only, and asks for no picture, while something is searched or filtered", async () => {
    await show();
    await press("Sales");
    expect(host.querySelector("li[data-card]")).toBeNull();
    expect(spies.drawn).toHaveBeenLastCalledWith([]);
  });

  it("says the Marketplace is not reachable, with Check again", async () => {
    await show({ reachable: false });
    expect(host.textContent).toContain("The Marketplace is not reachable at the moment. Please check back later.");
    expect(host.querySelector("input")).toBeNull();
    await press("Check again");
    expect(spies.refresh).toHaveBeenCalled();
  });

  it("says when the Marketplace lists only the first 50, and then claims no count", async () => {
    await show(found([sales], { full: true }));
    expect(host.textContent).toContain("Showing the first 50 Starter Kits");
    // Every Business Function stays offered: another Pack may name it.
    expect(button("Marketing").textContent).toBe("Marketing");
  });

  it("counts on the Business Function buttons and offers only what a Pack names", async () => {
    await show();
    expect(button("Sales").textContent).toBe("Sales 1");
    expect(button("Marketing")).toBeUndefined();
  });
});

describe("search, filters and tags", () => {
  it("asks once, after a pause, with only what was typed and chosen", async () => {
    await show();
    await type("cl");
    await type("clu");
    await wait(TYPING_PAUSE_MS - 50);
    expect(spies.searchPacks).not.toHaveBeenCalled();
    await wait();
    expect(spies.searchPacks.mock.calls).toEqual([["clu", { tag: "", function: "", industry: "", size: "", customer: "" }]]);
    await press("Sales");
    expect(spies.searchPacks).toHaveBeenLastCalledWith("clu", { tag: "", function: "sales", industry: "", size: "", customer: "" });
  });

  it("shows what names the choice first, then what names no limit, and leaves out the rest", async () => {
    await show();
    await press("Sales");
    expect(rows()).toEqual([["1 Starter Kit", "Sales"], ["Not limited to your choice", "Club"]]);
    expect(button("Sales").getAttribute("aria-pressed")).toBe("true");
    await press("Clear");
    expect(rows()[0]).toEqual(["Suggested for you", "Finance"]);
  });

  it("gives a row the sentence Ziffr ships instead of the listing's words, in the list and in a search", async () => {
    await show(found([sales, club], { lines: { "ziffr/sales": "Your pipeline each week." } }));
    expect(host.textContent).toContain("Your pipeline each week.");
    expect(host.textContent).not.toContain("Sales.");
    expect(host.textContent).toContain("Club.");
    spies.searchPacks.mockResolvedValue(found([finance], { lines: { "ziffr/finance": "Cash and runway." } }));
    await type("fin");
    await wait();
    expect(host.textContent).toContain("Cash and runway.");
    expect(host.textContent).not.toContain("Finance.");
  });

  it("drops the answer to an earlier question", async () => {
    let late!: (v: unknown) => void;
    spies.searchPacks.mockReturnValueOnce(new Promise((r) => { late = r; }));
    await show();
    await type("sales");
    await wait();
    spies.searchPacks.mockResolvedValue(found([club]));
    await type("club");
    await wait();
    await act(async () => late(found([sales])));
    expect(rows()).toEqual([["1 Starter Kit", "Club"]]);
  });

  it("says that nothing matches, and Clear brings the list back", async () => {
    spies.searchPacks.mockResolvedValue(found([]));
    await show();
    await type("nothing");
    await wait();
    expect(host.textContent).toContain("No Starter Kit matches");
    await press("Clear");
    expect(host.textContent).not.toContain("No Starter Kit matches");
    expect(host.querySelector<HTMLInputElement>("input")!.value).toBe("");
  });

  it("says when a search cannot reach the Marketplace, and asks again on Check again", async () => {
    spies.searchPacks.mockResolvedValue({ reachable: false });
    await show();
    await type("club");
    await wait();
    expect(host.textContent).toContain("The Marketplace is not reachable at the moment.");
    await press("Check again");
    await wait();
    expect(spies.searchPacks).toHaveBeenCalledTimes(2);
  });

  it("opens the set-up at its first question: the preview was seen here", async () => {
    spies.readFromMarketplace.mockResolvedValue({ ok: true, preview: { items: [{ kind: "dashboard" }] } });
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    await show();
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("li button")].find((b) => b.textContent === "Sales")!.click());
    await wait(0);
    await act(async () => spies.openPack.mock.calls[0]![0].install({ assistantTexts: false }));
    expect(assign).toHaveBeenCalledWith("/use-pack/ziffr~sales~1.0.0?from=preview");
    assign.mockRestore();
  });

  it("shows the Packs with a tag pressed on a Pack's page, and takes the tag away again", async () => {
    spies.readFromMarketplace.mockResolvedValue({ ok: true, preview: { items: [] } });
    await show();
    await type("sales");
    await wait();
    await press("Sales");
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("li button")].find((b) => b.textContent === "Sales")!.click());
    await wait(0);
    await act(async () => spies.openPack.mock.calls[0]![0].onTag("crm"));
    await wait(0);
    expect(spies.close).toHaveBeenCalled();
    // The tag alone: the words and filters before it are gone.
    expect(spies.searchPacks).toHaveBeenLastCalledWith("", { tag: "crm", function: "", industry: "", size: "", customer: "" });
    expect(rows()).toEqual([["1 Starter Kit", "Sales"]]);
    await press("crm");
    expect(rows()[0]![0]).toBe("Suggested for you");
  });
});

describe("how Packs fit a choice", () => {
  const both = { id: "both", audience: { functions: ["sales" as const], industries: ["saas" as const] } };
  const one = { id: "one", audience: { functions: ["sales" as const] } };
  const none = { id: "none", tags: [] };
  const other = { id: "other", audience: { functions: ["finance" as const] } };
  it("needs every chosen filter to fit, those naming more of them first", () => {
    const { matches, open } = byFit([none, one, both, other], { ...NO_CHOICE, function: "sales", industry: "saas" });
    expect(matches).toEqual([both]);
    expect(open).toEqual([one, none]);
  });
  it("compares a tag without regard to capitals", () => {
    const tagged = { id: "t", tags: ["CRM"] };
    expect(byFit([tagged, none], { ...NO_CHOICE, tag: "crm" })).toEqual({ matches: [tagged], open: [] });
  });
});
