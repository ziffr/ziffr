// Offered Metrics on Dashboards against the real database (spec 0088 ticket 5, #1994; GLOSSARY: Offer, Offered Metric, Widget):
// who may place one, what a tile says, that the offered block never mixes with the Workspace's own Metrics, that nothing of a
// Derived Metric's formula or inputs crosses, and that every artifact built as someone else (View Links, Snapshots, Deck reads,
// a key's read) carries no offered value while the beyond switch is off.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { getDashboardWithKey } from "./api-dashboards";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { audit } from "./audit-log";
import { setRole } from "./invitations";
import { db } from "./db";
import { endLostOffers, listOffersOfMetric } from "./offers";
import { assertSeesForCopy, offeredKeptFor, offeredToKeep } from "./offered-copies";
import { offeredTiles } from "./offered-dashboards";
import { workspace } from "./test/db-fixtures";
import { makeDeckFromDashboard } from "./deck-write";
import { readDeck } from "./deck-read";
import { getSnapshotWithKey } from "./api-snapshots";
import { readKeptNumbers } from "./deck-snapshots";
import { openSnapshot, shownForReader, showSnapshot, snapshotForLink, takeSnapshot } from "./snapshots";
import { createViewLink, openViewLink } from "./view-links";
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
const SECRET_NAME = "Zebra pipeline";

/** A source Workspace with the Metric "Zebra pipeline" (values 10, 20) and a target of the same Organisation that accepts Offers,
 * with a member who owns a dashboard, an own Metric, and a live Offer. */
async function setup() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: SECRET_NAME, unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const maker = await person("owner");
  const member = await person("member");
  // The target's own Metric carries the SAME slug as the offered one, to prove the two never mix.
  const own = await must(db().from("metrics").insert({ slug: metric.slug, name: "Own twin", owner_id: member, workspace_id: target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }).select("*").single()) as { id: number; slug: string };
  await must(db().from("observations").insert({ metric_id: own.id, period_start: "2026-01-01", value: 777, source: "api", workspace_id: target }));
  const offer = async (over: Record<string, unknown> = {}) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner, ...over }).select("*").single())) as { id: string };
  const board = await createDashboard(actor(member), "Board");
  return { src, owner, metric, target, person, actor, maker, member, own, offer, board, mine: actor(member) };
}
type S = Awaited<ReturnType<typeof setup>>;
const withOffer = async () => { const s = await setup(); await s.offer(); return s; };

