// Making and withdrawing an Offer against the real database (spec 0088 ticket 4, #1993; GLOSSARY: Offer, Offered Metric, Accepts Offers):
// who may offer, every refusal, the Audit Log in both Workspaces, withdrawing, and the Offers D3 ends when their maker loses the right.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor, KeyActor } from "./actor";
import { Forbidden } from "./actor";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { applyChange } from "./metric-bulk";
import { handOverMetric } from "./metric-owner";
import { readOfferedMetrics } from "./offered-metrics";
import { metricDeletionWords } from "./metric-delete";
import { endLostOffers, listOfferTargets, listOffersOfMetric, makeOffer, withdrawOffer } from "./offers";
import { whoCanSee } from "./sharing";
import { forgetWorkspaceKey } from "./workspace-keys";
import { auditRowsOf, opened, organisationIdOf, workspace } from "./test/db-fixtures";

// A table whose reads fail while it is in this set: for showing that a failed read is never taken for lost sight.
const failing = new Set<string>();
const broken: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => unknown) => res({ data: null, error: { message: "boom" }, count: null }) : () => broken), apply: () => broken });
const realFrom = db().from.bind(db());
beforeEach(() => { vi.spyOn(db(), "from").mockImplementation(((table: string) => (failing.has(table) ? broken : realFrom(table))) as never); });
afterEach(() => { vi.restoreAllMocks(); failing.clear(); });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 92).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const NO_TARGET = "That Workspace does not take Offers from this one.";

/** A source Workspace (an Owner who owns the Metrics, a second Owner, an Admin, a Member, a Guest) and a target that accepts Offers. */
async function setup() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const owner2 = await src.person("owner");
  const admin = await src.person("admin");
  const member = await src.person("member");
  const guest = await src.person("guest");
  const m1 = await src.metric(owner, { name: "Pipeline" });
  const m2 = await src.metric(owner, { name: "Churn" });
  const adminMetric = await src.metric(admin, { name: "Admin Metric" });
  const memberMetric = await src.metric(member, { name: "Member Metric" });
  for (const m of [m1, m2, adminMetric, memberMetric]) await src.value(m.id, "2026-01-01", 10);
  const org = await organisationIdOf(src.id);
  const people: string[] = [];
  const made: string[] = [];
  cleanups.push(async () => { for (const w of made) { forgetWorkspaceKey(w); await db().from("workspaces").delete().eq("id", w); } if (people.length) await db().from("profiles").delete().in("id", people); });
  const target = async (over: Record<string, unknown> = {}, name = "Company") => {
    const id = randomUUID(); made.push(id);
    await must(db().from("workspaces").insert({ id, name, organisation_id: org, accepts_offers: true, ...over }));
    return id;
  };
  const t1 = await target();
  const tPerson = async (ws: string, role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: ws, user_id: id, role }));
    return id;
  };
  const reader = await tPerson(t1, "member");
  const live = async () => (await must(db().from("offers").select("id, metric_id, target_workspace_id, created_by, beyond_members, withdrawn_at").eq("source_workspace_id", src.id))) as { id: string; metric_id: number; target_workspace_id: string; created_by: string | null; beyond_members: boolean; withdrawn_at: string | null }[];
  const srcLog = (kind: string) => auditRowsOf(src.id, kind) as Promise<{ kind: string; details: Record<string, unknown> }[]>;
  const tgtLog = (ws: string, kind: string) => auditRowsOf(ws, kind) as Promise<{ kind: string; details: Record<string, unknown> }[]>;
  return {
    src, owner, owner2, admin, member, guest, m1, m2, adminMetric, memberMetric, org, t1, target, reader, live, srcLog, tgtLog,
    as: (id: string, role: Actor["role"]): Actor => src.actor(id, role),
    ownerActor: src.actor(owner, "owner"),
    read: async (metric: number) => (await readOfferedMetrics({ personId: reader, workspaceId: t1, role: "member" }, [metric], "member"))[metric] ?? null,
  };
}

