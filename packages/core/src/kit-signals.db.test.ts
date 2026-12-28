// Signals and Comments against the real database and a stub Marketplace (spec 0141): a Signal is the kit and what
// happened and nothing else; none goes out while the connection or Signals are off, from a Practice Workspace, or about
// a kit the Marketplace does not list; a failing Marketplace never fails the action; and Comments are taken only as the
// format says, as plain words, with a link only to the Marketplace itself.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { setKitFavourite } from "./kit-favourites";
import { signalKit } from "./kit-signals";
import { bundledPacks, installIncludedPack } from "./included-packs";
import { kitComments, marketplaceTransport, searchMarketplace } from "./marketplace";
import { forgetListed } from "./marketplace-listed";
import { testPack } from "./pack-test";
import { practiceWorkspaceStatus } from "./practice-workspace";
import { db } from "./db";
import { forgetStoredSettings } from "./settings-in-effect";
import { workspace } from "./test/db-fixtures";

// Lets one test make the stored settings unreadable.
const unreadable = vi.hoisted(() => ({ on: false }));
vi.mock("./settings-in-effect", async (original) => {
  const real = await original<typeof import("./settings-in-effect")>();
  return { ...real, settingsInEffectStrict: () => (unreadable.on ? Promise.reject(new Error("unreadable")) : real.settingsInEffectStrict()) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(options?: { practice?: boolean }) { const w = await workspace("Signals", options); cleanups.push(w.cleanup); return w; }

type Sent = { method: string; url: string; body?: string; bare?: boolean };
let sent: Sent[] = [];
let answer: () => { status: number; body: string } = () => ({ status: 204, body: "" });
const real = marketplaceTransport.request;
const env = { ...process.env };
const NAMES = ["ZIFFR_MARKETPLACE", "ZIFFR_MARKETPLACE_URL", "ZIFFR_MARKETPLACE_SIGNALS"] as const;

beforeEach(() => {
  sent = [];
  answer = () => ({ status: 204, body: "" });
  marketplaceTransport.request = async (url, init) => {
    sent.push({ method: init.method, url: url.href, body: init.body, bare: init.bare });
    return { tooBig: false, ...answer() };
  };
  Object.assign(process.env, { ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: "https://market.example.com" });
  delete process.env.ZIFFR_MARKETPLACE_SIGNALS;
  forgetStoredSettings();
  forgetListed();
});
afterAll(() => {
  marketplaceTransport.request = real;
  for (const k of NAMES) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
});

const signals = () => sent.filter((s) => s.url.endsWith("/v1/signals")).map((s) => s.body);
const said = (kit: string, signal: string) => JSON.stringify({ kit, signal });
/** Room for a Signal that should not come. */
const quiet = () => new Promise((r) => setTimeout(r, 300));

describe("Signals", () => {
  it("sends the kit and what happened, and nothing else", async () => {
    const w = await ws(); const ann = await w.person("owner");
    expect(await signalKit(w.actor(ann), "someone/kit", "installed")).toBe(true);
    expect(sent).toEqual([{ method: "POST", url: "https://market.example.com/v1/signals", body: said("someone/kit", "installed"), bare: true }]);
  });

  it("sends none while the connection or Signals are off, from a Practice Workspace, or for a malformed id", async () => {
    const w = await ws(); const ann = await w.person("owner");
    expect(await signalKit(w.actor(ann), "Someone/Kit?x=1", "installed")).toBe(false);
    process.env.ZIFFR_MARKETPLACE_SIGNALS = "off"; forgetStoredSettings();
    expect(await signalKit(w.actor(ann), "someone/kit", "installed")).toBe(false);
    delete process.env.ZIFFR_MARKETPLACE_SIGNALS; process.env.ZIFFR_MARKETPLACE = "off"; forgetStoredSettings();
    expect(await signalKit(w.actor(ann), "someone/kit", "installed")).toBe(false);
    process.env.ZIFFR_MARKETPLACE = "on"; forgetStoredSettings();
    const practice = await ws({ practice: true });
    expect(await signalKit(practice.actor(ann), "someone/kit", "installed")).toBe(false);
    expect(sent).toEqual([]);
  });

  it("sends none while the stored settings cannot be read", async () => {
    const w = await ws(); const ann = await w.person("owner");
    unreadable.on = true;
    try { expect(await signalKit(w.actor(ann), "someone/kit", "installed")).toBe(false); } finally { unreadable.on = false; }
    expect(sent).toEqual([]);
  });

  it("never fails, however the Marketplace answers", async () => {
    const w = await ws(); const ann = await w.person("owner");
    answer = () => { throw new Error("unreachable"); };
    expect(await signalKit(w.actor(ann), "someone/kit", "installed")).toBe(false);
  });

  it("follows a Favourite once each way, only for a kit the Marketplace lists", async () => {
    const w = await ws(); const ann = await w.person("member");
    const actor = w.actor(ann, "member");
    await setKitFavourite(actor, "ziffr/finance", true);
    await vi.waitFor(() => expect(signals()).toEqual([said("ziffr/finance", "favourited")]));
    await setKitFavourite(actor, "ziffr/finance", true);
    // The name of a kit of someone's own file never leaves.
    await setKitFavourite(actor, "northwind/private", true);
    await setKitFavourite(actor, "northwind/private", false);
    await setKitFavourite(actor, "ziffr/finance", false);
    await vi.waitFor(() => expect(signals()).toEqual([said("ziffr/finance", "favourited"), said("ziffr/finance", "unfavourited")]));
    await setKitFavourite(actor, "ziffr/finance", false);
    await quiet();
    expect(signals()).toHaveLength(2);
  });

  it("counts a kit a search listed, and an install of a kit Ziffr ships", async () => {
    const w = await ws(); const ann = await w.person("owner");
    answer = () => ({ status: 200, body: JSON.stringify({ packs: [{ id: "someone/listed", name: "Listed", summary: "x", author: "x", license: "MIT", version: "1.0.0" }] }) });
    await searchMarketplace(w.actor(ann), "listed");
    expect(await signalKit(w.actor(ann), "someone/listed", "favourited")).toBe(true);
    await installIncludedPack(w.actor(ann), "ziffr/finance", { assistantTexts: true });
    await vi.waitFor(() => expect(signals()).toContain(said("ziffr/finance", "installed")));
  });

  it("counts no install for a test copy, made under Developer in the Practice Workspace", async () => {
    const w = await ws(); const ann = await w.person("member", { signIn: true });
    // Goes before the Workspace, so that the person's Practice Workspace does not outlive the test.
    cleanups.unshift(async () => {
      const own = await practiceWorkspaceStatus(ann);
      if (own) await db().rpc("delete_practice_workspace", { p_workspace: own.id, p_person: ann });
    });
    const res = await testPack(w.actor(ann, "member"), bundledPacks().get("ziffr/finance")!.text);
    expect(res.problems).toEqual([]);
    expect(res.copy).not.toBeNull();
    await quiet();
    expect(signals()).toEqual([]);
  }, 180_000);
});

const comment = (over: object = {}) => ({ id: 1, name: "@ann", byAuthor: false, at: "2026-12-01T10:00:00Z", text: "Good.\nThanks \u202egnp.exe\u0007", ...over });
const page = (over: object = {}) => ({ comments: [{ ...comment(), replies: [comment({ id: 2, byAuthor: true, text: "<a href=https://evil.example>x</a>" })] }], total: 1, more: false, writeAt: "https://market.example.com/packs/someone/kit#comments", ...over });

describe("Comments", () => {
  it("reads a page as plain words, sending the kit and the page only", async () => {
    const w = await ws(); const ann = await w.person("owner");
    answer = () => ({ status: 200, body: JSON.stringify(page()) });
    const read = await kitComments(w.actor(ann), "someone/kit", 2);
    expect(read).toMatchObject({ state: "shown", total: 1, more: false, writeAt: "https://market.example.com/packs/someone/kit#comments" });
    if (read.state !== "shown") return;
    expect(read.comments[0]!.text).toBe("Good.\nThanks gnp.exe");
    expect(read.comments[0]!.replies[0]!.text).toBe("<a href=https://evil.example>x</a>");
    expect(sent).toEqual([{ method: "GET", url: "https://market.example.com/v1/packs/someone/kit/comments?page=2", body: undefined, bare: undefined }]);
  });

  it("links only to the Marketplace itself, and degrades quietly", async () => {
    const w = await ws(); const ann = await w.person("owner");
    for (const writeAt of ["https://market.example.com.evil.example/x", "javascript:alert(1)", "https://a@market.example.com/x"]) {
      answer = () => ({ status: 200, body: JSON.stringify(page({ writeAt })) });
      expect(await kitComments(w.actor(ann), "someone/kit")).toMatchObject({ state: "shown", writeAt: null });
    }
    answer = () => ({ status: 404, body: "" });
    expect(await kitComments(w.actor(ann), "someone/kit")).toEqual({ state: "none" });
    for (const body of ["<html>", JSON.stringify(page({ total: "many" }))]) {
      answer = () => ({ status: 200, body });
      expect(await kitComments(w.actor(ann), "someone/kit")).toEqual({ state: "unreachable" });
    }
    sent = [];
    expect(await kitComments(w.actor(ann), "../x")).toEqual({ state: "none" });
    expect(sent).toEqual([]);
  });

  it("is for those who manage the Workspace", async () => {
    const w = await ws(); const bob = await w.person("member");
    await expect(kitComments(w.actor(bob, "member"), "someone/kit")).rejects.toBeInstanceOf(Forbidden);
    expect(sent).toEqual([]);
  });
});
