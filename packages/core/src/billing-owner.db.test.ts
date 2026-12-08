// The Billing Owner against the real database (spec 0081, ticket #1886): who pays for Feature Access is recorded and moves
// only by an offer the other Owner accepts; ownership and role changes never move it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { acceptBilling, billingOwnerOf, billingState, cancelBillingOffer, declineBilling, offerBilling, workspacesPaidBy, billingOwnerName } from "./billing-owner";
import { db } from "./db";
import { assertFeature, FeatureUnavailable, setCloudFeatureAccount } from "./feature-access";
import { setRole, transferOwnership } from "./invitations";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace("Billing"); cleanups.push(w.cleanup); return w; }
const pays = (account: string) => setCloudFeatureAccount(caller, { account, size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
const on = async (w: Awaited<ReturnType<typeof ws>>, who: string, role: "owner" | "admin" | "member" = "owner") => assertFeature(w.actor(who, role), "release_lists").then(() => true, (e) => { if (e instanceof FeatureUnavailable) return false; throw e; });

describe("Billing Owner", () => {
  it("is the creator, the first Owner, and stays when another Owner is promoted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    expect(await billingOwnerOf(w.id)).toBe(sara);
    await pays(sara);
    await setRole(w.actor(sara), ben, "owner");
    expect(await billingOwnerOf(w.id)).toBe(sara);
    expect(await on(w, ben)).toBe(true);
  });

  it("is not moved by promoting a Member whose own account pays, nor by a transfer of ownership", async () => {
    const w = await ws(); const free = await w.person("owner"); const paid = await w.person("member");
    await pays(paid);
    expect(await on(w, free)).toBe(false);
    await setRole(w.actor(free), paid, "owner");
    expect(await billingOwnerOf(w.id)).toBe(free);
    expect(await on(w, free)).toBe(false);
    const w2 = await ws(); const a = await w2.person("owner"); const b = await w2.person("member");
    await transferOwnership(w2.actor(a), b);
    // The former Owner is an Admin now: billing is cleared, not handed to the new Owner.
    expect((await db().from("workspace_billing").select("billing_owner_id").eq("workspace_id", w2.id).single()).data!.billing_owner_id).toBeNull();
  });

  it("is not revived when a former Billing Owner becomes an Owner again", async () => {
    const w = await ws(); const a = await w.person("owner"); const b = await w.person("member");
    await transferOwnership(w.actor(a), b);
    await setRole(w.actor(b), a, "owner");
    expect(await billingOwnerOf(w.id)).toBeNull();
    const w2 = await ws(); const c = await w2.person("owner"); const d = await w2.person("owner");
    await setRole(w2.actor(d), c, "admin");
    await setRole(w2.actor(d), c, "owner");
    expect(await billingOwnerOf(w2.id)).toBeNull();
    // Removed, then added back as an Owner.
    const w3 = await ws(); const e = await w3.person("owner"); await w3.person("owner");
    await db().from("memberships").delete().eq("workspace_id", w3.id).eq("user_id", e);
    await db().from("memberships").insert({ workspace_id: w3.id, user_id: e, role: "owner" });
    expect(await billingOwnerOf(w3.id)).toBeNull();
    expect((await db().from("workspace_billing").select("billing_owner_id").eq("workspace_id", w3.id).single()).data!.billing_owner_id).toBeNull();
  });

  it("clears an offer to a person who stops being an Owner", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner");
    await offerBilling(w.actor(sara), ola);
    await setRole(w.actor(sara), ola, "member");
    expect((await billingState(w.actor(sara))).pendingId).toBeNull();
    await setRole(w.actor(sara), ola, "owner");
    await expect(acceptBilling(w.actor(ola))).rejects.toBeInstanceOf(Forbidden);
    expect(await billingOwnerOf(w.id)).toBe(sara);
  });

  it("writes an offer only over the Billing Owner that was read", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner");
    // An accept landed after the read: the expected Billing Owner (sara) is stale.
    await offerBilling(w.actor(sara), ola); await acceptBilling(w.actor(ola));
    const stale = await db().rpc("workspace_billing_offer", { p_workspace: w.id, p_expected: sara, p_pending: sara });
    expect(stale.data).toBe(false);
    expect(await billingState(w.actor(ola))).toEqual({ billingOwnerId: ola, billingOwnerIsOwner: true, pendingId: null });
    const fresh = await db().rpc("workspace_billing_offer", { p_workspace: w.id, p_expected: ola, p_pending: sara });
    expect(fresh.data).toBe(true);
    expect((await billingState(w.actor(ola))).pendingId).toBe(sara);
  });

  it("answers off for gated features once the Billing Owner is not an Owner, until a new one accepted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner");
    await pays(sara); await pays(ola);
    await setRole(w.actor(ola), sara, "member");
    expect(await billingOwnerOf(w.id)).toBeNull();
    expect(await on(w, ola)).toBe(false);
    // No Billing Owner: any Owner may offer, and only the one offered takes it.
    await offerBilling(w.actor(ola), ola);
    expect(await on(w, ola)).toBe(false);
    await acceptBilling(w.actor(ola));
    expect(await billingOwnerOf(w.id)).toBe(ola);
    expect(await on(w, ola)).toBe(true);
  });

  it("moves by an offer and its acceptance, and the offer is cleared", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner");
    await offerBilling(w.actor(sara), ola);
    expect((await billingState(w.actor(sara))).pendingId).toBe(ola);
    expect(await billingOwnerOf(w.id)).toBe(sara);
    await acceptBilling(w.actor(ola));
    expect(await billingState(w.actor(ola))).toEqual({ billingOwnerId: ola, billingOwnerIsOwner: true, pendingId: null });
  });

  it("can be declined or withdrawn, and then nobody can accept it", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner");
    await offerBilling(w.actor(sara), ola); await declineBilling(w.actor(ola));
    await expect(acceptBilling(w.actor(ola))).rejects.toBeInstanceOf(Forbidden);
    await offerBilling(w.actor(sara), ola); await cancelBillingOffer(w.actor(sara));
    await expect(acceptBilling(w.actor(ola))).rejects.toBeInstanceOf(Forbidden);
    expect(await billingOwnerOf(w.id)).toBe(sara);
  });

  it("refuses a non-Owner, a target who is not an Owner, another Owner offering, and an accept by someone not offered", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ola = await w.person("owner"); const ben = await w.person("member"); const ad = await w.person("admin");
    await expect(offerBilling(w.actor(ben, "member"), ola)).rejects.toBeInstanceOf(Forbidden);
    await expect(offerBilling(w.actor(ad, "admin"), ola)).rejects.toBeInstanceOf(Forbidden);
    await expect(offerBilling(w.actor(sara), ben)).rejects.toBeInstanceOf(Forbidden);
    await expect(offerBilling(w.actor(ola), ola)).rejects.toBeInstanceOf(Forbidden);
    await offerBilling(w.actor(sara), ola);
    await expect(acceptBilling(w.actor(sara))).rejects.toBeInstanceOf(Forbidden);
    await expect(acceptBilling(w.actor(ben, "member"))).rejects.toBeInstanceOf(Forbidden);
    // An offered Owner who stopped being an Owner cannot accept.
    await w.setRole(ola, "member");
    await expect(acceptBilling(w.actor(ola))).rejects.toBeInstanceOf(Forbidden);
    expect(await billingOwnerOf(w.id)).toBe(sara);
  });

  it("is only ever set for the first Owner of a Workspace (the earlier Owner, as the backfill did)", async () => {
    const w = await ws(); const first = await w.person("owner"); await w.person("owner");
    expect((await db().from("workspace_billing").select("billing_owner_id").eq("workspace_id", w.id).single()).data!.billing_owner_id).toBe(first);
    // The backfill's rule: the earliest Owner by joining, then by id, over a Workspace with no row.
    await db().from("workspace_billing").delete().eq("workspace_id", w.id);
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("role", "owner").order("created_at").order("user_id").limit(1);
    expect(data![0].user_id).toBeTruthy();
  });
});