describe("who has access, for an offered Metric", () => {
  it("names the target Workspace and nobody in it", async () => {
    const s = await setup();
    await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    const seen = await whoCanSee(s.ownerActor, "metric", s.m1.id);
    expect(seen.offeredTo).toEqual(["Company"]);
    expect(seen.people.map((p) => p.person)).not.toContain(s.reader);
  });
});

describe("makeOffer: who may", () => {
  it("lets the Metric Owner offer, with the switch for going beyond members off, and records it in both logs", async () => {
    const s = await setup();
    const r = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(r.status).toBe("made");
    const rows = await s.live();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: r.offerId, metric_id: s.m1.id, target_workspace_id: s.t1, created_by: s.owner, beyond_members: false, withdrawn_at: null });
    expect(await s.read(s.m1.id)).toBeTruthy();
    const log = await s.srcLog("offer.made");
    expect(log).toHaveLength(1);
    expect(log[0]!.details).toEqual({ offer: r.offerId, to: "Company" });
    // The target's log names the Metric and the source Workspace, never the person who made it.
    const tlog = await s.tgtLog(s.t1, "offer.received");
    expect(tlog).toHaveLength(1);
    expect(tlog[0]!.details).toEqual({ metric: "Pipeline", from: "Source dept" });
    expect(JSON.stringify(tlog)).not.toContain(s.owner);
  });

  it("lets an Owner offer only a Metric they see, and an Admin or a Member only their own", async () => {
    const s = await setup();
    // An Owner who neither owns nor sees the Metric: refused like a missing one.
    await expect(makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 })).rejects.toThrow(Forbidden);
    await s.src.share(s.m1.id, s.owner2);
    expect((await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 })).status).toBe("made");
    // An Admin or a Member who does not own the Metric, even when they see it, is refused; for their own it works.
    await s.src.share(s.m2.id, s.admin); await s.src.share(s.m2.id, s.member);
    for (const [id, role] of [[s.admin, "admin"], [s.member, "member"]] as const) {
      await expect(makeOffer(s.as(id, role), { metricId: s.m2.id, targetWorkspaceId: s.t1 })).rejects.toThrow(Forbidden);
    }
    expect((await makeOffer(s.as(s.admin, "admin"), { metricId: s.adminMetric.id, targetWorkspaceId: s.t1 })).status).toBe("made");
    expect((await makeOffer(s.as(s.member, "member"), { metricId: s.memberMetric.id, targetWorkspaceId: s.t1 })).status).toBe("made");
  });

  it("refuses a Guest, a key, a person who is no member, and a role the Actor claims but the membership does not give", async () => {
    const s = await setup();
    const ask = (a: Actor | KeyActor, metricId = s.m1.id) => makeOffer(a as Actor, { metricId, targetWorkspaceId: s.t1 });
    await expect(ask(s.as(s.guest, "guest"))).rejects.toThrow(Forbidden);
    await s.src.share(s.m1.id, s.member);
    await expect(ask(s.as(s.member, "owner"))).rejects.toThrow(Forbidden); // claims owner; the membership says member
    await expect(ask(s.as(s.guest, "owner"))).rejects.toThrow(Forbidden); // claims owner; the membership says guest
    await expect(ask({ ...s.ownerActor, key: { id: randomUUID(), scopes: ["read", "write"] } })).rejects.toThrow(Forbidden);
    await expect(ask({ personId: `t-${randomUUID()}`, workspaceId: s.src.id, role: "owner" })).rejects.toThrow(Forbidden);
    await expect(ask({ ...s.ownerActor, workspaceId: s.t1 })).rejects.toThrow(Forbidden); // a Workspace where the Metric is not
    expect(await s.live()).toEqual([]);
  });

  it("refuses a Contact and a Stand-in, and a Practice or Trial source Workspace", async () => {
    const s = await setup();
    const ask = (a: Actor) => makeOffer(a, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    const contact = await s.src.contact({ email: `c-${randomUUID()}@example.invalid` });
    await expect(ask({ personId: contact, workspaceId: s.src.id, role: "owner" })).rejects.toThrow(Forbidden);
    // A Stand-in answers for the owner through a Token but is no member.
    const standIn = await s.src.contact({ email: `s-${randomUUID()}@example.invalid` });
    await s.src.token(s.m1.id, s.owner, { stand_in_id: standIn, stands_in_for: s.owner, expires_at: new Date(Date.now() + 86400000).toISOString() });
    await expect(ask({ personId: standIn, workspaceId: s.src.id, role: "owner" })).rejects.toThrow(Forbidden);
    expect(await s.live()).toEqual([]);
    await s.src.trial("2099-01-01");
    await expect(ask(s.ownerActor)).rejects.toThrow(NO_TARGET);
    expect(await s.live()).toEqual([]);
    // A Practice Workspace as the source: its Owner is refused too, whatever the Organisation says.
    const pw = await workspace("Practice", { practice: true }); cleanups.push(async () => { forgetWorkspaceKey(pw.id); await pw.cleanup(); });
    const pOwner = await pw.person("owner", { id: pw.practiceFor! });
    const pm = await pw.metric(pOwner, { name: "Practice Metric" });
    await db().from("workspaces").update({ organisation_id: s.org }).eq("id", pw.id);
    await expect(makeOffer(pw.actor(pOwner, "owner"), { metricId: pm.id, targetWorkspaceId: s.t1 })).rejects.toThrow();
    expect(await must(db().from("offers").select("id").eq("source_workspace_id", pw.id))).toEqual([]);
  });

  it("refuses in the demo before anything else", async () => {
    const s = await setup();
    await expect(makeOffer({ ...s.ownerActor, workspaceId: "d3e00000-0000-4000-8000-000000000001" }, { metricId: s.m1.id, targetWorkspaceId: s.t1 })).rejects.toThrow(DemoReadOnly);
  });

  it("refuses a Metric that is unknown, not a number, or one a Total or a calculation of one makes unfit", async () => {
    const s = await setup();
    for (const bad of [999999999, 0, -1, 1.5, "1", null, undefined, {}]) {
      await expect(makeOffer(s.ownerActor, { metricId: bad, targetWorkspaceId: s.t1 })).rejects.toThrow(Forbidden);
    }
    const total = await s.src.metric(s.owner, { name: "All", sources: [], formula: "{-}", total_targets: "own", total_opened_at: new Date().toISOString() });
    const reads = await s.src.metric(s.owner, { name: "Reads", formula: `{${total.slug}}`, inputs_checked: true });
    for (const m of [total, reads]) await expect(makeOffer(s.ownerActor, { metricId: m.id, targetWorkspaceId: s.t1 })).rejects.toThrow(/cannot be offered/);
    await s.src.patchMetric(s.m2.id, { archived_at: new Date().toISOString() });
    await expect(makeOffer(s.ownerActor, { metricId: s.m2.id, targetWorkspaceId: s.t1 })).rejects.toThrow(/archived/);
    expect(await s.live()).toEqual([]);
  });
});

