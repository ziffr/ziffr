// Marketplace card drawings against the database (spec 0072, GLOSSARY: Marketplace, Pack, Marketplace Key), the
// Marketplace stood in for: who is answered, that a file without a holding Signed Statement leaves a plain card, and
// that a kept Withdrawal counts for a drawing already kept.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { forgetStoredSettings } from "./settings-in-effect";
import { marketplaceTransport } from "./marketplace";
import { forgetMarketplaceDrawings, marketplaceDrawings } from "./marketplace-drawings";
import { rememberListed } from "./marketplace-listed";
import { PACK } from "./pack.test";
import { workspace } from "./test/db-fixtures";
import { testKeys } from "./test/marketplace-keys";

const keys = testKeys();
const file = JSON.stringify(PACK);
const asked = [{ packId: PACK.id, version: PACK.version }];
const request = marketplaceTransport.request;
const env = { ...process.env };
let answer: () => object = () => keys.version(file);
let fetches = 0;
const made: { cleanup: () => Promise<unknown> }[] = [];

const ws = async () => { const w = await workspace(); made.push(w); return w; };
const clear = async () => {
  await db().from("marketplace_withdrawals").delete().neq("pack_id", "");
  await db().from("marketplace_revoked_keys").delete().neq("key_id", "");
};

beforeEach(async () => {
  Object.assign(process.env, { ZIFFR_MARKETPLACE: "on", ZIFFR_MARKETPLACE_URL: "https://market.example.com", ZIFFR_MARKETPLACE_PUBLIC_KEY: `signing:${keys.publicKey}` });
  forgetStoredSettings();
  forgetMarketplaceDrawings();
  // As after a search that listed the Pack.
  rememberListed("https://market.example.com/", [{ id: PACK.id, version: PACK.version }]);
  await clear();
  fetches = 0;
  answer = () => keys.version(file);
  marketplaceTransport.request = async () => { fetches++; return { status: 200, body: JSON.stringify(answer()), tooBig: false }; };
});

afterAll(async () => {
  marketplaceTransport.request = request;
  process.env = env;
  forgetStoredSettings();
  await clear();
  for (const w of made) await w.cleanup();
});

describe("marketplaceDrawings", () => {
  it("draws a signed Starter Kit for Owners and Admins only", async () => {
    const w = await ws(); const ann = await w.person("owner"); const mia = await w.person("member");
    const [drawing] = await marketplaceDrawings(w.actor(ann), asked);
    expect(drawing?.picture?.body.widgets.length).toBeGreaterThan(0);
    await expect(marketplaceDrawings(w.actor(mia, "member"), asked)).rejects.toThrow(Forbidden);
  });

  it("leaves a plain card for a file another key signed", async () => {
    const w = await ws(); const ann = await w.person("owner");
    answer = () => testKeys().version(file);
    expect(await marketplaceDrawings(w.actor(ann), asked)).toEqual([null]);
  });

  it("counts a kept Withdrawal for a drawing kept before it, installed or not", async () => {
    const w = await ws(); const ann = await w.person("owner");
    expect((await marketplaceDrawings(w.actor(ann), asked))[0]).not.toBeNull();
    const said = keys.withdraws(PACK.id, 1);
    const { error } = await db().from("marketplace_withdrawals").insert({ pack_id: PACK.id, state: "withdrawn", reason: "It copied another Starter Kit.", sequence: 1, key_id: keys.id, signed_at: "2026-11-26T09:00:00Z", statement: said.statement, signature: said.signature, seen_at: new Date().toISOString() });
    expect(error).toBeNull();
    expect(await marketplaceDrawings(w.actor(ann), asked)).toEqual([null]);
    expect(fetches).toBe(1);
  });
});
