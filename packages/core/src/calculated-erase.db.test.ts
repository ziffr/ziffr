// Calculated Metrics over offered inputs: erase person and deletion in the source (spec 0104 ticket 6, decision 10; GLOSSARY: Offer, Derived Metric).
// An erased maker stops the calculation at once and the Owner is told in plain words; the source's Workspace or Metric deleted does the same. In
// every case the kept values stay (owner decision 2026-12-12: never deleted here), the writer takes no new one and the page shows the mark.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Actor } from "./actor";
import { db } from "./db";
import { calculatedJob, recomputeCalculatedMetric } from "./calculated-values";
import { CALCULATION_ERASED_NOTICE, CALCULATION_ERASED_WORDS, CALCULATION_STOPPED_WORDS } from "./calculated-words";
import { calculationStopWords, tellStoppedCalculations } from "./calculated-stop";
import { erasePerson } from "./erase-person";
import { makeOffer, setOfferAllowCalculations } from "./offers";
import { createDerivedMetric, resumeCalculatedMetric } from "./derived-metrics";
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
  await src.person("owner"); // a second Owner, so the maker may leave and be erased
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
  return { src, srcActor, owner, metric, targetId, offerRow, member, guest, made };
}

const stoppedRow = async (metricId: number) => (await must(db().from("metrics").select("calculation_stopped_at, calculation_stopped_why, calculation_stop_told_at").eq("id", metricId).single()))!;
const valueCount = async (metricId: number) => Number((await db().from("observations").select("id", { count: "exact", head: true }).eq("metric_id", metricId)).count);
const notices = async (ws: string, person: string) => (await must(db().from("deliveries").select("*").eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "notice"))) as unknown[];

describe("an erased maker stops the calculation and the kept values stay", () => {
  it("stops at once, keeps every value, writes nothing new, tells the Owner the plain words once, and refuses Resume while nothing serves", async () => {
    const s = await setup();
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(2);
    expect(await calculationStopWords(s.targetId, s.made.id)).toBeNull();
    const before = (await notices(s.targetId, s.member.personId)).length;
    await s.src.dropMember(s.owner);
    await erasePerson({ personId: s.owner });
    const row = await stoppedRow(s.made.id);
    expect(row.calculation_stopped_at).not.toBeNull();
    expect(row.calculation_stopped_why).toBe("erased");
    expect(await calculationStopWords(s.targetId, s.made.id)).toBe(CALCULATION_ERASED_WORDS);
    expect(CALCULATION_ERASED_WORDS).toMatch(/erased person's numbers stopped/);
    expect(CALCULATION_ERASED_WORDS + CALCULATION_ERASED_NOTICE).not.toMatch(/Alder|Company|Zebra/);
    await s.src.value(s.metric.id, "2026-03-01", 30).catch(() => {});
    await calculatedJob();
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    expect(await valueCount(s.made.id)).toBe(2);
    await tellStoppedCalculations();
    await tellStoppedCalculations();
    expect((await notices(s.targetId, s.member.personId)).length).toBe(before + 1);
    await expect(resumeCalculatedMetric(s.member, s.made.id)).rejects.toThrow();
    expect(await valueCount(s.made.id)).toBe(2);
  });

  it("the writer refuses an Offer with no maker even before the mark is set", async () => {
    const s = await setup();
    await must(db().from("offers").update({ created_by: null }).eq("id", s.offerRow.id));
    await must(db().from("metrics").update({ calculation_stopped_at: null, calculation_stopped_why: null }).eq("id", s.made.id));
    const direct = await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: [{ id: 1, period: "2026-01-01", value: 1, prev: null }] });
    expect(direct.data).toBe(0);
    expect(await valueCount(s.made.id)).toBe(0);
  });

  it("Resume clears the reason once the numbers are offered again by a person who stands behind them", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await s.src.dropMember(s.owner);
    await erasePerson({ personId: s.owner });
    const other = await s.src.person("owner");
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    await must(db().from("metrics").update({ owner_id: other }).eq("id", s.metric.id));
    const actor = { personId: other, workspaceId: s.src.id, role: "owner" } as Actor;
    const again = await makeOffer(actor, { metricId: s.metric.id, targetWorkspaceId: s.targetId });
    await setOfferAllowCalculations(actor, again.offerId, true);
    expect(await resumeCalculatedMetric(s.member, s.made.id)).toEqual({ resumed: true });
    expect((await stoppedRow(s.made.id)).calculation_stopped_why).toBeNull();
  });
});

describe("deletion in the source keeps the history", () => {
  it("the source Metric deleted: stopped as 'Source withdrawn', values stay", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("metrics").delete().eq("id", s.metric.id));
    expect((await stoppedRow(s.made.id)).calculation_stopped_why).toBeNull();
    expect(await calculationStopWords(s.targetId, s.made.id)).toBe(CALCULATION_STOPPED_WORDS);
    expect(await valueCount(s.made.id)).toBe(2);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
  });

  it("the source Workspace deleted: stopped as 'Source withdrawn', values stay", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("workspaces").delete().eq("id", s.src.id));
    expect((await stoppedRow(s.made.id)).calculation_stopped_at).not.toBeNull();
    expect(await calculationStopWords(s.targetId, s.made.id)).toBe(CALCULATION_STOPPED_WORDS);
    expect(await valueCount(s.made.id)).toBe(2);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
  });
});
