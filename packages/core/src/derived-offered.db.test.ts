// A calculated Metric over offered inputs against the real database (spec 0104 ticket 2; GLOSSARY: Derived Metric, Offered Metric, Offer):
// made only where the Offer's switch is on, one answer that names nothing otherwise, the limits, no use in a Practice, Trial or demo Workspace,
// no Share beyond the members while an Offer lacks Beyond members, and the chain rule (such a Metric is never offered on or served).
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Refused, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { actorForKey, createAccessKey } from "./access-keys";
import { createMetricWithKey, updateMetricWithKey } from "./api-metrics";
import { createDashboard, placeWidget } from "./dashboards";
import { createDerivedMetric, setMetricFormula } from "./derived-metrics";
import { MAX_OFFERED_INPUTS } from "./derived-offered";
import { readOfferedMetrics } from "./offered-metrics";
import { makeOffer } from "./offers";
import { findMetrics } from "./search";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { createViewLink } from "./view-links";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 94).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

async function setup(over: { allow?: boolean; beyond?: boolean } = {}) {
  const src = await workspace("Alder dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Zebra pipeline", unit: "EUR" });
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const targetId = randomUUID();
  await must(db().from("workspaces").insert({ id: targetId, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(targetId); await db().from("workspaces").delete().eq("id", targetId); if (people.length) await db().from("profiles").delete().in("id", people); });
  const add = async (role: "owner" | "member" | "guest") => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: targetId, user_id: id, role }));
    return { personId: id, workspaceId: targetId, role } as Actor;
  };
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: targetId, metric_id: metric.id, created_by: owner, allow_calculations: over.allow ?? true, beyond_members: over.beyond ?? false }).select("*").single())) as { id: string };
  const member = await add("owner"), guest = await add("guest");
  return { src, owner, metric, targetId, offerRow, member, guest, add };
}
const formulaOf = (id: number) => `{offered:${id}} * 2`;
const make = (a: Actor, f: string, name = "Doubled") => createDerivedMetric(a, { name, formula: f });
const flag = async (id: number) => (await must(db().from("metrics").select("uses_offered_inputs, offered_inputs").eq("id", id).single())) as { uses_offered_inputs: boolean; offered_inputs: { metric: number; offer: string }[] };

describe("making and changing a calculation over an offered input", () => {
  it("is accepted when the Offer's switch is on, and records the flag and the Offer behind it", async () => {
    const s = await setup();
    const made = await make(s.member, formulaOf(s.metric.id));
    const row = await flag(made.id);
    expect(row.uses_offered_inputs).toBe(true);
    expect(row.offered_inputs).toEqual([{ metric: s.metric.id, offer: s.offerRow.id }]);
    // Changing the formula to own numbers only keeps the flag and the entry (they never shrink); back again changes nothing.
    const ownSlug = `own-${randomUUID().slice(0, 8)}`;
    await must(db().from("metrics").insert({ slug: ownSlug, name: "Own", owner_id: s.member.personId, workspace_id: s.targetId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }));
    await setMetricFormula(s.member, made.id, `{${ownSlug}} * 3`);
    expect(await flag(made.id)).toEqual({ uses_offered_inputs: true, offered_inputs: [{ metric: s.metric.id, offer: s.offerRow.id }] });
    await setMetricFormula(s.member, made.id, formulaOf(s.metric.id));
    expect(await flag(made.id)).toEqual({ uses_offered_inputs: true, offered_inputs: [{ metric: s.metric.id, offer: s.offerRow.id }] });
  });

  it("is refused with one answer that names nothing: switch off, no Offer, another Workspace's Offer, withdrawn, a made-up id", async () => {
    const off = await setup({ allow: false });
    const none = await setup();
    const lone = await none.src.metric(none.owner, { name: "Not offered" });
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", none.offerRow.id));
    const answers = new Set<string>();
    for (const [a, id] of [[off.member, off.metric.id], [none.member, none.metric.id], [none.member, lone.id], [off.member, 987654321], [off.member, none.metric.id]] as [Actor, number][]) {
      const err = await make(a, formulaOf(id)).catch((e) => e);
      expect(err).toBeInstanceOf(Refused);
      answers.add((err as Error).message);
      for (const word of ["Zebra", "Alder", "Not offered"]) expect((err as Error).message).not.toContain(word);
    }
    expect(answers.size).toBe(1);
    expect((await must(db().from("metrics").select("id").eq("workspace_id", off.targetId).eq("uses_offered_inputs", true)))?.length).toBe(0);
  });

  it("is refused to a Guest and a Practice or Trial Workspace, and to a changed formula in the same cases", async () => {
    const s = await setup();
    await expect(make(s.guest, formulaOf(s.metric.id))).rejects.toThrow();
    await must(db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.targetId));
    await expect(make(s.member, formulaOf(s.metric.id))).rejects.toBeInstanceOf(Refused);
    await must(db().from("workspaces").update({ trial_ends_at: null }).eq("id", s.targetId));
    const made = await make(s.member, formulaOf(s.metric.id));
    await must(db().from("offers").update({ allow_calculations: false }).eq("id", s.offerRow.id));
    await expect(setMetricFormula(s.member, made.id, `${formulaOf(s.metric.id)} + 1`)).rejects.toBeInstanceOf(Refused);
  });

  it("keeps to the limits: ten offered inputs in one formula", async () => {
    const s = await setup();
    const f = Array.from({ length: MAX_OFFERED_INPUTS + 1 }, (_, i) => `{offered:${s.metric.id + i}}`).join(" + ");
    await expect(make(s.member, f)).rejects.toBeInstanceOf(Refused);
  });
});

