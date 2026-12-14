// Calculated Metrics over offered inputs: the Offer list and the Audit Log in both Workspaces (spec 0104 ticket 7; GLOSSARY: Offer, Audit Log).
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Actor } from "./actor";
import { db } from "./db";
import { recomputeCalculatedMetric } from "./calculated-values";
import { calculatedMetricsByOffer, markCalculationStopped, tellStoppedCalculations } from "./calculated-stop";
import { auditLog } from "./audit-log";
import { share } from "./sharing";
import { createDerivedMetric } from "./derived-metrics";
import { listOffersOfMetric, setOfferAllowCalculations, withdrawOffer } from "./offers";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 95).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

/** A source Workspace with an offered Metric (10, 20) and a target that accepts Offers, with its Owner and a calculated Metric over it. */
async function setup() {
  const src = await workspace("Alder dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Zebra pipeline", unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const targetId = randomUUID();
  await must(db().from("workspaces").insert({ id: targetId, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(targetId); await db().from("workspaces").delete().eq("id", targetId); if (people.length) await db().from("profiles").delete().in("id", people); });
  const add = async (role: "owner" | "guest") => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: targetId, user_id: id, role }));
    return { personId: id, workspaceId: targetId, role } as Actor;
  };
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: targetId, metric_id: metric.id, created_by: owner, allow_calculations: true, beyond_members: false }).select("*").single())) as { id: string };
  const member = await add("owner"), guest = await add("guest");
  const made = await createDerivedMetric(member, { name: "Doubled", formula: `{offered:${metric.id}} * 2` });
  const srcActor = { personId: owner, workspaceId: src.id, role: "owner" } as Actor;
  return { src, srcActor, metric, targetId, offerRow, member, guest, made };
}

const kinds = async (actor: Actor, kind: string) => (await auditLog(actor, { kind })).events.filter((e) => e.kind === kind);

describe("the Offer list counts calculations, never names them", () => {
  it("a live Offer says how many calculated Metrics rest on it; switching it off takes the number away", async () => {
    const s = await setup();
    let listed = await listOffersOfMetric(s.srcActor, s.metric.id);
    expect(listed[0].usedInCalculations).toBe(1);
    expect(JSON.stringify(listed)).not.toMatch(/Doubled/);
    await setOfferAllowCalculations(s.srcActor, s.offerRow.id, false);
    listed = await listOffersOfMetric(s.srcActor, s.metric.id);
    expect(listed[0].usedInCalculations).toBeNull();
  });
});

describe("both logs, counts and ids only", () => {
  it("the source's log says how many calculations stopped; the target's log has the making, the recalculation, the stop and a refused Share", async () => {
    const s = await setup();
    const made = await kinds(s.member, "offer.calculation_made");
    expect(made).toHaveLength(1);
    expect(made[0].details).toMatchObject({ inputs: [String(s.metric.id)] });
    await recomputeCalculatedMetric(s.made.id);
    expect((await kinds(s.member, "offer.calculation_recalculated"))[0].details).toMatchObject({ values: 2 });
    await expect(share(s.member, "metric", s.made.id, s.guest.personId, "viewer")).rejects.toThrow();
    expect((await kinds(s.member, "offer.calculation_share_refused"))[0].details).toMatchObject({ count: 1 });
    await withdrawOffer(s.srcActor, s.offerRow.id);
    await tellStoppedCalculations();
    expect((await kinds(s.member, "offer.calculation_stopped"))[0].details).toMatchObject({ reason: "Source withdrawn" });
    const stopped = await kinds(s.srcActor, "offer.calculations_stopped");
    expect(stopped).toHaveLength(1);
    expect(stopped[0].details).toMatchObject({ count: 1 });
    const theirs = JSON.stringify((await auditLog(s.srcActor, {})).events);
    expect(theirs).not.toMatch(/Doubled/);
  });
});

describe("the counts and the log keep to what happened (review lows of the Offer list ticket)", () => {
  it("the stopped count leaves out earlier stops, and a Metric of another Workspace is not counted", async () => {
    const s = await setup();
    const offer = { id: s.offerRow.id, metricId: s.metric.id, targetId: s.targetId };
    expect(await markCalculationStopped(s.made.id)).toBe(true);
    // Stopped now: counted when the change began a minute ago, not when it begins later (an earlier stop is someone else's).
    expect((await calculatedMetricsByOffer([offer], { since: Date.now() - 60_000 })).get(offer.id)).toBe(1);
    expect((await calculatedMetricsByOffer([offer], { since: Date.now() + 60_000 })).get(offer.id)).toBe(0);
    // The Offer's target is a different Workspace than the Metric's: nothing counts.
    expect((await calculatedMetricsByOffer([{ ...offer, targetId: randomUUID() }], { since: Date.now() - 60_000 })).get(offer.id)).toBe(0);
    expect((await calculatedMetricsByOffer([{ ...offer, targetId: randomUUID() }])).get(offer.id)).toBe(0);
  });

  it("the stop is logged in the target even when the Metric's Owner is no longer a member", async () => {
    const s = await setup();
    const other = await must(db().from("profiles").insert({ id: `t-${randomUUID()}`, name: "other owner", role: "", color: "#000" }).select("id").single()) as { id: string };
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", other.id); });
    await must(db().from("memberships").insert({ workspace_id: s.targetId, user_id: other.id, role: "owner" }));
    await must(db().from("memberships").delete().eq("workspace_id", s.targetId).eq("user_id", s.member.personId));
    await withdrawOffer(s.srcActor, s.offerRow.id);
    await tellStoppedCalculations();
    const actor = { personId: other.id, workspaceId: s.targetId, role: "owner" } as Actor;
    expect(await kinds(actor, "offer.calculation_stopped")).toHaveLength(1);
  });
});