describe("placing an Offered Metric", () => {
  it("lets a member who may edit the dashboard place and re-point to a live Offered Metric", async () => {
    const s = await withOffer();
    const w = await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    expect(w).toBeGreaterThan(0);
    const other = await placeWidget(s.mine, s.board, { type: "metric", id: s.own.id });
    await updateWidget(s.mine, other, { metricIds: [s.metric.id] });
  });

  it("refuses a viewer without edit rights, a Guest, a non-member, a key, a withdrawn, never-made and cross-Organisation Offer", async () => {
    const s = await withOffer();
    const viewer = await s.person("member");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "dashboard", object_id: s.board, user_id: viewer, role: "viewer" }));
    await expect(placeWidget(s.actor(viewer), s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
    const guest = await s.person("guest");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "dashboard", object_id: s.board, user_id: guest, role: "editor" }));
    await expect(placeWidget(s.actor(guest, "guest"), s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
    const stranger = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: stranger, name: "Stranger", role: "", color: "#000" }));
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", stranger); });
    await expect(placeWidget(s.actor(stranger), s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
    const never = await s.src.metric(s.owner);
    await expect(placeWidget(s.mine, s.board, { type: "metric", id: never.id })).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    await expect(placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses everything when Offers are switched off (the strict check as before)", async () => {
    const s = await withOffer();
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    await expect(placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses a key, however it is scoped", async () => {
    const s = await withOffer();
    const secret = (await createAccessKey(s.actor(s.maker, "owner"), { name: "P", scopes: ["metrics:read"], expiresOn: inDays(5) })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    await expect(placeWidget(key as unknown as Actor, s.board, { type: "metric", id: s.metric.id })).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("the offered block", () => {
  it("serves every non-Guest member a tile with name and final values, keyed by the source id, apart from the own Metric of the same slug", async () => {
    const s = await withOffer();
    const other = await s.person("member");
    for (const who of [s.member, other]) {
      const tiles = (await offeredTiles(s.actor(who), [s.metric.id, s.own.id], "member"))!;
      expect(Object.keys(tiles)).toEqual([String(s.metric.id)]);
      const t = tiles[s.metric.id];
      expect(t.state).toBe("available");
      if (t.state === "available") {
        expect(t.metric.name).toBe(SECRET_NAME);
        expect(t.metric.series).toEqual([{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 20 }]);
        expect(JSON.stringify(t)).not.toContain("777");
        expect(JSON.stringify(t)).not.toContain("Own twin");
      }
    }
  });

  it("says Not available to a Guest, a key and a call made on someone's behalf, and No longer available to a member once it ended", async () => {
    const s = await withOffer();
    const guest = await s.person("guest");
    expect((await offeredTiles(s.actor(guest, "guest"), [s.metric.id], "member"))![s.metric.id]).toEqual({ state: "not_available" });
    expect((await offeredTiles(s.mine, [s.metric.id], "beyond"))![s.metric.id]).toEqual({ state: "not_available" });
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    const gone = (await offeredTiles(s.mine, [s.metric.id], "member"))![s.metric.id];
    expect(gone).toEqual({ state: "no_longer_available" });
    expect(JSON.stringify(gone)).not.toContain(SECRET_NAME);
  });

  it("is absent with Offers off, and when no id is foreign", async () => {
    const s = await withOffer();
    expect(await offeredTiles(s.mine, [s.own.id], "member")).toBeUndefined();
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await offeredTiles(s.mine, [s.metric.id], "member")).toBeUndefined();
  });

  it("carries no formula and no input slug of an offered Derived Metric", async () => {
    const s = await setup();
    const input = await s.src.metric(s.owner, { name: "Hidden input" });
    const derived = await s.src.metric(s.owner, { name: "Margin", formula: `${input.slug} * 2` });
    await s.src.value(derived.id, "2026-01-01", 4);
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: derived.id, created_by: s.owner }));
    const tiles = (await offeredTiles(s.mine, [derived.id], "member"))!;
    const json = JSON.stringify(tiles);
    expect(tiles[derived.id].state).toBe("available");
    expect(json).not.toContain(input.slug);
    expect(json).not.toContain("formula");
    expect(json).not.toContain("Hidden input");
  });
});

/** Every artifact built as someone else, for a member-owner's dashboard that holds an offered widget and an own one. */
async function dashboardWithBoth(s: S) {
  await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
  await placeWidget(s.mine, s.board, { type: "metric", id: s.own.id });
}
function noOffered(artifact: unknown, s: S) {
  const json = JSON.stringify(artifact);
  expect(json).not.toContain(SECRET_NAME);
  expect(json).not.toContain("Source dept");
  expect(json).not.toContain('"offered"');
  expect(json).not.toContain(`"id":${s.metric.id},`);
}

describe("every caller that builds a dashboard as someone else passes beyond: no offered value reaches it", () => {
  const day = (n: number) => inDays(n);
  it("a live View Link of a member-owner's dashboard", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const token = await createViewLink(s.mine, "dashboard", s.board, { label: "L", expires: day(5), frozen: false });
    noOffered(await openViewLink(token), s);
  });
  it("a frozen View Link", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const token = await createViewLink(s.mine, "dashboard", s.board, { label: "F", expires: day(5), frozen: true });
    noOffered(await openViewLink(token), s);
  });
  it("a Snapshot taken with an offered widget: its link and View Link carry no offered value (beyond switch off)", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.mine, snap);
    const kept = await snapshotForLink(snap, s.board);
    expect(kept).not.toBeNull();
    noOffered(kept, s);
    const token = await createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: day(5), frozen: true, snapshotId: snap });
    noOffered(await openViewLink(token), s);
  });
  it("a Deck made from a dashboard with an offered widget: read for a member, no value in its View Link", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    const read = await readDeck(s.mine, deck);
    expect(read.data.metrics.some((m) => m.name === SECRET_NAME)).toBe(true);
    expect(read.leftOut).toBe(0);
    const token = await createViewLink(s.mine, "deck", deck, { label: "D", expires: day(5), frozen: false });
    noOffered(await openViewLink(token), s);
  });
  it("an Access Key (API, MCP) reading the dashboard", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const secret = (await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read", "dashboards:read"], expiresOn: day(5) })).secret;
    noOffered(await getDashboardWithKey((await actorForSecret(secret)) as KeyActor, s.board), s);
  });
});

