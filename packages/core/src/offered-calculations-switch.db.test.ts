// The "Allow use in calculated Metrics" switch of an Offer against the real database (spec 0104 ticket 1, #2466; GLOSSARY: Offer,
// Offered Metric, Audit Log): off by default, who may set it, the entry in the source's Audit Log only, the refusals for a Trial or
// Practice Workspace, and the no-chain rule (an offered number is never offered on).
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { carriesInOffer } from "./offered-metrics";
import { makeOffer, setOfferAllowCalculations } from "./offers";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Zebra pipeline", unit: "EUR" });
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const targetMember = `t-${randomUUID()}`; people.push(targetMember);
  await must(db().from("profiles").insert({ id: targetMember, name: "Target member", role: "", color: "#000" }));
  await must(db().from("memberships").insert({ workspace_id: target, user_id: targetMember, role: "member" }));
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner }).select("*").single())) as { id: string; allow_calculations: boolean };
  const as = (id: string, role: Actor["role"]): Actor => ({ personId: id, workspaceId: src.id, role });
  return { src, owner, metric, target, targetMember, offerRow, as, srcOwner: as(owner, "owner") };
}
const entries = async (ws: string) => (await must(db().from("audit_events").select("*").eq("workspace_id", ws).eq("kind", "offer.calculations_changed"))) as Record<string, unknown>[];
const stored = async (id: string) => (await must(db().from("offers").select("allow_calculations").eq("id", id).single()))!.allow_calculations;

describe("the switch", () => {
  it("is off by default, also for an Offer made through makeOffer", async () => {
    const s = await setup();
    expect(s.offerRow.allow_calculations).toBe(false);
    const second = await s.src.metric(s.owner, { name: "Second", unit: "EUR" });
    const made = await makeOffer(s.srcOwner, { metricId: second.id, targetWorkspaceId: s.target });
    expect(await stored(made.offerId)).toBe(false);
  });

  it("is turned on and off by the maker, the Metric Owner and a Workspace Owner, with one entry each in the source's log only", async () => {
    const s = await setup();
    expect((await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true)).changed).toBe(true);
    expect(await stored(s.offerRow.id)).toBe(true);
    // Already as asked: nothing is written.
    expect((await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true)).changed).toBe(false);
    expect(await entries(s.src.id)).toHaveLength(1);
    // No entry in the target's log: the spec's decision 8 puts the switch in the source's log only.
    expect(await entries(s.target)).toHaveLength(0);
    expect((await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, false)).changed).toBe(true);
    expect(await entries(s.src.id)).toHaveLength(2);
    // A second Workspace Owner who did not make the Offer may turn it off (it only stops the future).
    const otherOwner = await s.src.person("owner");
    await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true);
    expect((await setOfferAllowCalculations(s.as(otherOwner, "owner"), s.offerRow.id, false)).changed).toBe(true);
    // The Metric Owner who is an Admin and not the maker.
    const admin = await s.src.person("admin");
    await must(db().from("metrics").update({ owner_id: admin }).eq("id", s.metric.id));
    expect((await setOfferAllowCalculations(s.as(admin, "admin"), s.offerRow.id, true)).changed).toBe(true);
    // The maker, now neither Metric Owner nor Owner, may still turn it off (it only stops the future) but not on.
    await must(db().from("metrics").update({ owner_id: otherOwner }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    expect((await setOfferAllowCalculations(s.as(s.owner, "member"), s.offerRow.id, false)).changed).toBe(true);
    await expect(setOfferAllowCalculations(s.as(s.owner, "member"), s.offerRow.id, true)).rejects.toBeInstanceOf(Forbidden);
  });

  it("is refused for a plain member, an Admin who does not own the Metric, a Guest, a person of the target and a key", async () => {
    const s = await setup();
    const member = await s.src.person("member"), admin = await s.src.person("admin"), guest = await s.src.person("guest");
    for (const who of [s.as(member, "member"), s.as(admin, "admin"), s.as(guest, "guest"), { personId: s.targetMember, workspaceId: s.target, role: "member" } as Actor]) {
      await expect(setOfferAllowCalculations(who, s.offerRow.id, true)).rejects.toBeInstanceOf(Forbidden);
    }
    // Turning off is also refused to them (and a person of the target has no Offer of its own here).
    await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true);
    for (const who of [s.as(member, "member"), s.as(admin, "admin"), s.as(guest, "guest"), { personId: s.targetMember, workspaceId: s.target, role: "member" } as Actor]) {
      await expect(setOfferAllowCalculations(who, s.offerRow.id, false)).rejects.toBeInstanceOf(Forbidden);
    }
    const key = (await actorForSecret((await createAccessKey(s.srcOwner, { name: "K", scopes: ["metrics:read"], expiresOn: inDays(5) })).secret)) as KeyActor;
    await expect(setOfferAllowCalculations(key as unknown as Actor, s.offerRow.id, false)).rejects.toBeInstanceOf(Forbidden);
    expect(await stored(s.offerRow.id)).toBe(true);
    // Bad shapes.
    await expect(setOfferAllowCalculations(s.srcOwner, "nope", true)).rejects.toBeInstanceOf(Error);
    await expect(setOfferAllowCalculations(s.srcOwner, s.offerRow.id, "yes")).rejects.toBeInstanceOf(Error);
    await expect(setOfferAllowCalculations(s.srcOwner, randomUUID(), true)).rejects.toBeInstanceOf(Forbidden);
  });

  it("does not change a withdrawn Offer, and is not turned on in a Trial Workspace (a Practice one is refused by the same ordinary-Workspace rule as Offers)", async () => {
    const s = await setup();
    await must(db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.target));
    await expect(setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true)).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("workspaces").update({ trial_ends_at: null }).eq("id", s.target));
    expect((await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true)).changed).toBe(true);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    await expect(setOfferAllowCalculations(s.srcOwner, s.offerRow.id, false)).rejects.toBeInstanceOf(Forbidden);
    // The database refuses a change of a withdrawn Offer too.
    expect((await db().from("offers").update({ allow_calculations: false }).eq("id", s.offerRow.id)).error?.code).toBe("ZF492");
  });

  it("the database function writes nothing for a bad event or an unchanged value", async () => {
    const s = await setup();
    expect((await db().rpc("set_offer_allow_calculations", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: false, p_source_event: null })).data).toBe(false);
    expect((await db().rpc("set_offer_allow_calculations", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: true, p_source_event: null })).error).not.toBeNull();
    expect(await stored(s.offerRow.id)).toBe(false);
    expect(await entries(s.src.id)).toHaveLength(0);
  });
});

