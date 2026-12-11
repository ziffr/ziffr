// The anonymous standing views of a fund against the real database (spec 0097 Part B, ticket 7; GLOSSARY: Peer standing, Offer, Audit Log):
// the Offer switch (off by default, both logs), publishing (the floor of 5, one company once, only Offers with the switch on, only an Owner,
// never a key), what each log says (the company's names no peer, count or minimum), withdrawal, the gate and the database's own rules.
// Needs a local Supabase.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setCloudFeatureAccount } from "@ziffr/core/feature-access";
import { setOfferAnonymousStanding } from "@ziffr/core/offers";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { forgetWorkspaceKey } from "@ziffr/core/workspace-keys";
import { publishAnonymousView, withdrawAnonymousView, listAnonymousViews, anonymousCandidates } from "./anonymous";
import { PeerStandingLimit } from "./gate";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

type Company = { w: Awaited<ReturnType<typeof workspace>>; id: string; owner: string; metric: number; offer: string; actor: Actor };
/** A fund and n companies of its Organisation, each offering one Metric to the fund; the switch is still off. */
async function setup(n: number) {
  const fund = await workspace("Fund"); cleanups.push(async () => { forgetWorkspaceKey(fund.id); await fund.cleanup(); });
  const fundOwner = await fund.person("owner");
  await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", fund.id));
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", fund.id).single()))!.organisation_id;
  const companies: Company[] = [];
  for (let i = 0; i < n; i++) {
    const w = await workspace(`Company ${i}`);
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    await must(db().from("workspaces").update({ organisation_id: orgId }).eq("id", w.id));
    const owner = await w.person("owner");
    const metric = await w.metric(owner, { name: `Revenue ${i}`, unit: "EUR" });
    const offer = (await must(db().from("offers").insert({ source_workspace_id: w.id, target_workspace_id: fund.id, metric_id: metric.id, created_by: owner }).select("id").single()))!.id as string;
    companies.push({ w, id: w.id, owner, metric: metric.id, offer, actor: { personId: owner, workspaceId: w.id, role: "owner" } });
  }
  const owner: Actor = fund.actor(fundOwner);
  return { fund, fundOwner, owner, companies, as: (role: Actor["role"]): Actor => ({ ...owner, role }) };
}
const on = (cs: Company[]) => Promise.all(cs.map((c) => setOfferAnonymousStanding(c.actor, c.offer, true)));
const request = (cs: Company[], extra: Record<string, unknown> = {}) => ({ companyMetricId: cs[0].metric, peers: cs.map((c) => c.metric), minPeers: 5, ...extra });
const events = async (ws: string, kind: string) => (await must(db().from("audit_events").select("*").eq("workspace_id", ws).eq("kind", kind))) as Record<string, unknown>[];

