// The bounds of fetching and keeping Marketplace card drawings (spec 0072, GLOSSARY: Marketplace, Pack), with the
// fetch and the Pack check stood in for; the checks themselves are tried against the database
// (marketplace-drawings.db.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const market = vi.hoisted(() => ({ signedFile: vi.fn(), noLongerHeld: vi.fn(), marketplaceConfig: vi.fn() }));
const drawing = vi.hoisted(() => ({ of: vi.fn() }));
vi.mock("./marketplace", () => ({ ...market, marketplaceSettings: async () => ({}) }));
vi.mock("./packs", () => ({ assertManages: (a: { role: string }) => { if (a.role !== "owner") throw new Error("Not allowed."); } }));
vi.mock("./settings-in-effect", () => ({ settingsInEffect: async () => ({}) }));
vi.mock("./pack", () => ({ checkPack: (file: string) => ({ ok: file !== "bad", pack: { setUp: { line: `Set up ${file}` }, contents: {} } }) }));
vi.mock("./pack-start", () => ({ startFromPack: (p: unknown) => p, drawingOf: (source: unknown) => drawing.of(source) }));

import { cardPicture, forgetMarketplaceDrawings, MARKETPLACE_DRAWINGS as LIMITS, marketplaceDrawings } from "./marketplace-drawings";
import { MARKETPLACE_LISTED, rememberListed } from "./marketplace-listed";

const MARKET = "https://market.example.com/";
const ownerOf = (workspaceId: string) => ({ role: "owner", workspaceId }) as never;
const owner = ownerOf("w");
const asked = (n: number, version = "1.0.0") => ({ packId: `someone/pack-${n}`, version });
/** What a search listed: packs 0 to n-1, and any others named. */
const list = (numbers: number[]) => rememberListed(MARKET, numbers.map((n) => ({ id: asked(n).packId, version: "1.0.0" })));
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Draws packs `from` to `from + count - 1`, a call at a time, as one Workspace. */
async function draw(who: never, from: number, count: number) {
  for (let n = 0; n < count; n += LIMITS.perCall) await marketplaceDrawings(who, upTo(Math.min(LIMITS.perCall, count - n)).map((i) => asked(from + n + i)));
}
const widget = (view: string, slot: number, y = 0, x = 0) => ({ view, metricSlots: slot < 0 ? [] : [slot], settings: {}, title: null, x, y, w: 4, h: 4 });
const drawn = (widgets: unknown[]) => ({ sample: { pack: "someone/pack", metrics: [{ key: "a" }] }, dashboard: { name: "B", slots: [{ label: "A", multiple: false }], body: { widgets } }, deck: null }) as never;

beforeEach(() => {
  forgetMarketplaceDrawings();
  market.signedFile.mockReset().mockImplementation(async (packId: string) => ({ file: packId, key: "k", origin: {} }));
  market.noLongerHeld.mockReset().mockResolvedValue(new Set());
  market.marketplaceConfig.mockReset().mockReturnValue({ on: true, url: new URL("https://market.example.com/"), problem: null });
  drawing.of.mockReset().mockReturnValue(drawn([widget("number", 0)]));
  list([...upTo(400), 5000, 9999]);
});
afterEach(() => vi.useRealTimers());

describe("cardPicture", () => {
  it("takes the first two different widgets that read when small, side by side", () => {
    const picture = cardPicture(drawn([widget("table", 0), widget("line", 0, 4), widget("number", 0), widget("number", 0, 0, 4), widget("note", -1)]))!;
    expect(picture.body.widgets.map((w) => [w.view, w.x, w.w])).toEqual([["number", 0, 2], ["line", 2, 2]]);
  });
  it("gives one widget the whole width, draws a deck as a number and bars, and nothing else", () => {
    expect(cardPicture(drawn([widget("bars", 0)]))!.body.widgets.map((w) => w.w)).toEqual([4]);
    expect(cardPicture(drawn([widget("table", 0)]))).toBeNull();
    const deck = { sample: { pack: "p", metrics: [{ key: "a" }] }, dashboard: null, deck: { name: "D", slots: [{ label: "A", multiple: false }], slides: [] } } as never;
    expect(cardPicture(deck)!.body.widgets.map((w) => w.view)).toEqual(["number", "bars"]);
    expect(cardPicture({ sample: { pack: "p", metrics: [] }, dashboard: null, deck: null })).toBeNull();
  });
});