describe("no chains", () => {
  it("refuses to offer on a Metric of another Workspace (an Offered Metric), whoever asks", async () => {
    const s = await setup();
    await setOfferAllowCalculations(s.srcOwner, s.offerRow.id, true);
    // The target's people see the source Metric only as an Offered Metric; its id is no Metric of the target.
    const targetOwner = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: targetOwner, name: "Target owner", role: "", color: "#000" }));
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", targetOwner); });
    await must(db().from("memberships").insert({ workspace_id: s.target, user_id: targetOwner, role: "owner" }));
    const third = randomUUID();
    const org = (await must(db().from("workspaces").select("organisation_id").eq("id", s.target).single()))!.organisation_id;
    await must(db().from("workspaces").insert({ id: third, name: "Third", organisation_id: org, accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(third); await db().from("workspaces").delete().eq("id", third); });
    await expect(makeOffer({ personId: targetOwner, workspaceId: s.target, role: "owner" }, { metricId: s.metric.id, targetWorkspaceId: third })).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("offers").select("id").eq("target_workspace_id", third)).data).toHaveLength(0);
  });

  it("refuses a calculated Metric over offered inputs, on making and on every read", () => {
    const plain = { total: undefined, reads_total: false, inputs_withheld: false };
    expect(carriesInOffer(plain)).toBe(true);
    expect(carriesInOffer({ ...plain, uses_offered_inputs: false })).toBe(true);
    expect(carriesInOffer({ ...plain, uses_offered_inputs: true })).toBe(false);
  });
});