describe("the Workspaces a person pays for", () => {
  it("lists only their own, while they are still an Owner, with name and Metric count only", async () => {
    const mine = await ws(); const second = await ws(); const theirs = await ws();
    const sara = await mine.person("owner"); await second.person("owner"); const ola = await theirs.person("owner");
    await mine.metric(sara);
    // Sara also pays for a second Workspace, and is a plain Owner of Ola's, which Ola pays for.
    await db().from("memberships").insert([{ workspace_id: second.id, user_id: sara, role: "owner" }, { workspace_id: theirs.id, user_id: sara, role: "owner" }]);
    await db().from("workspace_billing").update({ billing_owner_id: sara }).eq("workspace_id", second.id);
    const list = await workspacesPaidBy(mine.actor(sara, "owner"));
    expect(list.map((w) => Object.keys(w).sort())).toEqual([["metrics", "name"], ["metrics", "name"]]);
    expect(list.map((w) => w.metrics).sort()).toEqual([0, 1]);
    expect(await workspacesPaidBy(theirs.actor(ola, "owner"))).toHaveLength(1);
    // No longer an Owner of the second: it is gone.
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", second.id).eq("user_id", sara);
    expect(await workspacesPaidBy(mine.actor(sara, "owner"))).toHaveLength(1);
    // No longer a member at all (another Owner stays: a Workspace keeps one).
    await mine.person("owner");
    await db().from("memberships").delete().eq("workspace_id", mine.id).eq("user_id", sara);
    expect(await workspacesPaidBy(theirs.actor(sara, "owner"))).toEqual([]);
  });

  it("is never given to a key or in the demo, and who pays only to Owners and Admins", async () => {
    const w = await ws();
    const sara = await w.person("owner"); const ada = await w.person("admin"); const mo = await w.person("member");
    const key = { ...w.actor(sara, "owner"), key: { id: "k", scopes: [] } } as never;
    await expect(workspacesPaidBy(key)).rejects.toThrow(Forbidden);
    await expect(workspacesPaidBy({ ...w.actor(sara, "owner"), workspaceId: DEMO_WORKSPACE_ID })).rejects.toThrow(Forbidden);
    expect(await billingOwnerName(w.actor(ada, "admin"))).toEqual(expect.any(String));
    await expect(billingOwnerName(w.actor(mo, "member"))).rejects.toThrow(Forbidden);
    await expect(billingOwnerName(key)).rejects.toThrow(Forbidden);
  });
});