describe("makeOffer: the target", () => {
  it("gives one answer for every Workspace that cannot take it", async () => {
    const s = await setup();
    const notAccepting = await s.target({ accepts_offers: false }, "Closed");
    const trial = await s.target({ trial_ends_at: new Date(Date.now() + 86400000).toISOString() }, "Trial");
    const practice = await s.target({ practice_for: s.owner }, "Practice");
    const org = (await must(db().from("organisations").insert({ name: "Another" }).select("id").single())) as { id: string };
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", org.id); });
    const other = await s.target({ organisation_id: org.id }, "Elsewhere");
    for (const id of [notAccepting, trial, practice, other, s.src.id, randomUUID(), "d3e00000-0000-4000-8000-000000000001", "not-a-uuid", "", 5, null, undefined, { id: s.t1 }]) {
      await expect(makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: id })).rejects.toThrow(NO_TARGET);
    }
    expect(await s.live()).toEqual([]);
  });

  it("answers 'already' for a second live Offer, and a new Offer after a withdrawal", async () => {
    const s = await setup();
    const first = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    const again = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(again).toEqual({ status: "already", offerId: first.offerId });
    expect(await s.live()).toHaveLength(1);
    expect(await s.srcLog("offer.made")).toHaveLength(1);
    await withdrawOffer(s.ownerActor, first.offerId);
    const next = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(next.status).toBe("made");
    expect(next.offerId).not.toBe(first.offerId);
    // The withdrawn one stays withdrawn: an Offer is never revived.
    expect((await s.live()).find((o) => o.id === first.offerId)?.withdrawn_at).not.toBeNull();
  });

  it("is refused by the database too, when the target stops accepting between the check and the insert", async () => {
    const s = await setup();
    await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.t1));
    const raw = await db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.t1, metric_id: s.m1.id, created_by: s.owner });
    expect(raw.error?.code).toBe("ZF490");
  });
});

