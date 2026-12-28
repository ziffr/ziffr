// @vitest-environment happy-dom
// Find a Pack on the Marketplace (spec 0072, #1448 and #1449; GLOSSARY: Marketplace, Pack, Pack Audience, Pack Tag): the
// list that comes with the page, search while typing, filters, tags, and what is sent to Ziffr's server for them.
import { act, useState } from "react";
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
  MarketplacePackCard: ({ listing, line, because, heart, onOpen }: { listing: MarketplaceListing; line?: string; because?: string; heart?: React.ReactNode; onOpen: () => void }) => <li data-card data-kit={`${listing.id}@${listing.version}`}><button onClick={onOpen}>{listing.name}</button><p>{line ?? listing.summary}</p>{because && <p>Matches {because}</p>}{heart}</li>,
}));
import { FindPacks, TYPING_PAUSE_MS } from "./find";
import type { Browsing } from "./browse";
import type { KitFilter, KitSort } from "@ziffr/core/kit-browse";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = (id: string, name: string, more: Partial<MarketplaceListing> = {}) => ({ id, name, version: "1.0.0", author: "Someone", summary: `${name}.`, tags: [], ...more }) as unknown as MarketplaceListing;
const sales = listing("ziffr/sales", "Sales", { audience: { functions: ["sales"] }, tags: ["CRM"] });
const finance = listing("ziffr/finance", "Finance", { audience: { functions: ["finance"] } });
const club = listing("northwind/club", "Club", { tags: ["Sport"] });
const found = (packs: MarketplaceListing[], more: Partial<Extract<FoundPacks, { reachable: true }>> = {}): FoundPacks => ({ reachable: true, packs, full: false, suggested: [], ...more });
const first = found([sales, finance, club], { suggested: [{ id: "ziffr/finance", because: [] }] });

let host: HTMLElement; let root: Root;
const wait = (ms = TYPING_PAUSE_MS + 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const flip = vi.fn();
function Held(props: { first: FoundPacks; installed: string[]; tab: "all" | "favourites"; favourites: string[] }) {
  const [filter, setFilter] = useState<KitFilter>({});
  const [sort, setSort] = useState<KitSort>("suggested");
  const browsing: Browsing = { filter, setFilter, sort, setSort };
  return <FindPacks {...props} favourites={new Set(props.favourites)} onFavourite={flip} browsing={browsing} viewer="me" numberStyle="1,234.5" />;
}
const show = (list: FoundPacks = first, installed: string[] = [], tab: "all" | "favourites" = "all", favourites: string[] = []) => act(async () => root.render(<Held first={list} installed={installed} tab={tab} favourites={favourites} />));
const tickBox = async (label: string) => {
  const found = [...host.querySelectorAll("fieldset label")].find((l) => l.textContent!.startsWith(label))!;
  await act(async () => found.querySelector<HTMLElement>("span.min-w-0")!.click());
  await wait(0);
};
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim().startsWith(name))!;
const press = async (name: string) => { await act(async () => button(name).click()); await wait(0); };
const type = async (words: string) => {
  const field = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const rows = () => [...host.querySelectorAll("li[data-card] button:first-child")].map((b) => b.textContent);
const count = () => host.querySelector('p[role="status"]')!.textContent;

// Every card counts as in view.
class Seen {
  constructor(private tell: (entries: { isIntersecting: boolean; target: Element }[]) => void) {}
  observe(target: Element) { this.tell([{ isIntersecting: true, target }]); }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", Seen);
  vi.useFakeTimers();
  vi.clearAllMocks();
  spies.searchPacks.mockResolvedValue(found([sales, finance, club]));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); });

describe("the list that comes with the page", () => {
  it("shows every Starter Kit as a card, the suggested one first, counted, asking nothing", async () => {
    await show();
    await wait();
    expect(rows()).toEqual(["Finance", "Sales", "Club"]);
    expect(count()).toBe("3 Starter Kits");
    expect(spies.searchPacks).not.toHaveBeenCalled();
  });

  it("starts with good first ones where nothing is suggested, and ends with Ziffr's own figures", async () => {
    const usage = listing("ziffr/workspace-usage", "Workspace usage");
    const forecast = listing("ziffr/sales-forecast", "Sales forecast");
    await show(found([usage, finance, sales, forecast]), ["ziffr/finance"]);
    expect(rows()).toEqual(["Sales forecast", "Finance", "Sales", "Workspace usage"]);
    expect(spies.drawn).toHaveBeenLastCalledWith(rows().map((name) => ({ "Sales forecast": "ziffr/sales-forecast", Finance: "ziffr/finance", Sales: "ziffr/sales", "Workspace usage": "ziffr/workspace-usage" })[name!]));
  });

  it("lists the viewer's Favourites under that tab, and the heart names the kit", async () => {
    await show(first, [], "favourites", ["northwind/club"]);
    expect(rows()).toEqual(["Club"]);
    await press("Club");
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Favourite: Club"]')!.click());
    expect(flip).toHaveBeenCalledWith("northwind/club");
  });

  it("says the Marketplace is not reachable, with Check again", async () => {
    await show({ reachable: false });
    expect(host.textContent).toContain("The Marketplace is not reachable at the moment. Please check back later.");
    expect(host.querySelector("input")).toBeNull();
    await press("Check again");
    expect(spies.refresh).toHaveBeenCalled();
  });

  it("says when the Marketplace lists only the first 50", async () => {
    await show(found([sales], { full: true }));
    expect(host.textContent).toContain("Showing the first 50 Starter Kits");
  });
});

describe("search, filters and tags", () => {
  it("asks once, after a pause, with only what was typed", async () => {
    await show();
    await type("cl");
    await type("clu");
    await wait(TYPING_PAUSE_MS - 50);
    expect(spies.searchPacks).not.toHaveBeenCalled();
    await wait();
    expect(spies.searchPacks.mock.calls).toEqual([["clu", {}]]);
    await tickBox("Sales");
    expect(spies.searchPacks).toHaveBeenLastCalledWith("clu", { function: "sales" });
  });

  it("is strict: only what names the ticked value, counted, and Clear filters brings the rest back", async () => {
    await show();
    await tickBox("Sales");
    expect(rows()).toEqual(["Sales"]);
    expect(count()).toBe("1 Starter Kit");
    await press("Clear filters");
    expect(rows()).toHaveLength(3);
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
    expect(rows()).toEqual(["Club"]);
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
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("li button")].find((b) => b.textContent === "Sales")!.click());
    await wait(0);
    await act(async () => spies.openPack.mock.calls[0]![0].onTag("crm"));
    await wait(0);
    expect(spies.close).toHaveBeenCalled();
    // The tag alone: the words and filters before it are gone.
    expect(spies.searchPacks).toHaveBeenLastCalledWith("", { tag: "crm" });
    await press("crm");
    expect(rows()[0]).toBe("Finance");
  });
});