describe("sharing beyond the members", () => {
  it("is refused to a Guest while an offered input lacks Beyond members, with the reason, and allowed when it has it", async () => {
    const s = await setup({ beyond: false });
    const made = await make(s.member, formulaOf(s.metric.id));
    const err = await share(s.member, "metric", made.id, s.guest.personId, "viewer").catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).toContain("not released for outside use");
    // A member of the Workspace may still be shared with.
    const other = await s.add("member");
    await share(s.member, "metric", made.id, other.personId, "viewer");
    // Beyond members on: the strictest-of-inputs rule lets it through.
    await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
    await share(s.member, "metric", made.id, s.guest.personId, "viewer");
  });

  it("is refused for a View Link of a Dashboard that shows it", async () => {
    const s = await setup({ beyond: false });
    const made = await make(s.member, formulaOf(s.metric.id));
    const dash = await createDashboard(s.member, "D");
    await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [made.id] });
    const err = await createViewLink(s.member, "dashboard", dash, { label: "L", expires: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), frozen: false }).catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).toContain("not released for outside use");
  });

  it("is refused for a Dashboard that shows it, shared with a Guest", async () => {
    const s = await setup({ beyond: false });
    const made = await make(s.member, formulaOf(s.metric.id));
    const dash = await createDashboard(s.member, "D2");
    await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [made.id] });
    const err = await share(s.member, "dashboard", dash, s.guest.personId, "viewer").catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).toContain("not released for outside use");
    expect((err as Error).message).not.toContain("Alder");
  });

  it("is refused when a formula is changed to read it while the Metric is already shared with a Guest", async () => {
    const s = await setup({ beyond: false });
    const ownSlug = `own-${randomUUID().slice(0, 8)}`;
    await must(db().from("metrics").insert({ slug: ownSlug, name: "Own", owner_id: s.member.personId, workspace_id: s.targetId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }));
    const made = await make(s.member, `{${ownSlug}} * 3`);
    await share(s.member, "metric", made.id, s.guest.personId, "viewer");
    const err = await setMetricFormula(s.member, made.id, formulaOf(s.metric.id)).catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).toContain("not released for outside use");
    expect((await flag(made.id)).uses_offered_inputs).toBe(false);
    // With Beyond members on it goes through.
    await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
    await setMetricFormula(s.member, made.id, formulaOf(s.metric.id));
    expect((await flag(made.id)).uses_offered_inputs).toBe(true);
  });

  for (const kind of ["dashboard", "deck"] as const) {
    it(`is refused when a formula is changed to read it while a ${kind} that shows the Metric is shared with a Guest`, async () => {
      const s = await setup({ beyond: false });
      const ownSlug = `own-${randomUUID().slice(0, 8)}`;
      const own = (await must(db().from("metrics").insert({ slug: ownSlug, name: "Own", owner_id: s.member.personId, workspace_id: s.targetId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }).select("id").single())) as { id: number };
      const made = await make(s.member, `{${ownSlug}} * 3`);
      let objectId: number;
      if (kind === "dashboard") {
        objectId = await createDashboard(s.member, "Held");
        await placeWidget(s.member, objectId, { type: "spec", template: "number", metricIds: [made.id] });
      } else {
        const document = { store: { "shape:1": { type: "ziffr-widget", props: { template: "number", metricIds: [made.id], settings: "{}" } } } };
        objectId = ((await must(db().from("decks").insert({ name: "Held", owner_id: s.member.personId, workspace_id: s.targetId, document }).select("id").single())) as { id: number }).id;
      }
      await must(db().from("shares").insert({ workspace_id: s.targetId, object_type: kind, object_id: objectId, user_id: s.guest.personId, role: "viewer" }));
      void own;
      const err = await setMetricFormula(s.member, made.id, formulaOf(s.metric.id)).catch((e) => e);
      expect(err).toBeInstanceOf(Refused);
      expect((err as Error).message).toContain("not released for outside use");
      expect((err as Error).message).not.toContain("Alder");
      await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
      await setMetricFormula(s.member, made.id, formulaOf(s.metric.id));
    });
  }
});

