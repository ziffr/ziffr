// The reduced result of an anonymous view against the real database (spec 0097 Part B, ticket 8; GLOSSARY: Peer standing, Offer, Feature
// Access): counted afresh at every read from live Offers with the switch on (never from the stored list), bands and rounding only, the same
// plain words for every refusal, nothing of another company in what is returned, and the licence of the FUND. Needs a local Supabase.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setOfferAnonymousStanding } from "@ziffr/core/offers";
import { events, must, on, request, setup as setupWith, type Company } from "./anonymous.test-helper";
import { publishAnonymousView, withdrawAnonymousView } from "./anonymous";
import { myAnonymousStandings, NOT_AVAILABLE_WORDS, readAnonymousStanding, roundedForShow } from "./anonymous-standing";

const cleanups: (() => Promise<void>)[] = [];
const setup = (n: number) => setupWith(n, cleanups);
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

const PERIOD = "2026-03-01";
const NOT_AVAILABLE = { ok: false, message: NOT_AVAILABLE_WORDS };
// Four-digit values with no round neighbours, so an exact value cannot appear by accident in rounded output.
const VALUES = [1234, 2345, 3456, 4567, 5678, 6789, 7891, 8912, 9123, 1357, 2468, 3579];

/** n companies with a value each (company i has VALUES[i]), the switch on, and a view of the first `peers` of them published to company 0. */
async function published(n: number, peers = n, minPeers = 5) {
  const s = await setup(n);
  await Promise.all(s.companies.map((c, i) => s.companies[i].w.value(c.metric, PERIOD, VALUES[i], c.owner)));
  await on(s.companies);
  const { id } = await publishAnonymousView(s.owner, request(s.companies.slice(0, peers), { minPeers }));
  return { ...s, viewId: id, company: s.companies[0] };
}
// A Member sees the company's Metric only when it is shared with them.
const asMember = async (c: Company): Promise<Actor> => { const personId = await c.w.person("member"); await c.w.share(c.metric, personId); return { personId, workspaceId: c.id, role: "member" }; };

describe("the reduced result for the company", () => {
  for (const n of [5, 6, 12]) {
    it(`with ${n} companies shows the count as a range, a rounded middle (from 7) and middle half (from 10), its own value and a band, and nothing of any other company`, async () => {
      const s = await published(n);
      const r = await readAnonymousStanding(s.company.actor, s.viewId);
      expect(r).toMatchObject({ ok: true, companies: n < 10 ? "5 to 9" : "10 to 19", own: VALUES[0], metric: "Revenue 0", period: PERIOD });
      if (!r.ok) return;
      expect(["top quarter", "upper middle", "lower middle", "bottom quarter"]).toContain(r.band);
      const sorted = [...VALUES.slice(0, n)].sort((a, b) => a - b);
      const mid = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
      expect(r.middleHalf === null).toBe(n < 10);
      if (n < 7) expect(r.middle).toBeNull();
      else expect(r.middle).toBe(roundedForShow(mid, 0));
      const out = JSON.stringify(r);
      // No other company's value, name, id or Workspace, no minimum, maximum, rank or list.
      for (const [i, c] of s.companies.entries()) {
        if (i > 0) { expect(out).not.toContain(c.id); expect(out).not.toContain(`Revenue ${i}"`); expect(out).not.toContain(`"${c.metric}"`); }
        if (i > 0) expect(out).not.toContain(String(VALUES[i]));
      }
      expect(out).not.toMatch(/"(min|max|lowest|highest|rank|place|places|values|peers)"/);
      expect(out).not.toContain(s.fund.id);
    });
  }

  it("puts the best company in the top quarter and the weakest in the bottom quarter", async () => {
    const s = await published(8);
    const best = s.companies[VALUES.slice(0, 8).indexOf(Math.max(...VALUES.slice(0, 8)))];
    const worst = s.companies[VALUES.slice(0, 8).indexOf(Math.min(...VALUES.slice(0, 8)))];
    // Company 0 is the one the view was given to; give the other two a view of their own.
    for (const c of [best, worst]) if (c !== s.company) {
      const { id } = await publishAnonymousView(s.owner, { companyMetricId: c.metric, peers: s.companies.map((x) => x.metric), minPeers: 5 });
      const r = await readAnonymousStanding(c.actor, id);
      expect(r.ok && r.band).toBe(c === best ? "top quarter" : "bottom quarter");
    }
  });

  it("is the fund Owner's too, without the company's own value or band, and shows why a group is too small", async () => {
    const s = await published(6, 6, 6);
    const r = await readAnonymousStanding(s.owner, s.viewId);
    expect(r).toMatchObject({ ok: true, companies: "5 to 9", own: null, band: null, metric: null });
    expect(JSON.stringify(r)).not.toContain(String(VALUES[0]));
    await setOfferAnonymousStanding(s.companies[5].actor, s.companies[5].offer, false);
    expect(await readAnonymousStanding(s.owner, s.viewId)).toEqual({ ok: false, message: "Too few companies to show this without naming one." });
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
  });
});

