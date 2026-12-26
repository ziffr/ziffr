// Kit Offers sent with a kits:offer Access Key (GLOSSARY: Kit Offer, Access Key; spec 0005), against the database: who may
// make such a key, what it may offer, and what it can never reach.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessKey, revokeAccessKey } from "@ziffr/core/access-keys";
import type { Actor, KeyActor } from "@ziffr/core/actor";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { db } from "@ziffr/core/db";
import * as deliveries from "@ziffr/core/deliveries";
import { installPackReport } from "@ziffr/core/packs";
import { updatePack } from "@ziffr/core/pack-updates";
import { listKeyKitOffers, offerKitWithKey } from "./key-offers";
import { acceptKitOffer, listKitOffers } from "./offers";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); cleanups.push(await hostedInstallation()); });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });

const kit = (version = "1.0.0", id = "acme/sales") => ({
  format: "ziffr.pack/1", id, name: "Sales", version, author: { name: "Acme" }, license: "MIT", summary: "Sales numbers.",
  contents: { metrics: [{ key: "won", metric: { format: "ziffr.metric/1", name: "Won deals", description: "Deals won.", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

/** A Workspace with Kit Tools, its Owner, and a way to make the key an actor. */
async function setUp(tools = true) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const person = await w.person("owner");
  const owner = w.actor(person, "owner");
  if (tools) await setCloudFeatureOrganisation({ cloud: true } as never, await organisationIdOf(owner.workspaceId), { size: null, overrides: [{ key: "kit_tools", value: true, reason: "test", endsAt: null }] });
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

  it("only Owners and Admins of a Workspace with Kit Tools make the key, alone", async () => {
    const { w, owner, makeKey } = await setUp();
    await expect(makeKey()).resolves.toBeTruthy();
    await expect(makeKey(w.actor(await w.person("admin"), "admin"))).resolves.toBeTruthy();
    await expect(makeKey(w.actor(await w.person("member"), "member"))).rejects.toThrow();
    await expect(createAccessKey(owner, { name: "Two", scopes: ["kits:offer", "metrics:read"], expiresOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) })).rejects.toThrow();
    const without = await setUp(false);
    await expect(without.makeKey()).rejects.toThrow();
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
    expect((await listKitOffers(owner)).find((o) => o.id === second.id)).toMatchObject({ partner: "Repository", viaKey: true });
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

  it("never updates a partner's Starter Kit, also after the Kit Connection is gone", async () => {
    const { owner, makeKey } = await setUp();
    const partner = await workspace("Agency");
    cleanups.push(partner.cleanup);
    const connection = await db().from("kit_connections").insert({ workspace_id: owner.workspaceId, partner_workspace_id: partner.id }).select("id").single();
    const yes = { unsigned: true, assistantTexts: true };
    const { id } = await installPackReport(owner, JSON.stringify(kit()), { source: "upload", signed: false }, yes, connection.data!.id as string);
    await db().from("kit_connections").delete().eq("id", connection.data!.id);
    const offer = await offerKitWithKey(await makeKey(), { pack: kit("1.1.0") });
    await expect(acceptKitOffer(owner, offer.id, yes)).rejects.toThrow(/Uninstall it first/);
    // The same refusal holds in the database step itself.
    await expect(updatePack(owner, id, JSON.stringify(kit("1.1.0")), { source: "upload", signed: false }, yes, { ownRepository: true })).rejects.toThrow(/did not come from a file/);
  });
});