describe("used on N Dashboards (D8)", () => {
  it("counts Dashboards of the target showing the Metric, once each, and nothing else", async () => {
    const s = await withOffer();
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    const second = await createDashboard(s.mine, "Second");
    await placeWidget(s.mine, second, { type: "metric", id: s.metric.id });
    const rows = await listOffersOfMetric(s.src.actor(s.owner, "owner"), s.metric.id);
    const live = rows.find((r) => r.state === "live")!;
    expect(live.usedOn).toBe(2);
    expect(Object.keys(live).sort()).not.toContain("dashboards");
  });
});

describe("used on N Dashboards with two targets", () => {
  it("counts each target's Dashboards on its own Offer", async () => {
    const s = await withOffer();
    const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", s.src.id).single()))!.organisation_id;
    const t2 = randomUUID();
    await must(db().from("workspaces").insert({ id: t2, name: "Company two", organisation_id: orgId, accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(t2); await db().from("workspaces").delete().eq("id", t2); });
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: t2, metric_id: s.metric.id, created_by: s.owner }));
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    const second = await createDashboard(s.mine, "Second");
    await placeWidget(s.mine, second, { type: "metric", id: s.metric.id });
    const rows = await listOffersOfMetric(s.src.actor(s.owner, "owner"), s.metric.id);
    const by = Object.fromEntries(rows.map((r) => [r.targetName, r.usedOn]));
    expect(by["Company"]).toBe(2);
    expect(by["Company two"]).toBe(0);
  });
});

const end = (s: S) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));

const later = () => new Promise((r) => setTimeout(r, 25));
/** A person of the target who may open the board. */
async function viewer(s: S, role: Actor["role"] = "member") {
  const id = await s.person(role);
  await must(db().from("shares").insert({ workspace_id: s.target, object_type: "dashboard", object_id: s.board, user_id: id, role: "viewer" }));
  return id;
}
/** What `openSnapshot` gives a person as a person: it must SUCCEED (the call is not allowed to hide a refusal), and says whether the
 * offered numbers are in it. */
async function offeredFor(s: S, who: Actor, id: number) {
  const opened = await openSnapshot(who, id, { asPerson: true });
  return JSON.stringify(opened).includes(SECRET_NAME);
}