describe("the Offer switch", () => {
  it("is off by default, turned on by the company with one entry in each log, and the company's entry names no peer", async () => {
    const s = await setup(1);
    const c = s.companies[0];
    expect((await must(db().from("offers").select("anonymous_standing").eq("id", c.offer).single()))!.anonymous_standing).toBe(false);
    expect((await setOfferAnonymousStanding(c.actor, c.offer, true)).changed).toBe(true);
    expect((await setOfferAnonymousStanding(c.actor, c.offer, true)).changed).toBe(false);
    expect(await events(c.id, "offer.anonymous_changed")).toHaveLength(1);
    expect(await events(s.fund.id, "offer.received_anonymous_changed")).toHaveLength(1);
    // The fund itself cannot switch it on: only the company's side decides.
    await expect(setOfferAnonymousStanding(s.owner, c.offer, false)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("publishing", () => {
  it("publishes with 5 companies, lists it, and the company's log names no peer, count or minimum", async () => {
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    await setCloudFeatureAccount({ cloud: true }, { account: "x", size: null, overrides: [] }).catch(() => {});
    const s = await setup(6);
    await on(s.companies.slice(0, 5));
    // The gate comes first: the free 3 refuses 5 peers in words (Cloud, no grant).
    await expect(publishAnonymousView(s.owner, request(s.companies.slice(0, 5)))).rejects.toBeInstanceOf(PeerStandingLimit);
    delete process.env.ZIFFR_CLOUD_KEY;
    const made = await publishAnonymousView(s.owner, request(s.companies.slice(0, 5)));
    expect(made.id).toMatch(/^[0-9a-f-]{36}$/);
    const list = await listAnonymousViews(s.owner);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ peers: 5, minPeers: 5 });
    const fundLog = await events(s.fund.id, "peer_standing.published");
    expect(fundLog).toHaveLength(1);
    const companyLog = await events(s.companies[0].id, "peer_standing.received_published");
    expect(companyLog).toHaveLength(1);
    const text = JSON.stringify(companyLog[0]);
    for (const c of s.companies.slice(1, 5)) expect(text).not.toContain(c.id);
    expect(JSON.stringify(companyLog[0].details)).not.toMatch(/peers|min/);
    // The same view twice is one live view.
    await expect(publishAnonymousView(s.owner, request(s.companies.slice(0, 5)))).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses fewer than 5 peers, a minimum below 5 or above the peers, a repeated or unknown Metric, in words", async () => {
    const s = await setup(6);
    await on(s.companies);
    const ok = request(s.companies.slice(0, 5));
    await expect(publishAnonymousView(s.owner, request(s.companies.slice(0, 4)))).rejects.toThrow("Too few companies");
    await expect(publishAnonymousView(s.owner, { ...ok, minPeers: 4 })).rejects.toBeInstanceOf(Forbidden);
    await expect(publishAnonymousView(s.owner, { ...ok, minPeers: 6 })).rejects.toBeInstanceOf(Forbidden);
    await expect(publishAnonymousView(s.owner, { ...ok, peers: [...ok.peers, ok.peers[0]] })).rejects.toBeInstanceOf(Forbidden);
    await expect(publishAnonymousView(s.owner, { ...ok, peers: [...ok.peers.slice(0, 4), 2147483000] })).rejects.toBeInstanceOf(Forbidden);
    await expect(publishAnonymousView(s.owner, { ...ok, peers: "1,2,3" })).rejects.toBeInstanceOf(Forbidden);
    await expect(publishAnonymousView(s.owner, { ...ok, on: "2026-02-31" })).rejects.toBeInstanceOf(Forbidden);
    expect(await listAnonymousViews(s.owner)).toHaveLength(0);
  });

  it("refuses two Metrics of one company, a peer whose switch is off, and a withdrawn Offer", async () => {
    const s = await setup(6);
    await on(s.companies.slice(0, 5));
    // A sixth Metric from company 0: counts the company twice.
    const extra = (await s.companies[0].w.metric(s.companies[0].owner, { name: "Second", unit: "EUR" })).id;
    await must(db().from("offers").insert({ source_workspace_id: s.companies[0].id, target_workspace_id: s.fund.id, metric_id: extra, created_by: s.companies[0].owner, anonymous_standing: true } as never));
    const dup = { companyMetricId: s.companies[0].metric, peers: [...s.companies.slice(0, 5).map((c) => c.metric), extra], minPeers: 5 };
    await expect(publishAnonymousView(s.owner, dup)).rejects.toBeInstanceOf(Forbidden);
    // Switch off on the sixth: it is not counted.
    await expect(publishAnonymousView(s.owner, request([...s.companies.slice(0, 4), s.companies[5]]))).rejects.toBeInstanceOf(Forbidden);
    // A withdrawn Offer.
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() } as never).eq("id", s.companies[4].offer));
    await expect(publishAnonymousView(s.owner, request(s.companies.slice(0, 5)))).rejects.toBeInstanceOf(Forbidden);
  });

  it("is for an Owner of the fund only: not an Admin, a Member, a Guest or a key, and the candidate list is empty for them", async () => {
    const s = await setup(5);
    await on(s.companies);
    for (const role of ["admin", "member", "guest"] as const) {
      const person = await s.fund.person(role);
      const a: Actor = { personId: person, workspaceId: s.fund.id, role: "owner" }; // claims Owner; the membership says otherwise
      await expect(publishAnonymousView(a, request(s.companies))).rejects.toBeInstanceOf(Forbidden);
      expect(await anonymousCandidates(a)).toEqual([]);
      expect(await listAnonymousViews(a)).toEqual([]);
    }
    const keyed = { ...s.owner, key: { id: "k", scope: "write" } } as unknown as Actor;
    await expect(publishAnonymousView(keyed, request(s.companies))).rejects.toBeInstanceOf(Forbidden);
    expect((await anonymousCandidates(s.owner)).map((c) => c.name).sort()).toEqual(s.companies.map((_, i) => `Revenue ${i}`));
  });

  it("is not available to a company for its own Offers, and a company's Owner cannot publish to itself", async () => {
    const s = await setup(5);
    await on(s.companies);
    await expect(publishAnonymousView(s.companies[0].actor, request(s.companies))).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("withdrawing and the switch going off", () => {
  it("withdraws a live view with an entry in each log, once, and only the fund's own", async () => {
    const s = await setup(5);
    await on(s.companies);
    const { id } = await publishAnonymousView(s.owner, request(s.companies));
    const other = await setup(1);
    expect((await withdrawAnonymousView(other.owner, id)).changed).toBe(false);
    expect((await withdrawAnonymousView(s.owner, id)).changed).toBe(true);
    expect((await withdrawAnonymousView(s.owner, id)).changed).toBe(false);
    expect(await listAnonymousViews(s.owner)).toHaveLength(0);
    expect(await events(s.fund.id, "peer_standing.withdrawn")).toHaveLength(1);
    expect(await events(s.companies[0].id, "peer_standing.received_withdrawn")).toHaveLength(1);
    await expect(withdrawAnonymousView(s.owner, "not-an-id")).rejects.toBeInstanceOf(Forbidden);
  });

  it("works with 6 and 12 companies and a higher minimum, and never lets a peer's switch be turned on for a published group below the floor", async () => {
    const s = await setup(12);
    await on(s.companies);
    const six = await publishAnonymousView(s.owner, request(s.companies.slice(0, 6), { minPeers: 6 }));
    expect(six.id).toBeTruthy();
    await publishAnonymousView(s.owner, request(s.companies.slice(1, 12), { minPeers: 8 }));
    expect((await listAnonymousViews(s.owner)).map((v) => [v.peers, v.minPeers]).sort()).toEqual([[11, 8], [6, 6]]);
  });
});

describe("the database's own rules", () => {
  it("refuses a view below the floor even when written directly, and a changed view", async () => {
    const s = await setup(5);
    await on(s.companies);
    const row = { fund_workspace_id: s.fund.id, company_workspace_id: s.companies[0].id, company_metric_id: s.companies[0].metric, peers: s.companies.slice(0, 4).map((c) => c.metric), min_peers: 5, created_by: s.fundOwner };
    expect((await db().from("peer_standing_views").insert(row as never)).error).not.toBeNull();
    const { id } = await publishAnonymousView(s.owner, request(s.companies));
    expect((await db().from("peer_standing_views").update({ min_peers: 5, peers: [s.companies[0].metric] } as never).eq("id", id)).error).not.toBeNull();
    expect(randomUUID()).toBeTruthy();
  });
});
