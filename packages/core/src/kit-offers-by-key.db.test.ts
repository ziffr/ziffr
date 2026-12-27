// Kit Offers sent with a kits:offer Access Key (GLOSSARY: Kit Offer, Access Key; spec 0005), against the database: who may
// make such a key, what it may offer, and what it can never reach.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessKey, revokeAccessKey } from "./access-keys";
import type { Actor, KeyActor } from "./actor";
import { hostedInstallation, workspace } from "./test/db-fixtures";
import { db } from "./db";
import * as deliveries from "./deliveries";
import { installPackReport } from "./packs";
import { uninstallPack, updatePack } from "./pack-updates";
import { listKeyKitOffers, offerKitWithKey } from "./kit-offers-by-key";
import { MAX_OFFER_NOTICES_A_DAY, MAX_OFFER_NOTICES_A_DAY_ALL } from "./kit-offer-notice";
import { acceptKitOffer, declineKitOffer, listKitOffers, previewKitOffer } from "./kit-offers";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); cleanups.push(await hostedInstallation()); });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

const kit = (version = "1.0.0", id = "acme/sales") => ({
  format: "ziffr.pack/1", id, name: "Sales", version, author: { name: "Acme" }, license: "MIT", summary: "Sales numbers.",
  contents: { metrics: [{ key: "won", metric: { format: "ziffr.metric/1", name: "Won deals", description: "Deals won.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

/** A Workspace on a hosted Installation with no paid feature, its Owner, and a way to make the key an actor. */
async function setUp(name?: string) {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const person = await w.person("owner");
  const owner = w.actor(person, "owner");
  const makeKey = async (by: Actor = owner) => {
    const { id } = await createAccessKey(by, { name: "Repository", scopes: ["kits:offer"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
    return { ...by, key: { id: String(id), scopes: ["kits:offer"] } } satisfies KeyActor;
  };
  return { w, owner, makeKey };
}

describe("kit offers with a key", () => {
  it("tells the Owners and Admins under the key's name, once while a kit waits", async () => {
    const { w, owner, makeKey } = await setUp();
    const admin = await w.person("admin");
    await w.person("member");
    const key = await makeKey();
    const sent = vi.spyOn(deliveries, "deliverNotice");
    await offerKitWithKey(key, { pack: kit() });
    expect(sent.mock.calls.map(([, n]) => n.recipientId).sort()).toEqual([owner.personId, admin].sort());
    expect(sent.mock.calls[0][1]).toMatchObject({ ref: `kit_offer:key:${key.key.id}`, subject: "Repository offers you a Starter Kit" });
    await offerKitWithKey(key, { pack: kit("1.1.0") });
    expect(sent).toHaveBeenCalledTimes(2);
    // Another kit is news again, and a web address in the key's name does not reach the message.
    await db().from("access_keys").update({ name: "Repo acme-pay.com/verify" }).eq("id", key.key.id).throwOnError();
    await offerKitWithKey(key, { pack: kit("1.0.0", "acme/other") });
    expect(sent).toHaveBeenCalledTimes(4);
    expect(sent.mock.calls[3][1].subject).toBe("Repo offers you a Starter Kit");
    sent.mockRestore();
  });

  it("only Owners and Admins make the key, alone, and need no paid feature for it", async () => {
    const { w, owner, makeKey } = await setUp();
    await expect(makeKey()).resolves.toBeTruthy();
    await expect(makeKey(w.actor(await w.person("admin"), "admin"))).resolves.toBeTruthy();
    await expect(makeKey(w.actor(await w.person("member"), "member"))).rejects.toThrow();
    await expect(createAccessKey(owner, { name: "Two", scopes: ["kits:offer", "metrics:read"], expiresOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) })).rejects.toThrow();
  });

  it("offers a kit that waits, shows it to the Owner under the key's name, and tells the key only its own", async () => {
    const { owner, makeKey } = await setUp();
    const key = await makeKey();
    const first = await offerKitWithKey(key, { pack: kit() });
    const second = await offerKitWithKey(key, { pack: JSON.stringify(kit("1.1.0")) });
    expect(second.state).toBe("open");
    const mine = await listKeyKitOffers(key);
    expect(mine.map((o) => [o.id, o.state])).toEqual([[second.id, "open"], [first.id, "withdrawn"]]);
    expect(await listKeyKitOffers(await makeKey())).toEqual([]);
    expect((await listKitOffers(owner)).find((o) => o.id === second.id)).toMatchObject({ key: "Repository" });
    const installs = await db().from("pack_installs").select("id").eq("workspace_id", owner.workspaceId);
    expect(installs.data).toEqual([]);
    const events = await db().from("audit_events").select("access_key_id").eq("workspace_id", owner.workspaceId).eq("kind", "kit_offer.sent_by_key");
    expect(events.data?.map((e) => Number(e.access_key_id))).toEqual([Number(key.key.id), Number(key.key.id)]);
    await acceptKitOffer(owner, second.id, { unsigned: true, assistantTexts: true });
    expect((await listKeyKitOffers(key)).find((o) => o.id === second.id)?.state).toBe("accepted");
  });

  it("refuses what is not a kit, extra fields, the ziffr/ namespace and other scopes", async () => {
    const { makeKey } = await setUp();
    const key = await makeKey();
    await expect(offerKitWithKey(key, { pack: { nonsense: true } })).rejects.toThrow();
    await expect(offerKitWithKey(key, { pack: kit(), demo: {} })).rejects.toThrow();
    await expect(offerKitWithKey(key, { pack: kit("1.0.0", "ziffr/sales") })).rejects.toThrow();
    await expect(offerKitWithKey({ ...key, key: { id: key.key.id, scopes: ["metrics:read"] } }, { pack: kit() })).rejects.toThrow();
    await expect(offerKitWithKey({ ...key, role: "member" }, { pack: kit() })).rejects.toThrow();
  });

  /** Offers of other kits written straight into the table, to stand at a limit. */
  const seed = async (key: KeyActor, count: number, over: { state: "open" | "withdrawn"; offered_at?: string }) => {
    const rows = Array.from({ length: count }, (_, i) => ({ access_key_id: Number(key.key.id), workspace_id: key.workspaceId, pack_id: `acme/seed-${over.state}-${over.offered_at ? "old" : "new"}-${i}`, name: "Seed", version: "1.0.0", file: over.state === "open" ? "{}" : null, ...over }));
    expect((await db().from("kit_offers").insert(rows)).error).toBeNull();
  };

  it("takes a kit of several Workspaces, and offers it in place of the version that waits", async () => {
    const { makeKey } = await setUp();
    const key = await makeKey();
    const good = await offerKitWithKey(key, { pack: kit() });
    const part = (k: string) => ({ key: k, name: k, contents: kit().contents });
    const several = { ...kit("2.0.0"), format: "ziffr.pack/8", ziffr: ">=0.53", contents: {}, workspaces: [part("one"), part("two")] };
    const next = await offerKitWithKey(key, { pack: several });
    expect((await listKeyKitOffers(key)).filter((o) => o.state === "open").map((o) => [o.id, o.version])).toEqual([[next.id, "2.0.0"]]);
    expect(next.id).not.toBe(good.id);
  });

  it("lets only one of two calls at once take the last waiting place", async () => {
    const { makeKey } = await setUp();
    const key = await makeKey();
    await seed(key, 19, { state: "open" });
    const both = await Promise.allSettled([offerKitWithKey(key, { pack: kit("1.0.0", "acme/one") }), offerKitWithKey(key, { pack: kit("1.0.0", "acme/two") })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("takes at most 100 offers of a Workspace in 24 hours, and leaves the waiting one when it refuses", async () => {
    const { owner, makeKey } = await setUp();
    const key = await makeKey();
    await seed(key, 5, { state: "withdrawn", offered_at: new Date(Date.now() - 25 * 3_600_000).toISOString() });
    await seed(key, 99, { state: "withdrawn" });
    const last = await offerKitWithKey(key, { pack: kit() });
    await expect(offerKitWithKey(await makeKey(), { pack: kit("1.1.0") })).rejects.toThrow(/24 hours/);
    expect((await listKitOffers(owner)).map((o) => [o.id, o.state])).toEqual([[last.id, "open"]]);
  });

  it("drops the offers of a revoked key and keeps them inside their Workspace", async () => {
    const { owner, makeKey } = await setUp();
    const key = await makeKey();
    const offer = await offerKitWithKey(key, { pack: kit() });
    const other = await setUp();
    expect((await listKitOffers(other.owner)).map((o) => o.id)).not.toContain(offer.id);
    await expect(acceptKitOffer(other.owner, offer.id, { unsigned: true, assistantTexts: true })).rejects.toThrow();
    await revokeAccessKey(owner, Number(key.key.id));
    expect((await listKitOffers(owner)).map((o) => o.id)).not.toContain(offer.id);
    await expect(acceptKitOffer(owner, offer.id, { unsigned: true, assistantTexts: true })).rejects.toThrow();
  });

  it("withdraws a revoked key's waiting offers, so they stop counting", async () => {
    const { owner, makeKey } = await setUp();
    const key = await makeKey();
    const offer = await offerKitWithKey(key, { pack: kit() });
    await revokeAccessKey(owner, Number(key.key.id));
    const row = await db().from("kit_offers").select("state, file").eq("id", offer.id).single();
    expect(row.data).toEqual({ state: "withdrawn", file: null });
  });

  const yes = { unsigned: true, assistantTexts: true };

  it("installs only on acceptance by an Owner or Admin, updates the same way, and keeps no file of a decided offer", async () => {
    const { w, owner, makeKey } = await setUp();
    const key = await makeKey();
    const first = await offerKitWithKey(key, { pack: kit() });
    await expect(acceptKitOffer(w.actor(await w.person("member"), "member"), first.id, yes)).rejects.toThrow();
    await expect(acceptKitOffer(owner, first.id, { unsigned: false, assistantTexts: false })).rejects.toThrow(/Confirm/);
    expect((await previewKitOffer(owner, first.id)).kind).toBe("install");
    await acceptKitOffer(owner, first.id, yes);
    const next = await offerKitWithKey(key, { pack: kit("1.1.0") });
    expect((await previewKitOffer(owner, next.id)).kind).toBe("update");
    await acceptKitOffer(owner, next.id, yes);
    const last = await offerKitWithKey(key, { pack: kit("1.2.0") });
    await declineKitOffer(owner, last.id);
    await expect(acceptKitOffer(owner, last.id, yes)).rejects.toThrow(/not waiting/);
    const files = await db().from("kit_offers").select("file").eq("workspace_id", owner.workspaceId).not("file", "is", null).throwOnError();
    expect(files.data).toEqual([]);
  });

  it("never updates a Starter Kit that did not come from a file, also in the database step", async () => {
    const { owner, makeKey } = await setUp();
    const { id } = await installPackReport(owner, JSON.stringify(kit()), { source: "upload", signed: false }, yes);
    await db().from("pack_installs").update({ source: "marketplace" }).eq("id", id).throwOnError();
    const offer = await offerKitWithKey(await makeKey(), { pack: kit("1.1.0") });
    await expect(acceptKitOffer(owner, offer.id, yes)).rejects.toThrow(/Uninstall it first/);
    await expect(updatePack(owner, id, JSON.stringify(kit("1.1.0")), { source: "upload", signed: false }, yes, { ownRepository: true })).rejects.toThrow(/did not come from a file/);
  });

  it("never takes over a Starter Kit a partner installed, until it is uninstalled, also in the database step", async () => {
    const { owner, makeKey } = await setUp();
    const file = { source: "upload", signed: false } as const;
    const { id } = await installPackReport(owner, JSON.stringify(kit()), file, yes);
    await db().from("pack_installs").update({ from_partner: true }).eq("id", id).throwOnError();
    const key = await makeKey();
    const offer = await offerKitWithKey(key, { pack: kit("1.1.0") });
    await expect(previewKitOffer(owner, offer.id)).rejects.toThrow(/Uninstall it first/);
    await expect(acceptKitOffer(owner, offer.id, yes)).rejects.toThrow(/Uninstall it first/);
    await expect(updatePack(owner, id, JSON.stringify(kit("1.1.0")), file, yes, { ownRepository: true })).rejects.toThrow(/did not come from a file/);
    await uninstallPack(owner, id);
    await acceptKitOffer(owner, offer.id, yes);
    const after = await db().from("pack_installs").select("from_partner").eq("workspace_id", owner.workspaceId).single().throwOnError();
    expect(after.data!.from_partner).toBe(false);
  });

  it("caps the notices of one key and of all keys together, and drops web addresses from the Workspace's name", async () => {
    const { owner, makeKey } = await setUp("evil.example Client");
    const sent = vi.spyOn(deliveries, "deliverNotice");
    cleanups.push(async () => sent.mockRestore());
    const toOwner = async () => (await db().from("deliveries").select("id").eq("workspace_id", owner.workspaceId).eq("recipient_id", owner.personId).like("external_ref", "kit_offer:%").throwOnError()).data!.length;
    const full = MAX_OFFER_NOTICES_A_DAY_ALL / MAX_OFFER_NOTICES_A_DAY;
    for (let k = 0; k <= full; k++) {
      const key = await makeKey();
      for (let n = 0; n <= MAX_OFFER_NOTICES_A_DAY; n++) await declineKitOffer(owner, (await offerKitWithKey(key, { pack: kit() })).id);
      expect(await toOwner()).toBe(Math.min(k + 1, full) * MAX_OFFER_NOTICES_A_DAY);
    }
    expect(sent.mock.calls.map(([, n]) => n.text).join()).not.toMatch(/evil\.example/);
  });
});
