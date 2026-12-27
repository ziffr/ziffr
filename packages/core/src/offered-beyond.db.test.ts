// The beyond-members switch of an Offer against the real database (spec 0088 ticket 7, #1996; GLOSSARY: Offer, Offered Metric,
// View Link, Snapshot, Deck, Guest). Who may turn it on and off, both Audit Logs, and for every caller that reads beyond the
// target's members: switch off = nothing; on = the value with the plain tile; off again = gone; Offer withdrawn = gone; the
// maker lost the right = gone. Inside-only words (description, owner) never reach an outsider.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { getDashboardWithKey } from "./api-dashboards";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { setOfferBeyondMembers } from "./offers";
import { sealedAuditRowIn } from "./audit-log";
import { emptyInLink } from "./view-links";
import { offeredKeptFor } from "./offered-copies";
import { readDeck } from "./deck-read";
import { offeredTiles } from "./offered-dashboards";
import { workspace } from "./test/db-fixtures";
import { makeDeckFromDashboard } from "./deck-write";
import { showSnapshot, snapshotForLink, takeSnapshot } from "./snapshots";
import { readOfferedMetrics } from "./offered-metrics";
import { createViewLink, offeredInLink, openViewLink } from "./view-links";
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
const NAME = "Zebra pipeline";
const DESCRIPTION = "Inside words about the zebra herd";

async function setup() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: NAME, unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  await must(db().from("metrics").update({ description: DESCRIPTION }).eq("id", metric.id));
  const ownerName = String((await must(db().from("profiles").select("name").eq("id", owner).single()))!.name);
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
  const member = await person("member");
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner }).select("*").single())) as { id: string };
  const board = await createDashboard(actor(member), "Board");
  const mine = actor(member);
  await placeWidget(mine, board, { type: "metric", id: metric.id });
  const srcOwner: Actor = { personId: owner, workspaceId: src.id, role: "owner" };
  const flip = (on: boolean) => setOfferBeyondMembers(srcOwner, offerRow.id, on);
  return { src, owner, ownerName, metric, target, person, actor, member, mine, board, offerRow, srcOwner, flip };
}
type S = Awaited<ReturnType<typeof setup>>;

/** True when what an outsider receives holds the offered number; also proves no inside-only word rides along. */
function carries(s: S, payload: unknown, expectValue: boolean, inside = false) {
  const json = JSON.stringify(payload);
  expect(json.includes(NAME)).toBe(expectValue);
  // A Guest is a person of the target and reads the tile like an own Metric (description included); a link's reader never does.
  if (!inside) expect(json).not.toContain(DESCRIPTION);
  expect(json).not.toContain(s.ownerName);
}

const day = () => inDays(5);

// Each caller is built while the switch is as the case says; `make` returns a reader of what the outsider gets.
const callers: { name: string; inside?: boolean; make: (s: S) => Promise<() => Promise<unknown>> }[] = [
  { name: "a live View Link", make: async (s) => { const t = await createViewLink(s.mine, "dashboard", s.board, { label: "L", expires: day(), frozen: false }); return () => openViewLink(t); } },
  { name: "a frozen View Link", make: async (s) => { const t = await createViewLink(s.mine, "dashboard", s.board, { label: "F", expires: day(), frozen: true }); return () => openViewLink(t); } },
  { name: "a Snapshot link", make: async (s) => {
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
    const t = await createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: day(), frozen: true, snapshotId: snap });
    return () => openViewLink(t);
  } },
  { name: "a live Deck link", make: async (s) => { const deck = await makeDeckFromDashboard(s.mine, s.board); const t = await createViewLink(s.mine, "deck", deck, { label: "D", expires: day(), frozen: false }); return () => openViewLink(t); } },
  { name: "a frozen Deck link", make: async (s) => { const deck = await makeDeckFromDashboard(s.mine, s.board); const t = await createViewLink(s.mine, "deck", deck, { label: "DF", expires: day(), frozen: true }); return () => openViewLink(t); } },
  { name: "a Guest of the target", inside: true, make: async (s) => { const g = await s.person("guest"); return async () => offeredTiles(s.actor(g, "guest"), [s.metric.id], "beyond"); } },
];

