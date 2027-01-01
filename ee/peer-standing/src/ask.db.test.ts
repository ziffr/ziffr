// "Where does each stand?" as a person asks it (spec 0097, ticket 3; GLOSSARY: Peer standing, Approval, Feature Access), against the
// database: only Metrics the person sees are read, a hidden Metric and one that does not exist get the same words (also when a visible
// peer has the hidden one's name), a value waiting for Approval does not count, an Aggregation of none is refused where a period would
// have to be combined, the gate counts what was picked, and nothing in the answer holds a Metric id or slug. Written for CI; needs a local Supabase.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount } from "@ziffr/core/feature-access";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createDerivedMetric } from "@ziffr/core/derived-metrics";
import { RATING_NOT_ANALYSED } from "@ziffr/core/rating-scale";
import { askStanding } from "./ask";

const noEffects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const KEY = "k".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
});
const month = (i: number) => `2026-${String(i + 1).padStart(2, "0")}-01`;
const text = (x: unknown) => JSON.stringify(x);

async function setup() {
  const w = await workspace("Peer standing canvas");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  await setCloudFeatureAccount({ cloud: true }, { account: owner, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }] });
  const member = await w.person("member");
  const guest = await w.person("guest");
  const mk = async (name: string, base: number, over: Record<string, unknown> = {}) => {
    const m = await w.metric(owner, { name, unit: "%", ...over });
    for (let i = 0; i < 6; i++) await w.value(m.id, month(i), base + i, owner);
    return m;
  };
  const [a, b, c, d] = [await mk("Acme NRR", 100), await mk("Beta NRR", 90), await mk("Cora NRR", 95), await mk("Dune NRR", 80)];
  // A peer the member may not see, with a name a visible one also has.
  const secret = await mk("Acme NRR", 70);
  for (const m of [a, b, c, d]) { await w.share(m.id, member); await w.share(m.id, guest); }
  return { w, owner, a, b, c, d, secret, actors: { owner: w.actor(owner, "owner"), member: w.actor(member, "member"), guest: w.actor(guest, "guest") } };
}