describe("counted afresh at every read, and kept from the first", () => {
  it("shows nothing when a company leaves after the first read, and tells only the fund's Owner why, without saying who", async () => {
    const s = await published(8);
    const first = await readAnonymousStanding(s.company.actor, s.viewId);
    expect(first.ok).toBe(true);
    await setOfferAnonymousStanding(s.companies[6].actor, s.companies[6].offer, false);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    const owner = await readAnonymousStanding(s.owner, s.viewId);
    expect(owner).toEqual({ ok: false, message: "The group has changed since this view was first shown. The result is paused." });
  });

  it("answers Not available the moment a company's switch goes off below the minimum, though the stored list still has every peer", async () => {
    const s = await published(6, 6, 6);
    await setOfferAnonymousStanding(s.companies[3].actor, s.companies[3].offer, false);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    await setOfferAnonymousStanding(s.companies[3].actor, s.companies[3].offer, true);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toMatchObject({ ok: true, companies: "5 to 9" });
  });

  it("drops a withdrawn Offer and an archived Metric at once", async () => {
    const s = await published(6, 6, 6);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() } as never).eq("id", s.companies[2].offer));
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    const t = await published(6, 6, 6);
    await must(db().from("metrics").update({ archived_at: new Date().toISOString() } as never).eq("id", t.companies[4].metric));
    expect(await readAnonymousStanding(t.company.actor, t.viewId)).toEqual(NOT_AVAILABLE);
  });

  it("counts a company once even when the stored list holds two of its Metrics", async () => {
    const s = await setup(6);
    await Promise.all(s.companies.map((c, i) => c.w.value(c.metric, PERIOD, VALUES[i], c.owner)));
    await on(s.companies);
    const extra = await s.companies[1].w.metric(s.companies[1].owner, { name: "Second", unit: "EUR" });
    await s.companies[1].w.value(extra.id, PERIOD, 9999, s.companies[1].owner);
    await must(db().from("offers").insert({ source_workspace_id: s.companies[1].id, target_workspace_id: s.fund.id, metric_id: extra.id, created_by: s.companies[1].owner, anonymous_standing: true } as never));
    // Written past the core, as a stale or hand-made row could be: 6 ids, but only 5 companies.
    const row = await must(db().from("peer_standing_views").insert({ fund_workspace_id: s.fund.id, company_workspace_id: s.companies[0].id, company_metric_id: s.companies[0].metric, peers: [...s.companies.slice(0, 5).map((c) => c.metric), extra.id], min_peers: 6, created_by: s.fundOwner } as never).select("id").single());
    expect(await readAnonymousStanding(s.companies[0].actor, row!.id as string)).toEqual(NOT_AVAILABLE);
    await must(db().from("peer_standing_views").update({ withdrawn_at: new Date().toISOString() } as never).eq("id", row!.id as string));
    const five = await must(db().from("peer_standing_views").insert({ fund_workspace_id: s.fund.id, company_workspace_id: s.companies[0].id, company_metric_id: s.companies[0].metric, peers: [...s.companies.slice(0, 5).map((c) => c.metric), extra.id], min_peers: 5, created_by: s.fundOwner } as never).select("id").single());
    expect(await readAnonymousStanding(s.companies[0].actor, five!.id as string)).toMatchObject({ ok: true, companies: "5 to 9" });
  });

  it("looks at the newest period enough companies have a value in, and Not available when none has", async () => {
    const s = await setup(5);
    await Promise.all(s.companies.map((c, i) => c.w.value(c.metric, "2026-02-01", VALUES[i] + 1, c.owner)));
    // The newest period has a value for 4 of the 5 only.
    await Promise.all(s.companies.slice(0, 4).map((c, i) => c.w.value(c.metric, PERIOD, VALUES[i], c.owner)));
    await on(s.companies);
    const { id } = await publishAnonymousView(s.owner, request(s.companies));
    expect(await readAnonymousStanding(s.companies[0].actor, id)).toMatchObject({ ok: true, companies: "5 to 9", period: "2026-02-01" });
    // A day inside the period asked for says Not available when it has too few.
    const { id: asked } = await (async () => { await withdrawAnonymousView(s.owner, id); return publishAnonymousView(s.owner, request(s.companies, { on: "2026-03-15" })); })();
    expect(await readAnonymousStanding(s.companies[0].actor, asked)).toEqual(NOT_AVAILABLE);
  });
});

