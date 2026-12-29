// What is fetched and served as a Marketplace picture (spec 0143; GLOSSARY: Marketplace, Starter Kit): only listed
// paths, only PNG, JPEG and WebP by content, within the limits, and only for those who manage Starter Kits.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const market = vi.hoisted(() => ({ request: vi.fn(), marketplaceConfig: vi.fn(), strictRead: vi.fn() }));
vi.mock("./marketplace", async (real) => ({ ...(await real<typeof import("./marketplace")>()), marketplaceConfig: market.marketplaceConfig, marketplaceTransport: { request: market.request } }));
vi.mock("./marketplace-set-up", () => ({ marketplaceSetUpFinished: async () => true }));
vi.mock("./packs", () => ({ assertManages: (a: { role: string }) => { if (a.role !== "owner") throw new Error("Not allowed."); } }));
vi.mock("./settings-in-effect", () => ({ settingsInEffect: async () => ({ ZIFFR_MARKETPLACE_URL: "https://market.example.com/" }), settingsInEffectStrict: market.strictRead }));

import { forgetListed, rememberListed } from "./marketplace-listed";
import { forgetMarketplacePictures, MARKETPLACE_PICTURES as LIMITS, marketplacePicture, pictureType } from "./marketplace-pictures";

const owner = { role: "owner", workspaceId: "w" } as never;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1");
const answers = (bytes: Buffer, status = 200, tooBig = false) => market.request.mockResolvedValue({ status, body: "", bytes, tooBig });
const list = (...paths: string[]) => rememberListed("https://market.example.com/", [{ id: "a/b", version: "1.0.0", screenshots: paths.map((path) => ({ path })) }]);

beforeEach(() => {
  forgetListed();
  forgetMarketplacePictures();
  market.request.mockReset();
  market.strictRead.mockReset().mockResolvedValue({});
  market.marketplaceConfig.mockReset().mockReturnValue({ on: true, url: new URL("https://market.example.com/") });
  answers(PNG);
  list("pictures/1", "shots/a.webp", "packs/a/b/logo?version=1.0.0");
});
afterEach(() => forgetListed());

describe("pictureType", () => {
  it("knows PNG, JPEG and WebP by their first bytes, and nothing else", () => {
    expect([PNG, JPEG, WEBP].map(pictureType)).toEqual(["image/png", "image/jpeg", "image/webp"]);
    for (const no of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "<!doctype html>", "GIF89a", ""]) expect(pictureType(Buffer.from(no))).toBeNull();
  });
});

describe("marketplacePicture", () => {
  it("fetches a listed path from the Marketplace in effect, once, as bytes and within the size", async () => {
    const [a, b] = await Promise.all([marketplacePicture(owner, "pictures/1"), marketplacePicture(owner, "pictures/1")]);
    expect(a?.contentType).toBe("image/png");
    expect(b?.bytes).toEqual(PNG);
    await marketplacePicture(owner, "pictures/1");
    expect(market.request).toHaveBeenCalledTimes(1);
    expect(market.request).toHaveBeenCalledWith(new URL("https://market.example.com/pictures/1"), expect.objectContaining({ method: "GET", binary: true, maxBytes: LIMITS.bytesEach }));
  });

  it("takes the logo path with its version", async () => {
    expect(await marketplacePicture(owner, "packs/a/b/logo?version=1.0.0")).not.toBeNull();
  });

  it("refuses who does not manage Starter Kits, also a kept picture", async () => {
    await marketplacePicture(owner, "pictures/1");
    await expect(marketplacePicture({ role: "member", workspaceId: "w" } as never, "pictures/1")).rejects.toThrow("Not allowed");
  });

  it("fetches nothing that was not listed, is not a picture's path, or while the connection is off", async () => {
    for (const path of ["pictures/2", "https://elsewhere.example/a.png", "//elsewhere.example/a.png", "shots/../x.webp", "v1/packs", "", null, 3]) expect(await marketplacePicture(owner, path)).toBeNull();
    market.marketplaceConfig.mockReturnValue({ on: false, url: null });
    expect(await marketplacePicture(owner, "pictures/1")).toBeNull();
    market.marketplaceConfig.mockReturnValue({ on: true, url: new URL("https://other.example.com/") });
    expect(await marketplacePicture(owner, "pictures/1")).toBeNull();
    expect(market.request).not.toHaveBeenCalled();
  });

  it("sends no request when the stored settings cannot be read: the connection may be off", async () => {
    const { marketplaceConfig } = await vi.importActual<typeof import("./marketplace")>("./marketplace");
    market.marketplaceConfig.mockImplementation(marketplaceConfig);
    market.strictRead.mockRejectedValue(new Error("database away"));
    expect(await marketplacePicture(owner, "pictures/1")).toBeNull();
    expect(market.request).not.toHaveBeenCalled();
  });

  it("serves no SVG, no other content, nothing too large and no failed answer, and asks again only later", async () => {
    answers(Buffer.from("<svg/>"));
    expect(await marketplacePicture(owner, "pictures/1")).toBeNull();
    expect(await marketplacePicture(owner, "pictures/1")).toBeNull();
    expect(market.request).toHaveBeenCalledTimes(1);
    answers(PNG, 200, true);
    expect(await marketplacePicture(owner, "shots/a.webp")).toBeNull();
    forgetMarketplacePictures();
    answers(PNG, 404);
    expect(await marketplacePicture(owner, "shots/a.webp")).toBeNull();
    forgetMarketplacePictures();
    market.request.mockRejectedValue(new Error("down"));
    expect(await marketplacePicture(owner, "shots/a.webp")).toBeNull();
  });

  it("stops at a Workspace's fetches of an hour", async () => {
    const paths = Array.from({ length: LIMITS.fetchesAWorkspace + 1 }, (_, i) => `pictures/${i + 1}`);
    list(...paths);
    for (const p of paths) await marketplacePicture(owner, p);
    expect(market.request).toHaveBeenCalledTimes(LIMITS.fetchesAWorkspace);
  });
});