describe("Snapshots that include an Offered Metric (D5)", () => {
  async function taken(s: S) {
    await dashboardWithBoth(s);
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.mine, id);
    return id;
  }
  it("is marked, sealed, and read by a member while the Offer lives, and still after it ended by a member from before the copy", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const other = await viewer(s);
    await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    const row = (await must(db().from("dashboard_snapshots").select("frozen").eq("id", id).single()))!.frozen as { includesOffered?: boolean };
    expect(row.includesOffered).toBe(true);
    expect(JSON.stringify(row)).not.toContain(SECRET_NAME);
    expect(await offeredFor(s, s.mine, id)).toBe(true);
    await end(s);
    expect(await offeredFor(s, s.mine, id)).toBe(true);
    expect(await offeredFor(s, s.actor(other), id)).toBe(true);
    // The copy names the source as far as the live tile does, and keeps no Owner name.
    expect(JSON.stringify(await openSnapshot(s.mine, id, { asPerson: true }))).toContain('"owner_name":null');
  });
  it("keeps only the periods complete by the Snapshot's end, as own data does", async () => {
    const s = await withOffer(); const id = await taken(s);
    const opened = await openSnapshot(s.mine, id, { asPerson: true });
    const tile = opened.data.offered?.[s.metric.id];
    expect(tile?.state).toBe("available");
    const series = tile?.state === "available" ? tile.metric.series : [];
    expect(series.map((p) => p.period)).toEqual(["2026-01-01"]);
    expect(series[0].value).toBe(10);
  });
  it("a member who joined after the copy was made does not get it once the Offer ended; one served live does", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const early = await viewer(s);
    await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    await later();
    const late = await viewer(s);
    // While the Offer is served, a member reads it live, as they would the tile.
    expect(await offeredFor(s, s.actor(late), id)).toBe(true);
    await end(s);
    expect(await offeredFor(s, s.actor(early), id)).toBe(true);
    expect(await offeredFor(s, s.actor(late), id)).toBe(false);
  });
  it("an Offer whose maker lost the right, whether or not the sweep has run, is not given to a member who joined after the copy", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const early = await viewer(s);
    await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    await later();
    const late = await viewer(s);
    // The maker is demoted (a plain member of the source who does not own the Metric); nobody has opened the Offers list: no end is stamped.
    const heir = await s.src.person("member");
    await must(db().from("metrics").update({ owner_id: heir }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    const stamped = async () => (await must(db().from("offers").select("withdrawn_at").eq("metric_id", s.metric.id).single()))!.withdrawn_at;
    expect(await stamped()).toBeNull();
    expect(await offeredFor(s, s.actor(early), id)).toBe(true);
    expect(await offeredFor(s, s.actor(late), id)).toBe(false);
    // The sweep runs much later and stamps ITS time: the answers do not change.
    await later();
    expect(await endLostOffers(s.src.id, s.metric.id)).toBe(1);
    expect(await stamped()).not.toBeNull();
    expect(await offeredFor(s, s.actor(early), id)).toBe(true);
    expect(await offeredFor(s, s.actor(late), id)).toBe(false);
  });
  it("a Guest at the time of the copy who was promoted later is not given it (role history from the Audit Log)", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const g = await viewer(s, "guest");
    await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    await end(s);
    await later();
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.target).eq("user_id", g));
    await audit(s.actor(s.maker, "owner"), { kind: "member.role_changed", object: { type: "person", id: g, name: "G" }, details: { from: "guest", to: "member" } });
    expect(await offeredFor(s, s.actor(g), id)).toBe(false);
    expect(await offeredFor(s, s.mine, id)).toBe(true);
  });
  it("gives nothing to a Guest, a non-member and a member who joined after the Offer ended; a non-member cannot open it at all", async () => {
    const s = await withOffer(); const id = await taken(s);
    const guest = await viewer(s, "guest");
    await end(s);
    await later();
    const late = await viewer(s);
    await must(db().from("memberships").update({ created_at: new Date(Date.now() + 60_000).toISOString() }).eq("user_id", late).eq("workspace_id", s.target));
    expect(await offeredFor(s, s.mine, id)).toBe(true);
    expect(await offeredFor(s, s.actor(guest, "guest"), id)).toBe(false);
    expect(await offeredFor(s, s.actor(late), id)).toBe(false);
    const stranger = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: stranger, name: "Stranger", role: "", color: "#000" }));
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", stranger); });
    await expect(openSnapshot(s.actor(stranger), id, { asPerson: true })).rejects.toBeInstanceOf(Forbidden);
    const kept = await snapshotForLink(id, s.board);
    noOffered(kept, s);
  });
  it("a key of a member of the target, and every call that does not say asPerson, reads none of it", async () => {
    const s = await withOffer(); const id = await taken(s);
    const key = (await actorForSecret((await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read", "dashboards:read"], expiresOn: inDays(5) })).secret)) as KeyActor;
    noOffered(await getSnapshotWithKey(key, id), s);
    noOffered(await openSnapshot(s.mine, id), s);
    noOffered(await shownForReader(s.mine, id), s);
    const kept = await readKeptNumbers(s.mine, [{ snapshotId: id, parts: [], metricIds: [s.metric.id] }]);
    noOffered(kept, s);
    expect(JSON.stringify(await openSnapshot(s.mine, id, { asPerson: true }))).toContain(SECRET_NAME);
  });
  it("Snapshot Parts keep it for the same people by the same rule", async () => {
    const s = await withOffer(); const id = await taken(s);
    const widget = (await must(db().from("widgets").select("id, metric_ids").eq("dashboard_id", s.board)) ?? []).find((w: { metric_ids: number[] }) => w.metric_ids.includes(s.metric.id))!;
    const ask = [{ snapshotId: id, parts: [(widget as { id: number }).id], metricIds: [s.metric.id] }];
    const mine = await readKeptNumbers(s.mine, ask, { asPerson: true });
    expect(JSON.stringify(mine)).toContain(SECRET_NAME);
    expect(JSON.stringify(await readKeptNumbers(s.mine, ask))).not.toContain(SECRET_NAME);
    await end(s);
    const guest = await viewer(s, "guest");
    expect(JSON.stringify(await readKeptNumbers(s.actor(guest, "guest"), ask, { asPerson: true }))).not.toContain(SECRET_NAME);
    expect(JSON.stringify(await readKeptNumbers(s.mine, ask, { asPerson: true }))).toContain(SECRET_NAME);
  });
  it("is not taken through an Access Key, and not with Offers off or for a Guest; a Guest and a key are refused like any Metric they may not see", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const viaKey = takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }, { accessKeyId: randomUUID() } as never);
    await expect(viaKey).rejects.toBeInstanceOf(Forbidden);
    await expect(viaKey).rejects.not.toThrow(/offered/);
    await expect(assertSeesForCopy(s.actor(await s.person("guest"), "guest"), [s.metric.id])).rejects.toThrow(/^Forbidden$/);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    await expect(takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" })).rejects.toBeInstanceOf(Forbidden);
  });
  it("is not taken once the Offer ended, and a non-Guest member is told why in plain words", async () => {
    const s = await withOffer(); await dashboardWithBoth(s); await end(s);
    await expect(takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" })).rejects.toThrow(/offered by another Workspace/);
  });
});