describe("the standing as a person asks it", () => {
  it("answers for the people who see the peers, with no Metric id or slug in it", async () => {
    const t = await setup();
    for (const actor of [t.actors.owner, t.actors.member, t.actors.guest]) {
      const r = await askStanding(actor, { peers: [t.a.id, t.b.id, t.c.id] });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const out = text(r);
      expect(out).toContain("Acme NRR");
      // The newest of the six months, 105 / 95 / 100.
      expect(r.takeaway.kind).toBe("answer");
      for (const m of [t.a, t.b, t.c]) { expect(out).not.toContain(m.slug); expect(out).not.toContain(`"id":${m.id}`); }
    }
  });

  it("gives a hidden Metric, one that does not exist and a hidden one with a visible name the same words", async () => {
    const t = await setup();
    const nope = await askStanding(t.actors.member, { peers: [t.a.id, t.b.id, 987654321] });
    const hidden = await askStanding(t.actors.member, { peers: [t.a.id, t.b.id, t.secret.id] });
    expect(nope).toEqual({ ok: false, message: expect.any(String) });
    expect(hidden).toEqual(nope);
    // The Guest and the Member are told the same; the Owner, who sees it, is not refused.
    expect(await askStanding(t.actors.guest, { peers: [t.a.id, t.b.id, t.secret.id] })).toEqual(nope);
    expect((await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, t.secret.id] })).ok).toBe(true);
    expect(text(hidden)).not.toContain(String(t.secret.id));
  });

  it("leaves out a value waiting for Approval: the newest period is then an earlier one, and a period named is 'no value'", async () => {
    const t = await setup();
    await must(db().from("period_states").insert({ metric_id: t.a.id, period_start: month(5), state: "approval", workspace_id: t.w.id }));
    const r = await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, t.c.id] });
    expect(r.ok && text(r.takeaway)).toContain("May 2026");
    const named = await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, t.c.id], on: month(5) });
    // Two peers with a value is under the 3 the Method needs, so it says so and shows no number for the waiting one.
    expect(named.ok && named.takeaway.kind).toBe("refusal");
  });

  it("refuses peers that are not in one unit or do not agree on a side, and a value-less default", async () => {
    const t = await setup();
    const odd = await t.w.metric(t.owner, { name: "Euro", unit: "€" });
    const low = await t.w.metric(t.owner, { name: "Churn", unit: "%", polarity: "lower" });
    expect(await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, odd.id] })).toMatchObject({ ok: false, message: expect.stringContaining("same unit") });
    expect(await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, low.id] })).toMatchObject({ ok: false, message: expect.stringContaining("which side is better") });
    expect(await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, low.id].slice(0, 2) })).toMatchObject({ ok: false });
  });

  it("refuses a monthly Metric with Aggregation none where a longer period would have to combine it", async () => {
    const t = await setup();
    const none = await t.w.metric(t.owner, { name: "Spot NRR", unit: "%", aggregation: "none" });
    for (let i = 0; i < 6; i++) await t.w.value(none.id, month(i), 90 + i, t.owner);
    const quarterly = async (name: string) => { const m = await t.w.metric(t.owner, { name, unit: "%", period: "quarter" }); await t.w.value(m.id, "2026-01-01", 90, t.owner); await t.w.value(m.id, "2026-04-01", 91, t.owner); return m; };
    const [q1, q2] = [await quarterly("Q one"), await quarterly("Q two")];
    const r = await askStanding(t.actors.owner, { peers: [none.id, q1.id, q2.id] });
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("Spot NRR") });
  });

  it("does not count a waiting week inside a Derived peer worked out for a longer period", async () => {
    const t = await setup();
    const weekly = await t.w.metric(t.owner, { name: "Weekly NRR", unit: "%", period: "week" });
    for (let i = 0; i < 13; i++) {
      const d = new Date(Date.UTC(2026, 0, 5 + 7 * i));
      await t.w.value(weekly.id, d.toISOString().slice(0, 10), 90, t.owner);
    }
    const derived = await createDerivedMetric(t.actors.owner, { name: "Derived NRR", unit: "%", formula: `{${weekly.slug}} * 1` }, noEffects);
    const before = await askStanding(t.actors.owner, { peers: [derived.id, t.b.id, t.c.id], on: "2026-02-15" });
    expect(before.ok ? before.takeaway.kind : before.message).toBe("answer");
    await must(db().from("period_states").insert({ metric_id: weekly.id, period_start: "2026-02-09", state: "approval", workspace_id: t.w.id }));
    const r = await askStanding(t.actors.owner, { peers: [derived.id, t.b.id, t.c.id], on: "2026-02-15" });
    // February is not whole for the Derived peer once its waiting week is left out: only two peers have a February value.
    expect(r.ok ? "ok" : r.message).toBe("ok");
    expect(r.ok && r.takeaway.kind).toBe("refusal");
  });

  it("counts what was picked before it reads anything: more than the free 3 is refused in words", async () => {
    const t = await setup();
    const r = await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, t.c.id, t.d.id] });
    expect(r).toMatchObject({ ok: false, message: expect.any(String) });
    // Hidden or not, four picks get the limit, so the count tells nothing about a Metric.
    expect(await askStanding(t.actors.member, { peers: [t.a.id, t.b.id, t.c.id, t.secret.id] })).toEqual(r);
  });

  it("refuses what the browser should not send", async () => {
    const t = await setup();
    for (const bad of [null, {}, { peers: "1" }, { peers: [0, 1, 2] }, { peers: [1.5, 2, 3] }, { peers: [t.a.id, t.b.id, t.c.id], on: "2026-13-40" }, { peers: Array.from({ length: 51 }, (_, i) => i + 1) }]) {
      expect(await askStanding(t.actors.owner, bad)).toMatchObject({ ok: false });
    }
  });
});

async function must<T extends { error: { message: string } | null }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(r.error.message);
  return r;
}

describe("a Rating as a peer (spec 0122)", () => {
  it("is not ranked: its values are Steps", async () => {
    const t = await setup();
    const rating = await t.w.metric(t.owner, { name: "Mood", kind: "rating", aggregation: "last", scale: [{ label: "Low", value: 1 }, { label: "High", value: 2 }] });
    expect(await askStanding(t.actors.owner, { peers: [t.a.id, t.b.id, rating.id] })).toEqual({ ok: false, message: RATING_NOT_ANALYSED });
  });
});