describe("who may read it", () => {
  it("is Not available, in the same words, to a company not given it, a Guest, a key, a key's creator, the fund's Member, a stranger and a bad id", async () => {
    const s = await published(6);
    const guest: Actor = { personId: await s.company.w.person("guest"), workspaceId: s.company.id, role: "guest" };
    const keyed = { ...s.company.actor, key: { id: "k", scopes: ["metrics:read"] } } as unknown as Actor;
    const viaKey = { ...s.company.actor, viaKey: true } as Actor;
    const fundMember: Actor = { personId: await s.fund.person("member"), workspaceId: s.fund.id, role: "owner" };
    const otherCompany = s.companies[3].actor;
    for (const who of [guest, keyed, viaKey, fundMember, otherCompany]) expect(await readAnonymousStanding(who, s.viewId)).toEqual(NOT_AVAILABLE);
    for (const bad of ["x", "", 5, null, undefined, "00000000-0000-0000-0000-000000000000"]) expect(await readAnonymousStanding(s.company.actor, bad)).toEqual(NOT_AVAILABLE);
    // A Member of the company who sees its Metric reads it; one who does not is told the same as anyone.
    const blind: Actor = { personId: await s.company.w.person("member"), workspaceId: s.company.id, role: "member" };
    expect(await readAnonymousStanding(blind, s.viewId)).toEqual(NOT_AVAILABLE);
    expect((await readAnonymousStanding(await asMember(s.company), s.viewId)).ok).toBe(true);
    expect(await myAnonymousStandings(blind)).toEqual([]); // no card at all, not even "Not available": it would say a view was published
    expect(await myAnonymousStandings(guest)).toEqual([]);
    expect(await myAnonymousStandings(otherCompany)).toEqual([]);
    expect(await myAnonymousStandings(s.company.actor)).toHaveLength(1);
  });

  it("is Not available after the view is withdrawn, and when Offers are switched off", async () => {
    const s = await published(6);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    await withdrawAnonymousView(s.owner, s.viewId);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    expect(await events(s.company.id, "peer_standing.received_withdrawn")).toHaveLength(1);
  });

  it("is Not available when the fund's grant has ended, whatever the company has", async () => {
    const s = await published(6);
    expect((await readAnonymousStanding(s.company.actor, s.viewId)).ok).toBe(true);
    // Hosted with no grant: the key falls back to the free 3 peers.
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    expect(await readAnonymousStanding(s.owner, s.viewId)).toEqual(NOT_AVAILABLE);
  });
});