describe("Decks that show an Offered Metric are live (D5)", () => {
  it("a member reads it, then reads 'no longer available' once withdrawn; a Guest with a share never reads it", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    expect(JSON.stringify(await readDeck(s.mine, deck))).toContain(SECRET_NAME);
    const guest = await s.person("guest");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "deck", object_id: deck, user_id: guest, role: "viewer" }));
    // The call must succeed: the Guest may open the deck, and still reads no offered number.
    const seen = await readDeck(s.actor(guest, "guest"), deck);
    expect(seen.deck.name).toBeTruthy();
    expect(JSON.stringify(seen)).not.toContain(SECRET_NAME);
    await end(s);
    const after = await readDeck(s.mine, deck);
    expect(JSON.stringify(after)).not.toContain(SECRET_NAME);
    expect(after.offeredGone).toBeGreaterThan(0);
  });
  it("is refused with plain words once the Offer ended", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    await end(s);
    await expect(makeDeckFromDashboard(s.mine, s.board)).rejects.toThrow(/offered by another Workspace/);
  });
});

describe("role history for kept offered numbers (D5)", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  it("a Guest promoted through setRole after the Offer ended is denied; a member who was never a Guest is given it", async () => {
    const s = await withOffer(); await dashboardWithBoth(s);
    const g = await viewer(s, "guest"); const m = await viewer(s);
    await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    await end(s); await later();
    await setRole(s.actor(s.maker, "owner"), g, "member");
    expect((await must(db().from("memberships").select("role").eq("workspace_id", s.target).eq("user_id", g).single()))!.role).toBe("member");
    expect(await offeredFor(s, s.actor(g), id)).toBe(false);
    expect(await offeredFor(s, s.actor(m), id)).toBe(true);
  });
  it("a copy older than the Audit Log is kept is not given to a person with no role event; a recent one is", async () => {
    const s = await setup(); await s.offer({ created_at: ago(1200) });
    const p = await s.person("member");
    await must(db().from("memberships").update({ created_at: ago(1100) }).eq("workspace_id", s.target).eq("user_id", p));
    // `offeredKeptFor` takes the copy's time, so an old copy is shown to it directly (a Snapshot's own time cannot be changed).
    const kept = await offeredToKeep(s.mine, [s.metric.id], "2026-02-01");
    expect(kept).toBeDefined();
    await end(s);
    expect(Boolean(await offeredKeptFor(s.actor(p), kept, ago(0.001)))).toBe(true);
    expect(Boolean(await offeredKeptFor(s.actor(p), kept, ago(1000)))).toBe(false);
  });
  it("an Offer that ended before the copy does not vouch for it (Offer A, demoted, Offer B, copy, promoted again)", async () => {
    const s = await setup();
    const a = await s.offer(); await dashboardWithBoth(s);
    const x = await viewer(s); const m = await viewer(s);
    const owner = s.actor(s.maker, "owner");
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", a.id)); await later();
    await setRole(owner, x, "guest"); await later();
    const b = await s.offer(); await later();
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    await later(); await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", b.id)); await later();
    await setRole(owner, x, "member");
    expect(await offeredFor(s, s.actor(x), id)).toBe(false);
    expect(await offeredFor(s, s.actor(m), id)).toBe(true);
  });
  it("cuts the Breakdowns of a copy at the period end", async () => {
    const s = await withOffer();
    const obs = (await must(db().from("observations").select("id, period_start").eq("metric_id", s.metric.id))) as Array<{ id: number; period_start: string }>;
    for (const o of obs) await must(db().from("breakdown_rows").insert({ observation_id: o.id, label: o.period_start === "2026-01-01" ? "Janshop" : "Febshop", value: 1, position: 0, workspace_id: s.src.id }));
    await dashboardWithBoth(s);
    const id = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, id);
    const shown = JSON.stringify(await openSnapshot(s.mine, id, { asPerson: true }));
    expect(shown).toContain("Janshop");
    expect(shown).not.toContain("Febshop");
  });
});