describe.each(callers)("$name", (c) => {
  it("carries nothing while the switch is off, even if switched on after it was made (frozen copies)", async () => {
    const s = await setup();
    const read = await c.make(s);
    carries(s, await read(), false, c.inside);
  });

  it("carries the number once the switch is on (live) or was on when made (copies), and loses it when switched off, withdrawn or the maker lost the right", async () => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    const read = await c.make(s);
    carries(s, await read(), true, c.inside);
    // Off again: gone at once, also in copies (their values stay stored, never read).
    await s.flip(false);
    carries(s, await read(), false, c.inside);
    // On again: back for as long as the Offer stands.
    await s.flip(true);
    carries(s, await read(), true, c.inside);
    // The maker lost the right (D3): the Offer's maker is no longer the Metric Owner or an Owner of the source.
    const other = await s.src.person("member");
    await must(db().from("metrics").update({ owner_id: other }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    carries(s, await read(), false, c.inside);
    await must(db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    await must(db().from("metrics").update({ owner_id: s.owner }).eq("id", s.metric.id));
    carries(s, await read(), true, c.inside);
    // Withdrawn: final.
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    carries(s, await read(), false, c.inside);
  });
});

describe("a copy made while the switch was off never goes beyond members", () => {
  it("stays out of a Snapshot link when the switch is turned on later", async () => {
    const s = await setup();
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
    await s.flip(true);
    const t = await createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: day(), frozen: true, snapshotId: snap });
    carries(s, await openViewLink(t), false);
  });
});

describe("a frozen Deck link made with the switch on, then switched off", () => {
  it("keeps no value, breakdown, target or series of the offered Metric in the payload", async () => {
    const s = await setup();
    await s.flip(true);
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    const t = await createViewLink(s.mine, "deck", deck, { label: "DF", expires: day(), frozen: true });
    const before = (await openViewLink(t))!;
    expect(JSON.stringify(before)).toContain(NAME);
    await s.flip(false);
    const after = (await openViewLink(t))!;
    const data = after.data;
    const id = String(s.metric.id);
    expect(data.metrics.some((m) => m.id === s.metric.id || m.name === NAME)).toBe(false);
    expect(Object.keys(data.series).some((slug) => slug === s.metric.slug)).toBe(false);
    for (const map of [data.breakdowns, data.targets, data.pending, data.projections, data.locked, data.condensed ?? {}, data.soFar ?? {}]) expect(Object.keys(map)).not.toContain(id);
    expect(JSON.stringify(after).includes(NAME)).toBe(false);
    expect(JSON.stringify(after)).not.toContain(DESCRIPTION);
  });
});

