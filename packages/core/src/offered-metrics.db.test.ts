// The one read function for Offered Metrics against the real database (spec 0088 ticket 2, #1991; GLOSSARY: Offer, Offered
// Metric): every check, every refusal answered the same way, and that it opens with the SOURCE Workspace's key.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor, KeyActor } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import { isOrdinaryWorkspace, MAX_OFFERED_METRICS, mayOffer, offerHolds, readOfferedMetrics } from "./offered-metrics";
import { openRows, sealedPatch } from "./sealed-columns";
import { getMetrics } from "./workspace-data";
import { forgetWorkspaceKey } from "./workspace-keys";
import { DEMO_WORKSPACE_ID } from "./team";
import { organisationIdOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 91).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** A source Workspace (Owner, Metric Owner, one Metric with two values) and a target of the same Organisation that accepts Offers. */
async function setup(over: { name?: string } = {}) {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  await src.person("owner"); // a Workspace keeps one Owner, so the Metric Owner can leave
  const metric = await src.metric(owner, { name: over.name ?? "Pipeline", description: "Open deals", unit: "EUR", target_min: 5, target_max: 9 });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const member = await person("member");
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const offer = async (over: Record<string, unknown> = {}) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner, ...over }).select("*").single())) as { id: string };
  const read = (a: Actor | KeyActor, audience: "member" | "beyond" = "member", ids: unknown = [metric.id]) => readOfferedMetrics(a, ids, audience);
  const patchOffer = async (patch: Record<string, unknown>) => { await must(db().from("offers").update(patch).eq("metric_id", metric.id)); };
  const patchTarget = async (patch: Record<string, unknown>) => { await must(db().from("workspaces").update(patch).eq("id", target)); };
  return { src, owner, metric, target, member, person, actor, offer, read, patchOffer, patchTarget, mine: actor(member) };
}