describe("marketplaceDrawings", () => {
  it("answers only who manages Packs, a kept drawing too, and nothing while the connection is off", async () => {
    await marketplaceDrawings(owner, [asked(1)]);
    await expect(marketplaceDrawings({ role: "member", workspaceId: "w" } as never, [asked(1)])).rejects.toThrow("Not allowed");
    market.marketplaceConfig.mockReturnValue({ on: false, url: null, problem: null });
    expect(await marketplaceDrawings(owner, [asked(1)])).toEqual([null]);
  });

  it("fetches a version once, also when asked twice at once", async () => {
    const [a, b] = await Promise.all([marketplaceDrawings(owner, [asked(1), asked(1)]), marketplaceDrawings(owner, [asked(1)])]);
    expect([...a, ...b].every((d) => d?.line === "Set up someone/pack-1")).toBe(true);
    await marketplaceDrawings(owner, [asked(1)]);
    expect(market.signedFile).toHaveBeenCalledTimes(1);
  });

  it("draws the fetched file as a signed one, so a Pack under ziffr/ has the numbers its page has", async () => {
    await marketplaceDrawings(owner, [asked(1)]);
    expect(drawing.of).toHaveBeenCalledWith(expect.objectContaining({ signed: true }));
  });

  it("takes only ids and versions that are ones, and only so many at a time", async () => {
    expect(await marketplaceDrawings(owner, "everything")).toEqual([]);
    expect(await marketplaceDrawings(owner, [null, 4, { packId: "../../x", version: "1.0.0" }, { packId: "someone/pack", version: "1.0.0?x=1" }])).toEqual([null, null, null, null]);
    expect(market.signedFile).not.toHaveBeenCalled();
    expect(await marketplaceDrawings(owner, Array.from({ length: 50 }, (_, i) => asked(i)))).toHaveLength(LIMITS.perCall);
  });

  it("runs only so many fetches at once", async () => {
    let now = 0; let most = 0;
    market.signedFile.mockImplementation(async (packId: string) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return { file: packId, key: "k" }; });
    await Promise.all([0, 1, 2].map((n) => marketplaceDrawings(owner, Array.from({ length: 8 }, (_, i) => asked(n * 8 + i)))));
    expect(most).toBe(LIMITS.atOnce);
    expect(market.signedFile).toHaveBeenCalledTimes(24);
  });

  it("gives a plain card for a failed fetch or check, and asks again only after a while", async () => {
    vi.useFakeTimers();
    market.signedFile.mockRejectedValueOnce(new Error("no")).mockResolvedValueOnce({ file: "bad", key: "k" });
    expect(await marketplaceDrawings(owner, [asked(1), asked(2)])).toEqual([null, null]);
    expect(await marketplaceDrawings(owner, [asked(1)])).toEqual([null]);
    expect(market.signedFile).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(LIMITS.failedMs + 1);
    expect((await marketplaceDrawings(owner, [asked(1)]))[0]).not.toBeNull();
  });

  it("shows no kept drawing of a Pack since withdrawn or signed with a revoked key, nor one it cannot ask about", async () => {
    await marketplaceDrawings(owner, [asked(1)]);
    market.noLongerHeld.mockResolvedValueOnce(new Set(["someone/pack-1"])).mockRejectedValueOnce(new Error("unread"));
    expect(await marketplaceDrawings(owner, [asked(1)])).toEqual([null]);
    expect(await marketplaceDrawings(owner, [asked(1)])).toEqual([null]);
  });

  it("fetches only a version a search listed lately, of this Marketplace", async () => {
    vi.useFakeTimers();
    expect(await marketplaceDrawings(owner, [asked(7000), asked(1, "9.9.9")])).toEqual([null, null]);
    rememberListed("https://other.example.com/", [{ id: asked(7000).packId, version: "1.0.0" }]);
    expect(await marketplaceDrawings(owner, [asked(7000)])).toEqual([null]);
    vi.advanceTimersByTime(MARKETPLACE_LISTED.keptMs);
    expect(await marketplaceDrawings(owner, [asked(1)])).toEqual([null]);
    expect(market.signedFile).not.toHaveBeenCalled();
    list([1]);
    expect((await marketplaceDrawings(owner, [asked(1)]))[0]).not.toBeNull();
  });

  it("remembers only so many listed versions, dropping the one listed longest ago", async () => {
    list(upTo(MARKETPLACE_LISTED.kept).map((n) => 10_000 + n));
    expect(await marketplaceDrawings(owner, [asked(1), asked(10_000)])).toEqual([null, expect.anything()]);
    expect(market.signedFile).toHaveBeenCalledTimes(1);
  });

  it("stops a Workspace at its own share of the hour, and no other", async () => {
    vi.useFakeTimers();
    await draw(owner, 0, LIMITS.fetchesAWorkspace + 4);
    expect(market.signedFile).toHaveBeenCalledTimes(LIMITS.fetchesAWorkspace);
    // What it may not fetch another Workspace still may, and a drawing kept by then serves the first one too.
    expect((await marketplaceDrawings(ownerOf("x"), [asked(399)]))[0]).not.toBeNull();
    expect((await marketplaceDrawings(owner, [asked(399)]))[0]).not.toBeNull();
    expect(await marketplaceDrawings(owner, [asked(398)])).toEqual([null]);
    vi.advanceTimersByTime(60 * 60 * 1000);
    list([398]);
    expect((await marketplaceDrawings(owner, [asked(398)]))[0]).not.toBeNull();
  });

  it("stops at its share of the hour's downloads, all Workspaces together", async () => {
    vi.useFakeTimers();
    const workspaces = LIMITS.fetchesAnHour / LIMITS.fetchesAWorkspace;
    for (let w = 0; w < workspaces; w++) await draw(ownerOf(`w${w}`), w * LIMITS.fetchesAWorkspace, LIMITS.fetchesAWorkspace);
    expect(market.signedFile).toHaveBeenCalledTimes(LIMITS.fetchesAnHour);
    expect(await marketplaceDrawings(ownerOf("late"), [asked(399)])).toEqual([null]);
    vi.advanceTimersByTime(60 * 60 * 1000);
    list([399]);
    expect((await marketplaceDrawings(ownerOf("late"), [asked(399)]))[0]).not.toBeNull();
  });

  it("keeps only so many drawings, dropping the one used longest ago, and a large one without its picture", async () => {
    for (let n = 0; n <= LIMITS.kept; n += LIMITS.fetchesAWorkspace) await draw(ownerOf(`w${n}`), n, Math.min(LIMITS.fetchesAWorkspace, LIMITS.kept + 1 - n));
    market.signedFile.mockClear();
    await marketplaceDrawings(owner, [asked(0)]);
    expect(market.signedFile).toHaveBeenCalledTimes(1);
    drawing.of.mockReturnValue(drawn([{ ...widget("number", 0), title: "x".repeat(LIMITS.bytesEach) }]));
    expect(await marketplaceDrawings(owner, [asked(5000)])).toEqual([{ line: "Set up someone/pack-5000", dashboard: false, needsOwner: false, picture: null }]);
  });
});