describe("an Access Key reading the dashboard", () => {
  it("carries nothing, switch off or on (a key's read has no offered value)", async () => {
    const s = await setup();
    const secret = (await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read", "dashboards:read"], expiresOn: inDays(5) })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    carries(s, await getDashboardWithKey(key, s.board), false);
    await s.flip(true);
    carries(s, await getDashboardWithKey(key, s.board), false);
  });

  it("answers a story widget over a Metric closed to programs without its title and typed words", async () => {
    const s = await setup();
    const typed = { kicker: "Walrus kicker", headline: "Walrus headline", subline: "Walrus subline", footnote: "Walrus footnote", source: "Walrus source" };
    const id = await placeWidget(s.mine, s.board, { type: "spec", template: "story", metricIds: [s.metric.id], settings: typed });
    await must(db().from("widgets").update({ title: "Walrus title" }).eq("id", id));
    const secret = (await createAccessKey(s.mine, { name: "P", scopes: ["dashboards:read"], expiresOn: inDays(5) })).secret;
    const read = await getDashboardWithKey((await actorForSecret(secret)) as KeyActor, s.board);
    const w = read.widgets.find((x) => x.id === id)!;
    expect(w).toMatchObject({ view: "story", title: null, metrics: [] });
    expect(w.words).toBeUndefined();
    expect(JSON.stringify(read)).not.toContain("Walrus");
  });
});

describe("who may switch, and both Audit Logs", () => {
  it("lets the Metric Owner and a Workspace Owner switch, and refuses everyone else with the same words", async () => {
    const s = await setup();
    const admin = await s.src.person("admin");
    const guest = await s.src.person("guest");
    const memberOfSource = await s.src.person("member");
    const as = (id: string, role: Actor["role"]): Actor => ({ personId: id, workspaceId: s.src.id, role });
    // An Admin who does not own the Metric may not (D3); a member, a Guest and someone of the target may not.
    for (const who of [as(admin, "admin"), as(guest, "guest"), as(memberOfSource, "member"), s.actor(s.member)]) {
      await expect(setOfferBeyondMembers(who, s.offerRow.id, true)).rejects.toBeInstanceOf(Forbidden);
    }
    const key = (await actorForSecret((await createAccessKey(s.srcOwner, { name: "K", scopes: ["metrics:read"], expiresOn: inDays(5) })).secret)) as KeyActor;
    await expect(setOfferBeyondMembers(key as unknown as Actor, s.offerRow.id, true)).rejects.toBeInstanceOf(Forbidden);
    // Bad shapes are refused too.
    await expect(setOfferBeyondMembers(s.srcOwner, "nope", true)).rejects.toBeInstanceOf(Error);
    await expect(setOfferBeyondMembers(s.srcOwner, s.offerRow.id, "yes")).rejects.toBeInstanceOf(Error);
    await expect(setOfferBeyondMembers(s.srcOwner, randomUUID(), true)).rejects.toBeInstanceOf(Forbidden);
    // An Admin who owns the Metric may.
    await must(db().from("metrics").update({ owner_id: admin }).eq("id", s.metric.id));
    expect((await setOfferBeyondMembers(as(admin, "admin"), s.offerRow.id, true)).changed).toBe(true);
  });

  it("writes one entry in the source and one in the target, the target's without a person; an unchanged value writes nothing; a withdrawn Offer is refused", async () => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    expect((await s.flip(true)).changed).toBe(false);
    const rows = async (ws: string, kind: string) => (await must(db().from("audit_events").select("*").eq("workspace_id", ws).eq("kind", kind))) as Record<string, unknown>[];
    expect(await rows(s.src.id, "offer.beyond_changed")).toHaveLength(1);
    const theirs = await rows(s.target, "offer.received_beyond_changed");
    expect(theirs).toHaveLength(1);
    const text = JSON.stringify(theirs[0]);
    // Names are sealed in the row; what shows is that it names no person.
    expect((theirs[0] as { actor_id: unknown }).actor_id).toBeNull();
    expect(text).not.toContain(s.ownerName);
    await s.flip(false);
    expect(await rows(s.src.id, "offer.beyond_changed")).toHaveLength(2);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    await expect(s.flip(true)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("an Access Key of a target member (always beyond, D1) and the API read", () => {
  it("reads the offered number through the one read function only while the switch is on, and is gone when it is turned off, the Offer withdrawn or the maker lost the right", async () => {
    const s = await setup();
    const secret = (await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read"], expiresOn: inDays(5) })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    const read = async () => (await readOfferedMetrics(key, [s.metric.id], "member"))[s.metric.id];
    expect(await read()).toBeNull();
    await s.flip(true);
    const got = await read();
    expect(got?.name).toBe(NAME);
    expect(got?.owner_name).toBeNull();
    await s.flip(false);
    expect(await read()).toBeNull();
    await s.flip(true);
    expect((await read())?.name).toBe(NAME);
    const other = await s.src.person("member");
    await must(db().from("metrics").update({ owner_id: other }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    expect(await read()).toBeNull();
    await must(db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    await must(db().from("metrics").update({ owner_id: s.owner }).eq("id", s.metric.id));
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    expect(await read()).toBeNull();
  });
});

describe("what a copy keeps", () => {
  it("stores no inside-only word of an offered Metric in a copy made while the switch was on", async () => {
    const s = await setup();
    await s.flip(true);
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
    const stored = await snapshotForLink(snap, s.board, undefined, true);
    expect(JSON.stringify(stored)).toContain(NAME);
    expect(JSON.stringify(stored)).not.toContain(DESCRIPTION);
    expect(JSON.stringify(stored)).not.toContain(s.ownerName);
  });
});

describe("the database function", () => {
  it("writes nothing, not even an entry, when the Offer was withdrawn or already has the value asked for meanwhile", async () => {
    const s = await setup();
    const count = async () => ((await must(db().from("audit_events").select("id").eq("workspace_id", s.src.id).eq("kind", "offer.beyond_changed"))) as unknown[]).length;
    const call = async () => (await db().rpc("set_offer_beyond_members", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: true, p_source_event: null, p_target_event: null })).data;
    // Already off and asked off: nothing, no entry.
    expect((await db().rpc("set_offer_beyond_members", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: false, p_source_event: null, p_target_event: null })).data).toBe(false);
    expect(await count()).toBe(0);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    expect(await call()).toBe(false);
    expect(await count()).toBe(0);
    // A live Offer asked to change without its two events is refused whole: the value stays.
    const t = await setup();
    const refused = await db().rpc("set_offer_beyond_members", { p_offer: t.offerRow.id, p_source: t.src.id, p_on: true, p_source_event: null, p_target_event: null });
    expect(refused.error).not.toBeNull();
    expect((await must(db().from("offers").select("beyond_members").eq("id", t.offerRow.id).single()))!.beyond_members).toBe(false);
  });

  it("lets a Workspace Owner who is not the Metric Owner and a member who owns the Metric switch", async () => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    // Turning it off only takes access away: any Workspace Owner may, even one who does not see the Metric.
    const second = await s.src.person("owner");
    expect((await setOfferBeyondMembers({ personId: second, workspaceId: s.src.id, role: "owner" }, s.offerRow.id, false)).changed).toBe(true);
    // A member who owns the Metric may turn it on.
    const mem = await s.src.person("member");
    await must(db().from("metrics").update({ owner_id: mem }).eq("id", s.metric.id));
    expect((await setOfferBeyondMembers({ personId: mem, workspaceId: s.src.id, role: "member" }, s.offerRow.id, true)).changed).toBe(true);
  });
});

const gateOff = () => must(db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"));

describe("the Installation gate (Offers switched off by the operator) after links were made with the switch on", () => {
  const frozen: { name: string; make: (s: S) => Promise<string> }[] = [
    { name: "a frozen dashboard link", make: (s) => createViewLink(s.mine, "dashboard", s.board, { label: "F", expires: day(), frozen: true }) },
    { name: "a frozen Deck link", make: async (s) => createViewLink(s.mine, "deck", await makeDeckFromDashboard(s.mine, s.board), { label: "DF", expires: day(), frozen: true }) },
    { name: "a Snapshot link", make: async (s) => {
      const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
      return createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: day(), frozen: true, snapshotId: snap });
    } },
  ];
  it.each(frozen)("$name serves nothing of the offered Metric once the gate is off", async (c) => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    const t = await c.make(s);
    expect(JSON.stringify(await openViewLink(t))).toContain(NAME);
    await gateOff();
    const after = await openViewLink(t);
    expect(JSON.stringify(after)).not.toContain(NAME);
    if (after) {
      expect(after.data.metrics.some((m) => m.id === s.metric.id)).toBe(false);
      for (const map of [after.data.breakdowns, after.data.targets]) expect(Object.keys(map)).not.toContain(String(s.metric.id));
    }
  });
});

describe("setOfferBeyondMembers and the gate", () => {
  it("refuses turning ON while Offers are off for the Installation, and still turns OFF", async () => {
    const s = await setup();
    await gateOff();
    await expect(s.flip(true)).rejects.toBeInstanceOf(Forbidden);
    expect((await must(db().from("offers").select("beyond_members").eq("id", s.offerRow.id).single()))!.beyond_members).toBe(false);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    expect((await s.flip(true)).changed).toBe(true);
    await gateOff();
    expect((await s.flip(false)).changed).toBe(true);
  });
});

describe("who may turn the switch OFF", () => {
  it("refuses a member of the target and a plain Member or Admin of the source, and allows the maker who lost the right", async () => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    const mem = await s.src.person("member");
    const admin = await s.src.person("admin");
    const as = (id: string, role: Actor["role"]): Actor => ({ personId: id, workspaceId: s.src.id, role });
    for (const who of [s.actor(s.member), as(mem, "member"), as(admin, "admin")]) {
      await expect(setOfferBeyondMembers(who, s.offerRow.id, false)).rejects.toBeInstanceOf(Forbidden);
    }
    expect((await must(db().from("offers").select("beyond_members").eq("id", s.offerRow.id).single()))!.beyond_members).toBe(true);
    // The maker stays allowed to take access away after losing the owner role and the Metric.
    await must(db().from("metrics").update({ owner_id: mem }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.owner));
    expect((await setOfferBeyondMembers(as(s.owner, "member"), s.offerRow.id, false)).changed).toBe(true);
  });
});

describe("the database function checks the events against the locked Offer", () => {
  it("refuses an event that names another Metric, changes nothing and writes nothing; the right events pass", async () => {
    const s = await setup();
    const other = await s.src.metric(s.owner, { name: "Other number", unit: "EUR" });
    const count = async () => ((await must(db().from("audit_events").select("id").in("workspace_id", [s.src.id, s.target]).in("kind", ["offer.beyond_changed", "offer.received_beyond_changed"]))) as unknown[]).length;
    const events = async (metricId: number) => ({
      p_source_event: await sealedAuditRowIn(s.src.id, s.owner, { kind: "offer.beyond_changed", object: { type: "metric", id: metricId, name: "x" }, details: { offer: s.offerRow.id, to: "Company", beyond: "on" } }),
      p_target_event: await sealedAuditRowIn(s.target, null, { kind: "offer.received_beyond_changed", object: { type: "workspace", id: s.target, name: "Company" }, details: { metric: "x", from: "Source", beyond: "on" } }, "Another Workspace of your Organisation"),
    });
    const wrong = await db().rpc("set_offer_beyond_members", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: true, ...(await events(other.id)) });
    expect(wrong.error).not.toBeNull();
    expect((await must(db().from("offers").select("beyond_members").eq("id", s.offerRow.id).single()))!.beyond_members).toBe(false);
    expect(await count()).toBe(0);
    const right = await db().rpc("set_offer_beyond_members", { p_offer: s.offerRow.id, p_source: s.src.id, p_on: true, ...(await events(s.metric.id)) });
    expect(right.error).toBeNull();
    expect(right.data).toBe(true);
    expect(await count()).toBe(2);
  });
});

describe("a Deck owner with an offered slide makes a Deck link", () => {
  it("works with the switch on (the link carries the number) and off (it works and carries none)", async () => {
    const s = await setup();
    expect((await s.flip(true)).changed).toBe(true);
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    expect(Array.isArray(await emptyInLink(s.mine, "deck", deck, null))).toBe(true);
    const t = await createViewLink(s.mine, "deck", deck, { label: "D", expires: day(), frozen: false });
    expect(JSON.stringify(await openViewLink(t))).toContain(NAME);
    await s.flip(false);
    expect(Array.isArray(await emptyInLink(s.mine, "deck", deck, null))).toBe(true);
    const t2 = await createViewLink(s.mine, "deck", deck, { label: "D2", expires: day(), frozen: false });
    const after = await openViewLink(t2);
    expect(after).not.toBeNull();
    expect(JSON.stringify(after)).not.toContain(NAME);
  });
});

describe("the notice before a link is made (spec 0100 ticket 5)", () => {
  it("counts the offered numbers on a Dashboard and a Deck for their owner only, names nothing, and says nothing with Offers off", async () => {
    const s = await setup();
    expect(await offeredInLink(s.mine, "dashboard", s.board)).toBe(1);
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    expect(await offeredInLink(s.mine, "deck", deck)).toBe(1);
    // Whatever the switch says, the answer is a number.
    expect((await s.flip(true)).changed).toBe(true);
    expect(await offeredInLink(s.mine, "dashboard", s.board)).toBe(1);
    // Not the owner: refused, in the one way.
    const other = await s.person("member");
    await expect(offeredInLink(s.actor(other), "dashboard", s.board)).rejects.toBeInstanceOf(Forbidden);
    await expect(offeredInLink(s.actor(other), "deck", deck)).rejects.toBeInstanceOf(Forbidden);
    // Offers off on the Installation: nothing to say.
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await offeredInLink(s.mine, "dashboard", s.board)).toBe(0);
  });
});

describe("a Guest of the target, end to end", () => {
  it("gets no member read, and only what a copy made with the switch on kept", async () => {
    const s = await setup();
    const g = await s.person("guest");
    const guest = s.actor(g, "guest");
    // Never a member read, whatever the switch says.
    expect((await s.flip(true)).changed).toBe(true);
    const asMember = await readOfferedMetrics(guest, [s.metric.id], "member");
    expect(asMember[s.metric.id] ?? null).toBeNull();
    // A copy made while the switch was off carries no `beyond` tile: the Guest gets nothing from it, even with the switch on now.
    const read = await readOfferedMetrics(s.actor(s.member), [s.metric.id], "member");
    const metric = read[s.metric.id]!;
    expect(metric).toBeTruthy();
    const old = await offeredKeptFor(guest, { [s.metric.id]: { state: "available", metric } }, new Date().toISOString());
    expect(old).toBeUndefined();
    const fresh = await offeredKeptFor(guest, { [s.metric.id]: { state: "available", metric, beyond: true } }, new Date().toISOString());
    expect(Object.keys(fresh ?? {})).toContain(String(s.metric.id));
    // Switched off: a deck read by the Guest (who has no role on the deck) stays refused, and the kept copy gives nothing.
    await s.flip(false);
    expect(await offeredKeptFor(guest, { [s.metric.id]: { state: "available", metric, beyond: true } }, new Date().toISOString())).toBeUndefined();
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    await expect(readDeck(guest, deck)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("a Deck read for a file (PDF, PowerPoint) is beyond members, like a View Link (spec 0100 decision 9, owner decision 2026-12-10)", () => {
  it("leaves an offered slide out with a count while the switch is off, carries the number without a source name or an owner while it is on, and the screen's read is not changed", async () => {
    const s = await setup();
    const deck = await makeDeckFromDashboard(s.mine, s.board);
    // Off: the file holds nothing of the number; the slide goes, counted. The member's own screen read still has it.
    const off = await readDeck(s.mine, deck, { forFile: true });
    expect(JSON.stringify(off)).not.toContain(NAME);
    expect(off.leftOut).toBeGreaterThan(0);
    expect(JSON.stringify(await readDeck(s.mine, deck))).toContain(NAME);
    // On: the number is in the file's read, with what an Offer carries and nothing inside-only.
    await s.flip(true);
    const on = await readDeck(s.mine, deck, { forFile: true });
    carries(s, on, true);
    expect(on.leftOut).toBe(0);
    // Off again: gone.
    await s.flip(false);
    expect(JSON.stringify(await readDeck(s.mine, deck, { forFile: true }))).not.toContain(NAME);
  });
});