describe("listOfferTargets", () => {
  it("lists only accepting, ordinary Workspaces of the Organisation without a live Offer of it, with id and name only", async () => {
    const s = await setup();
    const b = await s.target({}, "Another dept");
    const closed = await s.target({ accepts_offers: false }, "Closed");
    const trial = await s.target({ trial_ends_at: new Date(Date.now() + 86400000).toISOString() }, "Trial");
    // Other test files' accepting Workspaces sit in the same implicit Organisation: look only at the ones this test made.
    const made: string[] = [b, closed, trial, s.t1];
    const mine = async () => (await listOfferTargets(s.ownerActor, s.m1.id)).filter((w) => made.includes(w.id));
    expect((await mine()).sort((x, y) => x.name.localeCompare(y.name))).toEqual([{ id: b, name: "Another dept" }, { id: s.t1, name: "Company" }]);
    expect((await mine()).map((w) => w.id)).not.toContain(closed);
    expect((await mine()).map((w) => w.id)).not.toContain(trial);
    await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(await mine()).toEqual([{ id: b, name: "Another dept" }]);
  });

  it("is empty for anyone who may not offer the Metric, and for a Metric that cannot be offered", async () => {
    const s = await setup();
    expect(await listOfferTargets(s.as(s.member, "member"), s.m1.id)).toEqual([]);
    expect(await listOfferTargets(s.as(s.owner2, "owner"), s.m1.id)).toEqual([]); // does not see it
    expect(await listOfferTargets(s.as(s.guest, "guest"), s.m1.id)).toEqual([]);
    expect(await listOfferTargets({ ...s.ownerActor, key: { id: randomUUID(), scopes: ["read"] } } as unknown as Actor, s.m1.id)).toEqual([]);
    await s.src.patchMetric(s.m2.id, { archived_at: new Date().toISOString() });
    expect(await listOfferTargets(s.ownerActor, s.m2.id)).toEqual([]);
  });
});