describe("differencing and probing", () => {
  it("shows only rounded figures, and never a result that differs by one company: it is the same or suppressed", async () => {
    const s = await published(7, 7, 5);
    const before = await readAnonymousStanding(s.company.actor, s.viewId);
    expect(before).toMatchObject({ ok: true, companies: "5 to 9" });
    if (!before.ok || before.middle === null) throw new Error("not shown");
    expect(before.middleHalf).toBeNull();
    for (const v of [before.middle]) { expect(v).toBe(roundedForShow(v, 0)); expect(VALUES.slice(0, 7)).not.toContain(v); }
    // One company leaves: the shown result is not recomputed without it. Back again: the same as before.
    const leaver = s.companies[6];
    await setOfferAnonymousStanding(leaver.actor, leaver.offer, false);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    await setOfferAnonymousStanding(leaver.actor, leaver.offer, true);
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(before);
    expect(JSON.stringify(before)).not.toContain(String(VALUES[6]));
  });

  it("keeps what is shown, and leaves out the band, when the company changes its own value and reads again, until the fund publishes anew", async () => {
    const s = await published(7);
    const first = await readAnonymousStanding(s.company.actor, s.viewId);
    await must(db().from("observations").update({ value: 987654 } as never).eq("metric_id", s.company.metric).eq("period_start", PERIOD));
    const second = await readAnonymousStanding(s.company.actor, s.viewId);
    if (!first.ok || !second.ok) throw new Error("not shown");
    expect({ ...second, own: null, band: null }).toEqual({ ...first, own: null, band: null });
    expect(second.own).toBe(987654);
    // The band is not worked out again from the new value: it is left out until the fund publishes anew, so the hidden edges cannot be found.
    expect(first.band).not.toBeNull();
    expect(second.band).toBeNull();
  });

  it("shows nothing, and does not work it out again, when what was kept is not of the current shape", async () => {
    const s = await published(7);
    await must(db().from("peer_standing_views").update({ shown: { period: PERIOD, count: 7 } } as never).eq("id", s.viewId));
    expect(await readAnonymousStanding(s.company.actor, s.viewId)).toEqual(NOT_AVAILABLE);
    expect(await readAnonymousStanding(s.owner, s.viewId)).toEqual(NOT_AVAILABLE);
  });

  it("lets only one of two publishes at once through when one is left of the day's three", async () => {
    const s = await setup(6);
    await on(s.companies);
    for (let i = 0; i < 2; i++) await withdrawAnonymousView(s.owner, (await publishAnonymousView(s.owner, request(s.companies))).id);
    const both = await Promise.allSettled([publishAnonymousView(s.owner, request(s.companies)), publishAnonymousView(s.owner, request(s.companies))]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("limits a fund to 3 views a day to one company, withdrawn ones counted, and still lets others in", async () => {
    const s = await setup(6);
    await on(s.companies);
    for (let i = 0; i < 3; i++) {
      const { id } = await publishAnonymousView(s.owner, request(s.companies));
      await withdrawAnonymousView(s.owner, id);
    }
    await expect(publishAnonymousView(s.owner, request(s.companies))).rejects.toThrow("Try again tomorrow");
    await expect(publishAnonymousView(s.owner, { ...request(s.companies), companyMetricId: s.companies[1].metric })).resolves.toBeTruthy();
  });
});

describe("rounding", () => {
  it("rounds to 2 significant figures and to the Metric's decimals, whichever is coarser", () => {
    expect(roundedForShow(1234567, 0)).toBe(1200000);
    expect(roundedForShow(105.4, 1)).toBe(110);
    expect(roundedForShow(3.14159, 1)).toBe(3.1);
    expect(roundedForShow(3.14159, 3)).toBe(3.1);
    expect(roundedForShow(-0.00004, 2)).toBe(-0);
    expect(roundedForShow(0, 2)).toBe(0);
  });
});
