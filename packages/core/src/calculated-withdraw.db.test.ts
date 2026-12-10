// Calculated Metrics over offered inputs: withdrawal keeps the history and stops the future (spec 0104 ticket 4; GLOSSARY: Offer, Derived Metric).
// Every ending (withdrawn, switch off, source Metric deleted, Offers off) marks the Metric stopped, keeps its values, writes no new one (also not by
// a job run), tells the Owner once, shows the source only a count, and only the Owner's "Resume" brings it back.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Actor } from "./actor";
import { db } from "./db";
import { calculatedJob, recomputeCalculatedMetric } from "./calculated-values";
import { CALCULATION_STOPPED_WORDS } from "./calculated-words";
import { calculationStoppedAt, keptValuesByOffer, tellStoppedCalculations } from "./calculated-stop";
import { createDerivedMetric, resumeCalculatedMetric } from "./derived-metrics";
import { listOffersOfMetric, makeOffer, setOfferAllowCalculations, withdrawOffer } from "./offers";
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

const stoppedRow = async (metricId: number) => (await must(db().from("metrics").select("calculation_stopped_at, calculation_stop_told_at").eq("id", metricId).single()))!;
const valueCount = async (metricId: number) => Number((await db().from("observations").select("id", { count: "exact", head: true }).eq("metric_id", metricId)).count);
const noticeCount = async (ws: string, person: string) => Number((await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "notice")).count);

describe("withdrawal keeps the history and stops the future", () => {
  it("withdrawing the Offer marks the Metric stopped, keeps every value, and a job run writes nothing new", async () => {
    const s = await setup();
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(2);
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).toBeNull();
    expect(await withdrawOffer(s.srcActor, s.offerRow.id)).toEqual({ withdrawn: true });
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
    expect(await calculationStoppedAt(s.targetId, s.made.id)).not.toBeNull();
    await s.src.value(s.metric.id, "2026-03-01", 30);
    await s.src.value(s.metric.id, "2026-02-01", 99);
    await calculatedJob();
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    expect(await valueCount(s.made.id)).toBe(2);
    expect(CALCULATION_STOPPED_WORDS).not.toMatch(/Alder|Company/);
  });

  it("switching 'Allow use in calculated Metrics' off stops it; switching it on does not revive it, Resume does", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await setOfferAllowCalculations(s.srcActor, s.offerRow.id, false);
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
    await setOfferAllowCalculations(s.srcActor, s.offerRow.id, true);
    await s.src.value(s.metric.id, "2026-03-01", 30);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    expect(await valueCount(s.made.id)).toBe(2);
    expect(await resumeCalculatedMetric(s.member, s.made.id)).toEqual({ resumed: true });
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).toBeNull();
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(1);
    expect(await valueCount(s.made.id)).toBe(3);
    expect(await resumeCalculatedMetric(s.member, s.made.id)).toEqual({ resumed: false });
  });

  it("the source Metric deleted ends the Offer: the Metric stops and keeps its values", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("metrics").delete().eq("id", s.metric.id));
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
    expect(await valueCount(s.made.id)).toBe(2);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
  });

  it("Offers switched off for the Installation stop it on its next run, keeping the values", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "false" }));
    expect((await recomputeCalculatedMetric(s.made.id)).reason).toBe("not-live");
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
    expect(await valueCount(s.made.id)).toBe(2);
  });

  it("an archived source Metric only pauses: it is not marked stopped", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.metric.id));
    await recomputeCalculatedMetric(s.made.id);
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).toBeNull();
  });

  it("the database writer refuses a stopped Metric, also for a job that read before the ending", async () => {
    const s = await setup();
    await must(db().from("metrics").update({ calculation_stopped_at: new Date().toISOString() }).eq("id", s.made.id));
    const direct = await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: [{ period_start: "2026-01-01", value: 1 }] });
    expect(direct.data).toBe(0);
  });
});

describe("telling, resuming and what the source sees", () => {
  it("tells the Metric Owner once", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    const before = await noticeCount(s.targetId, s.member.personId);
    await withdrawOffer(s.srcActor, s.offerRow.id);
    expect(await tellStoppedCalculations()).toBeGreaterThanOrEqual(1);
    expect(await noticeCount(s.targetId, s.member.personId)).toBe(before + 1);
    expect((await stoppedRow(s.made.id)).calculation_stop_told_at).not.toBeNull();
    await tellStoppedCalculations();
    await calculatedJob();
    expect(await noticeCount(s.targetId, s.member.personId)).toBe(before + 1);
  });

  it("a re-made Offer does not revive it; Resume does, only when every input is served, and not for a Guest", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await withdrawOffer(s.srcActor, s.offerRow.id);
    await expect(resumeCalculatedMetric(s.member, s.made.id)).rejects.toThrow();
    const again = await makeOffer(s.srcActor, { metricId: s.metric.id, targetWorkspaceId: s.targetId });
    await setOfferAllowCalculations(s.srcActor, again.offerId, true);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    await expect(resumeCalculatedMetric(s.guest, s.made.id)).rejects.toThrow();
    expect(await resumeCalculatedMetric(s.member, s.made.id)).toEqual({ resumed: true });
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).toBeNull();
  });

  it("the writer locks the Offers before the Metric, and withdrawing works while a Metric cannot be marked", async () => {
    const dir = new URL("../../../supabase/migrations/", import.meta.url);
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("20270612120000_calculation_stop_lock_order.sql", dir), "utf8");
    const writer = src.slice(src.indexOf("function write_calculated_values"));
    expect(writer.indexOf("from offers o where o.target_workspace_id = p_workspace for share")).toBeGreaterThan(-1);
    expect(writer.indexOf("for share")).toBeLessThan(writer.indexOf("from metrics where id = p_metric and workspace_id = p_workspace for update"));
    expect(src).toMatch(/exception when others then\s+raise warning/);
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    expect(await withdrawOffer(s.srcActor, s.offerRow.id)).toEqual({ withdrawn: true });
    expect(await valueCount(s.made.id)).toBe(2);
  });

  it("Resume puts the mark back when an Offer ended right after it", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await withdrawOffer(s.srcActor, s.offerRow.id);
    const again = await makeOffer(s.srcActor, { metricId: s.metric.id, targetWorkspaceId: s.targetId });
    await setOfferAllowCalculations(s.srcActor, again.offerId, true);
    expect(await resumeCalculatedMetric(s.member, s.made.id)).toEqual({ resumed: true });
    await withdrawOffer(s.srcActor, again.offerId);
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
  });

  it("the kept count leaves out values written after the Offer ended", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    expect((await keptValuesByOffer([{ id: s.offerRow.id, endedAt: new Date(Date.now() - 3_600_000).toISOString() }])).get(s.offerRow.id)).toBe(0);
  });

  it("the source sees only a count of kept values once the Offer ended, and learns no name", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    expect((await keptValuesByOffer([{ id: s.offerRow.id, endedAt: new Date(Date.now() + 60_000).toISOString() }])).get(s.offerRow.id)).toBe(2);
    expect((await listOffersOfMetric(s.srcActor, s.metric.id))[0].keptValues).toBeNull();
    await withdrawOffer(s.srcActor, s.offerRow.id);
    const listed = await listOffersOfMetric(s.srcActor, s.metric.id);
    expect(listed[0].keptValues).toBe(2);
    expect(JSON.stringify(listed)).not.toMatch(/Doubled/);
  });
});