describe("withdrawOffer", () => {
  it("lets its maker, the Metric Owner and an Owner withdraw, and refuses the rest with one answer", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2);
    const byOwner2 = (await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId; // maker: a second Owner
    const t2 = await s.target({}, "Second");
    await s.src.share(s.m1.id, s.member);
    // The Member sees the Metric but is neither its maker, its owner nor an Owner.
    await expect(withdrawOffer(s.as(s.member, "member"), byOwner2)).rejects.toThrow("You may not withdraw this Offer.");
    await expect(withdrawOffer(s.as(s.guest, "guest"), byOwner2)).rejects.toThrow(Forbidden);
    await expect(withdrawOffer({ ...s.ownerActor, key: { id: randomUUID(), scopes: ["write"] } } as unknown as Actor, byOwner2)).rejects.toThrow(Forbidden);
    for (const bad of ["x", "", 3, null, undefined, randomUUID()]) await expect(withdrawOffer(s.ownerActor, bad)).rejects.toThrow("You may not withdraw this Offer.");
    // Another Workspace's person cannot touch it either, and is told the same as for an id that is no Offer at all.
    await expect(withdrawOffer({ personId: s.reader, workspaceId: s.t1, role: "owner" }, byOwner2)).rejects.toThrow(Forbidden);
    await expect(withdrawOffer({ personId: s.reader, workspaceId: s.t1, role: "member" }, byOwner2)).rejects.toThrow("You may not withdraw this Offer.");
    await expect(withdrawOffer({ personId: s.reader, workspaceId: s.t1, role: "member" }, randomUUID())).rejects.toThrow("You may not withdraw this Offer.");
    expect((await s.live()).every((o) => o.withdrawn_at === null)).toBe(true);
    expect(await withdrawOffer(s.as(s.owner2, "owner"), byOwner2)).toEqual({ withdrawn: true }); // the maker
    const one = (await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId;
    expect(await withdrawOffer(s.as(s.owner2, "owner"), one)).toEqual({ withdrawn: true }); // an Owner (not the maker, not the Metric Owner)
    const two = (await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: t2 })).offerId;
    expect(await withdrawOffer(s.ownerActor, two)).toEqual({ withdrawn: true }); // the Metric Owner, not the maker
    expect(await s.read(s.m1.id)).toBeNull();
  });

  it("changes nothing and writes nothing when it is already withdrawn, and records the first one in both logs", async () => {
    const s = await setup();
    const { offerId } = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(await withdrawOffer(s.ownerActor, offerId)).toEqual({ withdrawn: true });
    const at = (await s.live())[0]!.withdrawn_at;
    expect(await withdrawOffer(s.ownerActor, offerId)).toEqual({ withdrawn: false });
    expect((await s.live())[0]!.withdrawn_at).toBe(at);
    expect((await s.srcLog("offer.withdrawn")).map((e) => e.details)).toEqual([{ offer: offerId, to: "Company" }]);
    expect((await s.tgtLog(s.t1, "offer.received_ended")).map((e) => e.details)).toEqual([{ metric: "Pipeline", from: "Source dept" }]);
  });

  it("refuses in the demo before anything else", async () => {
    const s = await setup();
    await expect(withdrawOffer({ ...s.ownerActor, workspaceId: "d3e00000-0000-4000-8000-000000000001" }, randomUUID())).rejects.toThrow(DemoReadOnly);
  });
});

describe("listOffersOfMetric", () => {
  it("shows the Metric Owner and Owners every Offer, a maker their own, and everyone else nothing", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2); await s.src.share(s.m1.id, s.admin); await s.src.share(s.m1.id, s.member);
    const t2 = await s.target({}, "Second");
    await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: t2 });
    expect((await listOffersOfMetric(s.ownerActor, s.m1.id)).map((o) => o.targetName).sort()).toEqual(["Company", "Second"]);
    expect((await listOffersOfMetric(s.as(s.owner2, "owner"), s.m1.id)).map((o) => o.targetName).sort()).toEqual(["Company", "Second"]);
    expect((await listOffersOfMetric(s.as(s.admin, "admin"), s.m1.id))).toEqual([]);
    expect((await listOffersOfMetric(s.as(s.member, "member"), s.m1.id))).toEqual([]);
    expect(await listOffersOfMetric(s.as(s.guest, "guest"), s.m1.id)).toEqual([]);
    // Someone who does not see the Metric gets nothing, even as an Owner.
    expect(await listOffersOfMetric(s.as(s.owner2, "owner"), s.m2.id)).toEqual([]);
    await s.src.unshare(s.m1.id, s.owner2);
    expect(await listOffersOfMetric(s.as(s.owner2, "owner"), s.m1.id)).toEqual([]);
  });

  it("shows states: live, paused while archived, and ended with the reason", async () => {
    const s = await setup();
    const t2 = await s.target({}, "Second");
    const a = (await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId;
    const b = (await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: t2 })).offerId;
    await withdrawOffer(s.ownerActor, b);
    const states = async () => Object.fromEntries((await listOffersOfMetric(s.ownerActor, s.m1.id)).map((o) => [o.id, o]));
    expect((await states())[a]).toMatchObject({ state: "live", endedBecause: null });
    expect((await states())[b]).toMatchObject({ state: "ended", endedBecause: "Withdrawn" });
    await s.src.patchMetric(s.m1.id, { archived_at: new Date().toISOString() });
    expect((await states())[a]!.state).toBe("paused");
    expect(await s.read(s.m1.id)).toBeNull(); // paused: not served
    await s.src.patchMetric(s.m1.id, { archived_at: null });
    expect((await states())[a]!.state).toBe("live"); // and it resumes: an archived Metric's Offer is never ended
    // Switching Accepts Offers off ends it without a source entry: the reason is the Workspace's.
    await must(db().rpc("set_accepts_offers", { p_workspace: s.t1, p_on: false, p_by: s.reader, p_by_name: "" }));
    expect((await states())[a]).toMatchObject({ state: "ended", endedBecause: "The Workspace stopped accepting Offers" });
  });
});