describe("an Access Key", () => {
  it("builds nothing on offered numbers, by creating or by changing a formula, with the one answer that names nothing", async () => {
    const s = await setup();
    const { secret } = await createAccessKey(s.member, { name: "Script", scopes: ["metrics:write", "metrics:read", "metrics:edit"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as KeyActor;
    const created = await createMetricWithKey(key, { name: "By key", formula: "{offered:" + s.metric.id + "} * 1" }).catch((e) => e);
    expect(created).toBeInstanceOf(Error);
    expect((created as Error).message).toContain("cannot be used in a calculation");
    expect((created as Error).message).not.toContain("Zebra");
    const own = await make(s.member, "{offered:" + s.metric.id + "} + 1", "Mine");
    const changed = await updateMetricWithKey(key, (await must(db().from("metrics").select("slug").eq("id", own.id).single()) as { slug: string }).slug, { formula: "{offered:" + s.metric.id + "} * 5" }).catch((e) => e);
    // A Metric that already reads offered numbers is hidden from every key (a key is outside the members), so the change is refused
    // earlier than the formula check, with the one plain answer that names nothing; either way the formula stays as it was.
    expect(changed).toBeInstanceOf(Error);
    expect((changed as Error).name === "Forbidden" || (changed as Error).message.includes("cannot be used in a calculation")).toBe(true);
    expect((changed as Error).message).not.toMatch(/Zebra|Alder|Mine/);
    expect(((await must(db().from("metrics").select("formula").eq("id", own.id).single())) as { formula: string }).formula).toBe("{offered:" + s.metric.id + "} + 1");
  });
});

describe("an Access Key and an ordinary Derived Metric", () => {
  it("is refused when it turns the formula into one over offered numbers the Offer does not allow", async () => {
    const s = await setup({ allow: false });
    const { secret } = await createAccessKey(s.member, { name: "Script", scopes: ["metrics:write", "metrics:read", "metrics:edit"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as KeyActor;
    const base = (await must(db().from("metrics").insert({ slug: `base-${randomUUID().slice(0, 8)}`, name: "Base", owner_id: s.member.personId, workspace_id: s.targetId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }).select("id, slug").single())) as { id: number; slug: string };
    const plain = await make(s.member, `{${base.slug}} + 1`, "Plain");
    const slug = ((await must(db().from("metrics").select("slug").eq("id", plain.id).single())) as { slug: string }).slug;
    const err = await updateMetricWithKey(key, slug, { formula: `{offered:${s.metric.id}} * 5` }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("cannot be used in a calculation");
    expect((err as Error).message).not.toMatch(/Zebra|Alder/);
    expect(((await must(db().from("metrics").select("formula, uses_offered_inputs").eq("id", plain.id).single())) as { formula: string; uses_offered_inputs: boolean })).toEqual({ formula: `{${base.slug}} + 1`, uses_offered_inputs: false });
  });
});

describe("changing a formula between offered inputs", () => {
  it("keeps both entries when it is switched from one Offer to another before any value exists", async () => {
    const s = await setup();
    const made = await make(s.member, formulaOf(s.metric.id));
    const other = await s.src.metric(s.owner, { name: "Other number", unit: "EUR" });
    const second = (await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.targetId, metric_id: other.id, created_by: s.owner, allow_calculations: true, beyond_members: false }).select("*").single())) as { id: string };
    await setMetricFormula(s.member, made.id, formulaOf(other.id));
    const row = await flag(made.id);
    expect(row.uses_offered_inputs).toBe(true);
    expect(row.offered_inputs).toEqual(expect.arrayContaining([{ metric: s.metric.id, offer: s.offerRow.id }, { metric: other.id, offer: second.id }]));
    expect(row.offered_inputs).toHaveLength(2);
  });
});

describe("finding Metrics as a key", () => {
  it("does not list a closed calculated Metric to a key, though a member finds it", async () => {
    const s = await setup();
    await make(s.member, formulaOf(s.metric.id), "Zonked doubled");
    const { secret } = await createAccessKey(s.member, { name: "Finder", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as KeyActor;
    expect((await findMetrics(s.member, "Zonked")).map((f) => f.name)).toContain("Zonked doubled");
    expect((await findMetrics(key, "Zonked")).map((f) => f.name)).not.toContain("Zonked doubled");
  });
});

describe("the chain rule", () => {
  it("never offers on, and never serves, a Metric that uses offered inputs", async () => {
    const s = await setup();
    const made = await make(s.member, formulaOf(s.metric.id));
    const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", s.targetId).single()))!.organisation_id;
    const third = randomUUID();
    await must(db().from("workspaces").insert({ id: third, name: "Third", organisation_id: orgId, accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(third); await db().from("workspaces").delete().eq("id", third); });
    await expect(makeOffer(s.member, { metricId: made.id, targetWorkspaceId: third })).rejects.toThrow(/cannot be offered/);
    // Even with a forged Offer row, it is not served.
    await must(db().from("offers").insert({ source_workspace_id: s.targetId, target_workspace_id: third, metric_id: made.id, created_by: s.member.personId }));
    const reader: Actor = { personId: s.member.personId, workspaceId: third, role: "member" };
    expect((await readOfferedMetrics(reader, [made.id], "member"))[made.id] ?? null).toBeNull();
    expect((await readOfferedMetrics(reader, [made.id], "beyond"))[made.id] ?? null).toBeNull();
  });
});