describe("readOfferedMetrics", () => {
  it("serves a non-Guest member the name, description, final values and nothing else", async () => {
    const s = await setup(); await s.offer();
    const got = (await s.read(s.mine))[s.metric.id]!;
    expect(got).toMatchObject({ id: s.metric.id, name: "Pipeline", description: "Open deals", unit: "EUR", target_min: 5, target_max: 9, source_workspace_name: "Source dept", series: [{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 20 }] });
    expect(got.owner_name).toMatch(/^owner /);
    expect(Object.keys(got).sort()).toEqual(["breakdowns", "decimals", "description", "format", "id", "name", "owner_name", "period", "polarity", "series", "source_workspace_name", "target_max", "target_min", "unit", "unit_position"]);
    expect(JSON.stringify(got)).not.toContain(s.metric.slug);
  });

  it("leaves out periods that wait for Approval or were sent back", async () => {
    const s = await setup(); await s.offer();
    await must(db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-02-01", state: "approval", workspace_id: s.src.id }));
    expect((await s.read(s.mine))[s.metric.id]!.series).toEqual([{ period: "2026-01-01", value: 10 }]);
  });

  it("carries Breakdown labels of final periods only, with the same Offer", async () => {
    const s = await setup(); await s.offer();
    const { data } = await db().from("observations").select("id, period_start").eq("metric_id", s.metric.id);
    for (const o of data ?? []) await must(db().from("breakdown_rows").insert({ observation_id: o.id, label: `Acme ${o.period_start}`, value: 1 }));
    await must(db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-02-01", state: "approval", workspace_id: s.src.id }));
    expect(Object.keys((await s.read(s.mine))[s.metric.id]!.breakdowns)).toEqual(["2026-01-01"]);
  });

  it("opens with the SOURCE Workspace's key: a name sealed there reads true, and the target's key cannot read it", async () => {
    const s = await setup();
    const sealed = await sealedPatch("metrics", s.src.id, s.metric.id, { name: "Secret pipeline" });
    await must(db().from("metrics").update(sealed).eq("id", s.metric.id));
    const raw = (await must(db().from("metrics").select("*").eq("id", s.metric.id).single())) as Record<string, unknown>;
    expect(raw.name).not.toBe("Secret pipeline");
    expect((await openRows("metrics", s.target, [raw]))[0].name).not.toBe("Secret pipeline");
    await s.offer();
    expect((await s.read(s.mine))[s.metric.id]!.name).toBe("Secret pipeline");
  });

  it("is a separate path: the target member's visibleMetricIds does not hold the Offered Metric", async () => {
    const s = await setup(); await s.offer();
    expect((await s.read(s.mine))[s.metric.id]).not.toBeNull();
    expect((await visibleMetricIds(s.target, s.member, await getMetrics(s.target))).has(s.metric.id)).toBe(false);
  });

  it("answers a never-offered id exactly as a withdrawn one", async () => {
    const s = await setup(); const never = await s.src.metric(s.owner);
    await s.offer(); await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    const a = await s.read(s.mine, "member", [s.metric.id]); const b = await s.read(s.mine, "member", [never.id]);
    expect(a[s.metric.id]).toBeNull();
    expect(Object.values(a)).toEqual(Object.values(b));
    expect(await s.read(s.mine, "member", [s.metric.id, never.id])).toEqual({ [s.metric.id]: null, [never.id]: null });
  });

  it("refuses a Guest, a Contact, a Stand-in without membership, and a person of a third Workspace", async () => {
    const s = await setup(); await s.offer();
    const guest = await s.person("guest");
    expect((await s.read(s.actor(guest, "guest")))[s.metric.id]).toBeNull();
    // A role claimed by the Actor is not believed: the stored one decides.
    expect((await s.read(s.actor(guest, "member")))[s.metric.id]).toBeNull();
    const contact = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: contact, name: "Contact", role: "Contact", color: "#000" }));
    await must(db().from("contacts").insert({ workspace_id: s.target, person_id: contact, email: `${contact}@x.invalid` }));
    expect((await s.read(s.actor(contact, "member")))[s.metric.id]).toBeNull();
    await db().from("contacts").delete().eq("person_id", contact); await db().from("profiles").delete().eq("id", contact);
    const third = await workspace("Third"); cleanups.push(third.cleanup);
    const stranger = await third.person("owner");
    expect((await s.read({ personId: stranger, workspaceId: s.target, role: "member" }))[s.metric.id]).toBeNull();
    expect((await s.read({ personId: stranger, workspaceId: third.id, role: "owner" }))[s.metric.id]).toBeNull();
    const gone = await s.person("member"); await db().from("memberships").delete().eq("workspace_id", s.target).eq("user_id", gone);
    expect((await s.read(s.actor(gone)))[s.metric.id]).toBeNull();
  });

  it("refuses non-people actors, and treats an Access Key as beyond (D1)", async () => {
    const s = await setup(); const o = await s.offer();
    const key: KeyActor = { ...s.mine, key: { id: "k1", scopes: ["metrics:read"] } };
    expect((await s.read(key))[s.metric.id]).toBeNull();
    expect((await s.read(key, "member"))[s.metric.id]).toBeNull();
    await must(db().from("offers").update({ beyond_members: true }).eq("id", o.id));
    expect((await s.read(key))[s.metric.id]).not.toBeNull();
    expect((await s.read({ ...key, key: { id: "k1", scopes: ["values:submit"] } }))[s.metric.id]).toBeNull();
    for (const odd of [{ feedId: "f", workspaceId: s.target, feed: true, key }, { webhookId: "w", workspaceId: s.target, webhook: true, name: "n" }, { recipient: true, addressHash: "h", anchorId: "a" }]) {
      expect((await s.read(odd as unknown as Actor, "beyond"))[s.metric.id]).toBeNull();
    }
  });

  it("serves `beyond` only with the Offer's switch on, and then also a Guest of the target; owner name never", async () => {
    const s = await setup(); await s.offer();
    expect((await s.read(s.mine, "beyond"))[s.metric.id]).toBeNull();
    await s.patchOffer({ beyond_members: true });
    const got = (await s.read(s.mine, "beyond"))[s.metric.id]!;
    expect(got.name).toBe("Pipeline"); expect(got.owner_name).toBeNull();
    const guest = await s.person("guest");
    expect((await s.read(s.actor(guest, "guest"), "beyond"))[s.metric.id]).not.toBeNull();
    expect((await s.read(s.actor(guest, "guest"), "member"))[s.metric.id]).toBeNull();
  });

  it("refuses a Trial Workspace as target or as source, read live; Practice and Demo cannot hold an Offer at all", async () => {
    const t = await setup(); await t.offer();
    await t.patchTarget({ trial_ends_at: "2099-01-01" });
    expect((await t.read(t.mine))[t.metric.id]).toBeNull();
    const u = await setup(); await u.offer();
    await must(db().from("workspaces").update({ trial_ends_at: "2099-01-01" }).eq("id", u.src.id));
    expect((await u.read(u.mine))[u.metric.id]).toBeNull();
    // Practice as source: the Offer can exist (only the demo is refused by the database) and is never served.
    const practice = await workspace("Practice", { practice: true }); cleanups.push(practice.cleanup);
    const owner = await practice.person("owner", { id: practice.practiceFor! });
    const pm = await practice.metric(owner);
    const s = await setup();
    expect((await must(db().from("offers").insert({ source_workspace_id: practice.id, target_workspace_id: s.target, metric_id: pm.id, created_by: owner }).select("id")))?.length).toBe(1);
    expect((await s.read(s.mine, "member", [pm.id, s.metric.id]))).toEqual({ [pm.id]: null, [s.metric.id]: null });
    // Practice as target: a Workspace made as Practice accepts nothing, even with the switch on.
    const p2 = await workspace("Practice target", { practice: true }); cleanups.push(p2.cleanup);
    const owner2 = await p2.person("owner", { id: p2.practiceFor! });
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", p2.id));
    expect((await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: p2.id, metric_id: s.metric.id, created_by: s.owner }).select("id")))?.length).toBe(1);
    expect((await readOfferedMetrics({ personId: owner2, workspaceId: p2.id, role: "owner" }, [s.metric.id], "member"))[s.metric.id]).toBeNull();
    // Demo: the database refuses any Offer that names it (ZF490), so only the pure check can be shown to refuse it.
    const demoOffer = await db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: DEMO_WORKSPACE_ID, metric_id: s.metric.id, created_by: s.owner });
    expect(demoOffer.error?.code).toBe("ZF490");
    expect(isOrdinaryWorkspace({ id: DEMO_WORKSPACE_ID, practice_for: null, trial_ends_at: null })).toBe(false);
    expect(isOrdinaryWorkspace({ id: s.target, practice_for: null, trial_ends_at: null })).toBe(true);
    // A person of the demo reads nothing (the demo is not a Workspace that accepts Offers, and is not a member there).
    expect((await s.read({ personId: s.member, workspaceId: DEMO_WORKSPACE_ID, role: "member" }))[s.metric.id]).toBeNull();
  });

  it("refuses a withdrawn Offer, and a target that stopped accepting", async () => {
    const s = await setup(); await s.offer();
    await s.patchTarget({ accepts_offers: false });
    expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    await s.patchTarget({ accepts_offers: true });
    expect((await s.read(s.mine))[s.metric.id]).not.toBeNull();
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    expect((await s.read(s.mine))[s.metric.id]).toBeNull();
  });

  it("refuses an archived Metric, and one that moved out of the source Workspace", async () => {
    const s = await setup(); await s.offer();
    await s.src.patchMetric(s.metric.id, { archived_at: new Date().toISOString() });
    expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    await s.src.patchMetric(s.metric.id, { archived_at: null });
    expect((await s.read(s.mine))[s.metric.id]).not.toBeNull();
    // Moved: simulate with the service role (the row's Workspace changes under the Offer).
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    // The database may refuse the move; if it does that is the guard, shown here. The pure rule covers the stale row either way.
    const moved = await db().from("metrics").update({ workspace_id: other.id }).eq("id", s.metric.id);
    if (moved.error) expect(moved.error.message).toBeTruthy(); else expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    const src = { id: s.src.id, organisation_id: "o1", practice_for: null, trial_ends_at: null };
    const tgt = { organisation_id: "o1" };
    expect(offerHolds(s.src.id, src, tgt, { workspace_id: s.src.id, archived_at: null })).toBe(true);
    expect(offerHolds(s.src.id, src, tgt, { workspace_id: other.id, archived_at: null })).toBe(false); // moved out of the source
    expect(offerHolds(s.src.id, src, tgt, { workspace_id: s.src.id, archived_at: "2026-01-01" })).toBe(false);
    expect(offerHolds(s.src.id, undefined, tgt, { workspace_id: s.src.id, archived_at: null })).toBe(false); // source gone
  });

  it("refuses a pair that is not in one Organisation any more (hosted), checked live", async () => {
    const s = await setup(); await s.offer();
    const org = (await must(db().from("organisations").insert({ name: "Another" }).select("id").single())) as { id: string };
    cleanups.push(async () => { await db().from("workspaces").update({ organisation_id: org.id }).eq("id", s.target); });
    // Whether the database lets a Workspace move at all is shown, not skipped; the pure rule covers the stale pair either way.
    const moved = await db().from("workspaces").update({ organisation_id: org.id }).eq("id", s.target);
    expect(offerHolds(s.src.id, { id: s.src.id, organisation_id: "o1", practice_for: null, trial_ends_at: null }, { organisation_id: "o2" }, { workspace_id: s.src.id, archived_at: null })).toBe(false);
    expect(offerHolds(s.src.id, { id: s.src.id, organisation_id: null, practice_for: null, trial_ends_at: null }, { organisation_id: null }, { workspace_id: s.src.id, archived_at: null })).toBe(false);
    if (moved.error) { await db().from("organisations").delete().eq("id", org.id); return; }
    expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    await db().from("workspaces").update({ organisation_id: await organisationIdOf(s.src.id) }).eq("id", s.target);
    await db().from("organisations").delete().eq("id", org.id);
  });

  it("refuses a deleted source Workspace", async () => {
    const s = await setup(); const o = await s.offer();
    await db().from("metrics").delete().eq("workspace_id", s.src.id);
    await db().from("workspaces").delete().eq("id", s.src.id).throwOnError();
    expect((await db().from("offers").select("id").eq("id", o.id)).data).toEqual([]);
    expect((await s.read(s.mine))[s.metric.id]).toBeNull();
  });

  describe("D3: the maker must still hold the right to offer and still see the Metric", () => {
    const setRole = async (ws: string, person: string, role: string) => { await must(db().from("memberships").update({ role }).eq("workspace_id", ws).eq("user_id", person)); };

    it("the pure rule: a Workspace Owner or the Metric Owner may offer, an Admin or Member who is not its owner may not", () => {
      expect(mayOffer("owner", "a", "b")).toBe(true);
      expect(mayOffer("admin", "a", "a")).toBe(true);
      expect(mayOffer("admin", "a", "b")).toBe(false);
      expect(mayOffer("member", "a", "b")).toBe(false);
      expect(mayOffer(undefined, "a", "a")).toBe(false);
    });

    it("an Owner who made it and still holds the right: served", async () => {
      const s = await setup(); await s.offer();
      expect((await s.read(s.mine))[s.metric.id]).not.toBeNull();
    });

    it("the maker, a Workspace Owner, is demoted to Member: not served", async () => {
      const s = await setup(); const wsOwner = await s.src.person("owner");
      await s.src.share(s.metric.id, wsOwner);
      await s.offer({ created_by: wsOwner });
      expect((await s.read(s.mine))[s.metric.id]).not.toBeNull();
      await setRole(s.src.id, wsOwner, "member");
      expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    });

    it("the maker, an Admin who offered their OWN Metric, no longer owns it: not served, though the new Metric Owner is there", async () => {
      const s = await setup(); const admin = await s.src.person("admin");
      const own = await s.src.metric(admin, { name: "Admin's own" }); await s.src.value(own.id, "2026-01-01", 3);
      await s.offer({ metric_id: own.id, created_by: admin });
      expect((await s.read(s.mine, "member", [own.id]))[own.id]).not.toBeNull();
      await must(db().from("metrics").update({ owner_id: s.owner }).eq("id", own.id));
      expect((await s.read(s.mine, "member", [own.id]))[own.id]).toBeNull();
    });

    it("the maker loses sight of the Metric (Share removed): not served, though the Metric Owner still sees it", async () => {
      const s = await setup(); const wsOwner = await s.src.person("owner");
      await s.src.share(s.metric.id, wsOwner);
      await s.offer({ created_by: wsOwner });
      await s.src.unshare(s.metric.id, wsOwner);
      expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    });

    it("an Admin who is not the Metric Owner never made a valid Offer: not served", async () => {
      const s = await setup(); const admin = await s.src.person("admin");
      await s.src.share(s.metric.id, admin);
      await s.offer({ created_by: admin });
      expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    });

    it("the maker was erased (created_by null): not served, though the Metric Owner is there", async () => {
      const s = await setup(); await s.offer({ created_by: null });
      expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    });

    it("the old reading is gone: the Metric Owner standing behind it does not keep it alive", async () => {
      const s = await setup(); const wsOwner = await s.src.person("owner");
      await s.src.share(s.metric.id, wsOwner);
      await s.offer({ created_by: wsOwner });
      await setRole(s.src.id, wsOwner, "member");
      expect((await s.read(s.mine))[s.metric.id]).toBeNull();
    });
  });

  it("refuses a malformed or over-long list of ids, and answers an empty one with nothing", async () => {
    const s = await setup(); await s.offer();
    const long = Array.from({ length: MAX_OFFERED_METRICS + 1 }, (_, i) => i + 1);
    for (const bad of [long, "1", [1.5], [0], [-1], ["1"], [Number.NaN], [null], [{}], null]) await expect(s.read(s.mine, "member", bad)).rejects.toThrow();
    await expect(readOfferedMetrics(s.mine, [s.metric.id], undefined as unknown as "member")).rejects.toThrow();
    await expect(readOfferedMetrics(s.mine, [s.metric.id], "everyone" as unknown as "member")).rejects.toThrow();
    expect(await s.read(s.mine, "member", [])).toEqual({});
    expect(Object.keys(await s.read(s.mine, "member", [s.metric.id, s.metric.id]))).toEqual([String(s.metric.id)]);
  });

  it("serves a Derived Metric's values only, and never a Total, one that reads a Total, or one whose inputs its owner may not share", async () => {
    const s = await setup();
    const cost = await s.src.metric(s.owner, { name: "Cost" }); await s.src.value(cost.id, "2026-01-01", 4);
    const margin = await s.src.metric(s.owner, { name: "Margin", formula: `{${s.metric.slug}} - {${cost.slug}}`, inputs_checked: true });
    await s.offer({ metric_id: margin.id });
    const got = (await s.read(s.mine, "member", [margin.id]))[margin.id]!;
    expect(got.series).toEqual([{ period: "2026-01-01", value: 6 }]);
    expect(JSON.stringify(got)).not.toContain(s.metric.slug);
    expect("formula" in got).toBe(false);
    expect(got.breakdowns).toEqual({});
  });

  it("refuses a Total, a formula that reads a Total, and a Derived Metric with withheld inputs: each answers null", async () => {
    const s = await setup();
    const total = await s.src.metric(s.owner, { name: "All", sources: [], formula: "{-}", total_targets: "own", total_opened_at: new Date().toISOString() });
    const reads = await s.src.metric(s.owner, { name: "Reads", formula: `{${total.slug}}`, inputs_checked: true });
    const cost = await s.src.metric(s.owner, { name: "Cost" }); await s.src.value(cost.id, "2026-01-01", 4);
    const other = await s.src.person("member"); // owns a Derived Metric over a Metric they may not edit: its inputs are withheld
    const withheld = await s.src.metric(other, { name: "Withheld", formula: `{${cost.slug}} + 1`, inputs_checked: true });
    const loaded = await getMetrics(s.src.id); // the setup really builds each kind, or the test proves nothing
    expect(loaded.find((m) => m.id === total.id)?.total).toBeTruthy();
    expect(loaded.find((m) => m.id === reads.id)?.reads_total).toBe(true);
    expect(loaded.find((m) => m.id === withheld.id)?.inputs_withheld).toBe(true);
    for (const m of [total, reads, withheld]) await s.offer({ metric_id: m.id, created_by: m.owner_id });
    expect(await s.read(s.mine, "member", [total.id, reads.id, withheld.id])).toEqual({ [total.id]: null, [reads.id]: null, [withheld.id]: null });
  });

  it("answers an actor with `key: null` as a person, the same null as without a key", async () => {
    const s = await setup(); await s.offer();
    const withNull = { ...s.mine, key: null } as unknown as Actor;
    expect((await s.read(withNull))[s.metric.id]).not.toBeNull();
    const none = await s.read(s.actor(await s.person("guest"), "guest")); // a refused person
    expect((await s.read({ ...s.actor(await s.person("guest"), "guest"), key: null } as unknown as Actor))[s.metric.id]).toBe(none[s.metric.id]);
    expect((await s.read(withNull, "beyond"))[s.metric.id]).toBeNull();
  });
});