describe("Offers that D3 no longer serves", () => {
  it("ends the Offer of a maker who lost the right to offer, writes the entry, and never revives it", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2);
    const { offerId } = await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect(await s.read(s.m1.id)).toBeTruthy();
    await s.src.setRole(s.owner2, "member"); // no longer an Owner, and not the Metric Owner
    expect(await s.read(s.m1.id)).toBeNull(); // the read function already refuses it
    const listed = await listOffersOfMetric(s.ownerActor, s.m1.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: offerId, state: "ended", endedBecause: "Ended: the person who offered it no longer may offer this Metric" });
    expect((await s.srcLog("offer.ended")).map((e) => e.details)).toEqual([{ offer: offerId, to: "Company" }]);
    expect((await s.tgtLog(s.t1, "offer.received_ended")).length).toBe(1);
    // Regaining the role does not bring it back.
    await s.src.setRole(s.owner2, "owner");
    expect(await s.read(s.m1.id)).toBeNull();
    expect((await listOffersOfMetric(s.ownerActor, s.m1.id))[0]!.state).toBe("ended");
    expect(await s.srcLog("offer.ended")).toHaveLength(1);
  });

  it("ends nothing when a read of what the maker sees fails, not even the Offers already known to be lost", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2);
    const lost = (await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId;
    const t2 = await s.target({}, "Second");
    const fine = (await makeOffer(s.as(s.admin, "admin"), { metricId: s.adminMetric.id, targetWorkspaceId: t2 })).offerId;
    await s.src.setRole(s.owner2, "member"); // lost the right: known without any read of sight
    await expect(endLostOffers(s.src.id, undefined, async () => { throw new Error("database down"); })).rejects.toThrow("database down");
    expect((await s.live()).every((o) => o.withdrawn_at === null)).toBe(true);
    expect(await s.srcLog("offer.ended")).toEqual([]);
    // The listing still loads while the sweep fails, and a sweep that works ends only the lost one.
    expect(await endLostOffers(s.src.id)).toBe(1);
    expect((await s.live()).filter((o) => o.withdrawn_at !== null).map((o) => o.id)).toEqual([lost]);
    expect((await s.live()).find((o) => o.id === fine)?.withdrawn_at).toBeNull();
  });

  it("ends no Offer when any read behind what the maker sees fails (shares, group members, tokens, Groups, memberships, dashboards, decks)", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2); // the maker really sees it through a Share: a Share read that fails open would look like lost sight
    await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    for (const table of ["shares", "group_members", "tokens", "groups", "memberships", "dashboards", "decks"]) {
      failing.add(table);
      try { await expect(endLostOffers(s.src.id, s.m1.id)).rejects.toThrow(); } finally { failing.delete(table); }
      expect((await s.live()).every((o) => o.withdrawn_at === null), table).toBe(true);
    }
    expect(await endLostOffers(s.src.id, s.m1.id)).toBe(0); // all reads fine: it stands
    expect(await s.srcLog("offer.ended")).toEqual([]);
  });

  it("keeps the paused Offer of an archived Metric through a sweep", async () => {
    const s = await setup();
    const { offerId } = await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    await s.src.patchMetric(s.m1.id, { archived_at: new Date().toISOString() });
    expect(await endLostOffers(s.src.id)).toBe(0);
    expect((await s.live()).find((o) => o.id === offerId)?.withdrawn_at).toBeNull();
  });

  it("tells only the Metric Owner how many Offers deleting it would end", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2);
    await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 });
    expect((await metricDeletionWords(s.ownerActor, s.m1.id)).also_changes.join(" ")).toMatch(/offered to 1 other Workspace/);
    const other = await metricDeletionWords(s.as(s.owner2, "owner"), s.m1.id);
    expect(other.also_changes).toEqual([]);
    expect(JSON.stringify(other)).not.toMatch(/offer/i);
  });

  it("ends the Offer of a maker who lost sight of the Metric, and of a maker who left", async () => {
    const s = await setup();
    await s.src.share(s.m1.id, s.owner2);
    await s.src.share(s.m2.id, s.owner2);
    const sight = (await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId;
    const left = (await makeOffer(s.as(s.owner2, "owner"), { metricId: s.m2.id, targetWorkspaceId: s.t1 })).offerId;
    await s.src.unshare(s.m1.id, s.owner2);
    await s.src.dropMember(s.owner2);
    const one = await listOffersOfMetric(s.ownerActor, s.m1.id);
    const two = await listOffersOfMetric(s.ownerActor, s.m2.id);
    expect(one[0]).toMatchObject({ id: sight, state: "ended" });
    expect(two[0]).toMatchObject({ id: left, state: "ended" });
  });

  it("ends the previous owner's Offers at a hand-over and tells the new owner; Offers of an Owner who made them stay", async () => {
    const s = await setup();
    const own = (await makeOffer(s.ownerActor, { metricId: s.m1.id, targetWorkspaceId: s.t1 })).offerId;
    await s.src.share(s.m1.id, s.member);
    await handOverMetric(s.ownerActor, s.m1.id, s.member);
    // The old owner is an Owner of the Workspace and still sees the Metric as Editor, so their Offer keeps standing (D3).
    expect((await s.live()).find((o) => o.id === own)?.withdrawn_at).toBeNull();
    // A Member's own Metric is handed to another Member: the Offer the first Member made ends.
    const member2 = await s.src.person("member");
    const mine = (await makeOffer(s.as(s.member, "member"), { metricId: s.memberMetric.id, targetWorkspaceId: s.t1 })).offerId;
    await s.src.share(s.memberMetric.id, member2);
    await handOverMetric(s.as(s.member, "member"), s.memberMetric.id, member2);
    const row = (await s.live()).find((o) => o.id === mine)!;
    expect(row.withdrawn_at).not.toBeNull();
    expect((await s.srcLog("offer.ended")).map((e) => e.details.offer)).toEqual([mine]);
    const { data: notes } = await db().from("deliveries").select("*").eq("workspace_id", s.src.id).eq("recipient_id", member2);
    const subjects = (await opened("deliveries", s.src.id, notes)).map((n) => String(n.subject));
    expect(subjects.some((t) => /Offer of Member Metric ended/.test(t))).toBe(true);
  });
});

