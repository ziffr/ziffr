// The New dashboard window's Packs against the database (spec 0072, GLOSSARY: Pack, Dashboard, Marketplace), the
// Marketplace stood in for: who is answered, only Packs that make a dashboard from Ziffr's own, what the Workspace has
// going last, and with the connection on one search and no file fetched.
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { DASHBOARD_PACKS } from "./dashboard-pack-limits";
import { dashboardPackOffer } from "./dashboard-pack-offer";
import { bundledPacks, installIncludedPack } from "./included-packs";
import { marketplaceTransport } from "./marketplace";
import { forgetStoredSettings } from "./settings-in-effect";
import { workspace } from "./test/db-fixtures";

const real = marketplaceTransport.request;
const env = { ...process.env };
let sent: string[] = [];
let answer: { status: number; body: string } = { status: 200, body: "" };
const made: (() => Promise<unknown>)[] = [];
const ws = async () => { const w = await workspace(); made.push(w.cleanup); return w; };
const connection = (on: boolean) => {
  Object.assign(process.env, { ZIFFR_MARKETPLACE: on ? "on" : "off", ZIFFR_MARKETPLACE_URL: "https://market.example.com" });
  forgetStoredSettings();
};

beforeEach(() => {
  sent = [];
  marketplaceTransport.request = async (url, init) => { sent.push(`${init.method} ${url.pathname}`); return { ...answer, tooBig: false }; };
});
afterEach(async () => { for (const c of made.splice(0)) await c(); });
afterAll(() => {
  marketplaceTransport.request = real;
  for (const k of ["ZIFFR_MARKETPLACE", "ZIFFR_MARKETPLACE_URL"]) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  forgetStoredSettings();
});

describe("dashboardPackOffer", () => {
  it("answers Owners and Admins only", async () => {
    connection(false);
    const w = await ws(); const ann = await w.person("owner"); const mia = await w.person("member"); const gus = await w.person("guest");
    await expect(dashboardPackOffer(w.actor(mia, "member"))).rejects.toThrow(Forbidden);
    await expect(dashboardPackOffer(w.actor(gus, "guest"))).rejects.toThrow(Forbidden);
    await expect(dashboardPackOffer({ ...w.actor(ann), key: { id: 1 } } as never)).rejects.toThrow(Forbidden);
    expect(sent).toEqual([]);
  });

  it("offers Ziffr's own Packs with a dashboard while the connection is off, one the Workspace has last or not at all", async () => {
    connection(false);
    const w = await ws(); const ann = await w.person("owner");
    const before = await dashboardPackOffer(w.actor(ann));
    if (before.from !== "included") throw new Error("expected Ziffr's own");
    expect(before.packs.length).toBeGreaterThan(0);
    expect(before.packs.length).toBeLessThanOrEqual(DASHBOARD_PACKS.shown);
    for (const p of before.packs) {
      expect(bundledPacks().get(p.id)!.pack.contents.dashboards!.length).toBeGreaterThan(0);
      expect([p.drawing.dashboard, p.installed, p.version]).toEqual([true, false, bundledPacks().get(p.id)!.pack.version]);
    }
    const [first] = before.packs;
    await installIncludedPack(w.actor(ann), first.id, { assistantTexts: true });
    const after = await dashboardPackOffer(w.actor(ann));
    if (after.from !== "included") throw new Error("expected Ziffr's own");
    expect(after.packs[0].id).not.toBe(first.id);
    const at = after.packs.findIndex((p) => p.id === first.id);
    if (at >= 0) expect([at, after.packs[at].installed]).toEqual([after.packs.length - 1, true]);
    expect(sent).toEqual([]);
  });

  it("leaves a Pack with Themes that is not installed to an Owner", async () => {
    connection(false);
    const w = await ws(); const bob = await w.person("admin");
    const themed = (id: string) => (bundledPacks().get(id)!.pack.contents.themes?.length ?? 0) > 0;
    const offered = async (actor: Parameters<typeof dashboardPackOffer>[0]) => {
      const o = await dashboardPackOffer(actor);
      if (o.from !== "included") throw new Error("expected Ziffr's own");
      return o.packs;
    };
    const admins = await offered(w.actor(bob, "admin"));
    expect(admins.length).toBeGreaterThan(0);
    expect(admins.filter((p) => themed(p.id))).toEqual([]);
  });

  it("tells the window whether an Owner is asking, which decides on Packs with Themes", async () => {
    connection(true);
    const w = await ws(); const ann = await w.person("owner"); const bob = await w.person("admin");
    answer = { status: 200, body: JSON.stringify({ packs: [] }) };
    expect(await dashboardPackOffer(w.actor(ann))).toMatchObject({ owner: true });
    expect(await dashboardPackOffer(w.actor(bob, "admin"))).toMatchObject({ owner: false });
  });

  it("lists the Marketplace's free Packs while the connection is on, fetching no file", async () => {
    connection(true);
    const w = await ws(); const ann = await w.person("owner");
    const pack = (id: string, license = "CC-BY-4.0") => ({ id, name: id, summary: "A Pack.", author: "Someone", license, version: "1.0.0" });
    answer = { status: 200, body: JSON.stringify({ packs: [pack("ziffr/own"), pack("someone/paid", "Ziffr-Pack-1.0"), ...Array.from({ length: 20 }, (_, i) => pack(`someone/free-${i}`))] }) };
    const offer = await dashboardPackOffer(w.actor(ann));
    if (offer.from !== "marketplace") throw new Error("expected the Marketplace");
    expect(offer.reachable).toBe(true);
    expect(offer.packs).toHaveLength(DASHBOARD_PACKS.lookedAt);
    expect(offer.packs[0]).toEqual({ id: "ziffr/own", version: "1.0.0", name: "ziffr/own", description: null, summary: "A Pack.", author: null, newCreator: false, installed: false });
    expect(offer.packs[1]).toMatchObject({ id: "someone/free-0", author: "Someone" });
    expect(sent).toEqual(["GET /v1/packs"]);
  });

  it("says that the Marketplace cannot be reached", async () => {
    connection(true);
    const w = await ws(); const ann = await w.person("owner");
    answer = { status: 503, body: "" };
    expect(await dashboardPackOffer(w.actor(ann))).toEqual({ from: "marketplace", reachable: false, owner: true, packs: [] });
  });
});