describe("a Rating (spec 0122)", () => {
  it("is not offered, and one that has an Offer from some other way is never served", async () => {
    const s = await setup();
    const rating = await s.src.metric(s.owner, { name: "Mood", kind: "rating", aggregation: "last", scale: [{ label: "Low", value: 1 }, { label: "High", value: 2 }] });
    await expect(makeOffer(s.ownerActor, { metricId: rating.id, targetWorkspaceId: s.t1 })).rejects.toThrow(/A Rating cannot be offered/);
    expect(await s.live()).toHaveLength(0);
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.t1, metric_id: rating.id, created_by: s.owner, beyond_members: false, allow_calculations: false, anonymous_standing: false }));
    expect(await s.read(rating.id)).toBeNull();
  });
});

describe("Offers of many Metrics handed over at once", () => {
  it("tells the new owner once", async () => {
    const s = await setup();
    const second = await s.src.metric(s.member, { name: "Second Member Metric" });
    const ids = [s.memberMetric.id, second.id];
    // A Member's Offers end with the hand-over: their maker loses the right.
    for (const metricId of ids) {
      await makeOffer(s.as(s.member, "member"), { metricId, targetWorkspaceId: s.t1 });
      await s.src.share(metricId, s.admin);
    }
    expect(await applyChange(s.as(s.member, "member"), "owner", ids, { to: s.admin })).toMatchObject({ changed: 2 });
    expect((await s.live()).every((o) => o.withdrawn_at)).toBe(true);
    const sent = await must(db().from("deliveries").select("id").eq("workspace_id", s.src.id).eq("recipient_id", s.admin).eq("kind", "notice"));
    expect(sent).toHaveLength(1);
  });
});
