// "Where does each stand?" over Offered Metrics, against the real database (spec 0097 ticket 4, spec 0088, spec 0100; GLOSSARY: Peer
// standing, Offered Metric, Offer, Approval, Feature Access): a person for themselves in the target Workspace may use the peers their
// Workspace is offered, read as a member through the analysis adapter; a Guest, a key and a person with no such Offer get the one
// plain refusal; an Offer that ended drops its peer out and the result says "n of m inputs used" without a name; a value waiting for
// Approval in the source never counts; the gate counts offered peers like any. Written for CI; needs a local Supabase.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCloudFeatureAccount } from "@ziffr/core/feature-access";
import type { Actor } from "@ziffr/core/actor";
import { canvasAdd, createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { takeSnapshot } from "@ziffr/core/snapshots";
import { createViewLink, openViewLink } from "@ziffr/core/view-links";
import { db } from "@ziffr/core/db";
import { organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { forgetWorkspaceKey } from "@ziffr/core/workspace-keys";
import { askStanding } from "./ask";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
beforeEach(async () => { await gate(true); });
afterEach(async () => { await gate(false); delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });
const month = (i: number) => `2026-${String(i + 1).padStart(2, "0")}-01`;
const text = (x: unknown) => JSON.stringify(x);

/** A fund (target) of one Organisation with two companies (sources) and a stranger Workspace of the same Organisation that is offered the same Metrics under none. */
async function setup() {
  const src = await workspace("Company A"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const src2 = await workspace("Company B");
  const orgId = await organisationIdOf(src.id);
  await must(db().from("workspaces").update({ organisation_id: orgId }).eq("id", src2.id));
  cleanups.push(async () => { forgetWorkspaceKey(src2.id); await src2.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const owner2 = await src2.person("owner"); await src2.person("owner");
  const mkTarget = async (name: string) => {
    const id = randomUUID();
    await must(db().from("workspaces").insert({ id, name, organisation_id: orgId, accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(id); await db().from("workspaces").delete().eq("id", id); });
    return id;
  };
  const fund = await mkTarget("Fund");
  const other = await mkTarget("Other fund");
  const people: string[] = [];
  cleanups.push(async () => { if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (ws: string, role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: ws, user_id: id, role }));
    return id;
  };
  const memberId = await person(fund, "member");
  const guestId = await person(fund, "guest");
  const colleague = () => person(fund, "member");
  const otherMember = await person(other, "member");
  const as = (id: string, ws: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: ws, role });
  const mine = as(memberId, fund);
  const ownMetric = async (name: string, base: number, owned = memberId) => {
    const m = await must(db().from("metrics").insert({ slug: `own-${randomUUID().slice(0, 8)}`, name, owner_id: owned, workspace_id: fund, unit: "%", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher" }).select("id, slug").single());
    for (let i = 0; i < 6; i++) await must(db().from("observations").insert({ metric_id: m.id, period_start: month(i), value: base + i, source: "api", workspace_id: fund }));
    return m;
  };
  const offered = async (w: typeof src, ownerId: string, name: string, base: number, to = fund) => {
    const m = await w.metric(ownerId, { name, unit: "%" });
    for (let i = 0; i < 6; i++) await w.value(m.id, month(i), base + i);
    const offer = await must(db().from("offers").insert({ source_workspace_id: w.id, target_workspace_id: to, metric_id: m.id, created_by: ownerId }).select("id").single());
    return { ...m, offer: offer.id as string };
  };
  const withdraw = (id: string) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", id));
  return { src, src2, owner, owner2, fund, other, memberId, guestId, colleague, otherMember, mine, as, ownMetric, offered, withdraw };
}
type S = Awaited<ReturnType<typeof setup>>;

// An own Metric and three offered ones: Acme and Beta from company A, Cora from company B (a peer of the same name as an own one).
async function fundWithPeers(s: S) {
  const own = await s.ownMetric("Dune NRR", 80);
  const a = await s.offered(s.src, s.owner, "Acme NRR", 100);
  const b = await s.offered(s.src, s.owner, "Beta NRR", 90);
  const c = await s.offered(s.src2, s.owner2, "Cora NRR", 95);
  await canvasAdd(s.mine, [a.id, b.id, c.id]);
  return { own, a, b, c };
}

describe("offered peers in a standing", () => {
  it("counts the Offered Metrics of the fund beside its own, says offered, and carries no id, slug or reserved key", async () => {
    const s = await setup();
    const { own, a, b, c } = await fundWithPeers(s);
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id, c.id] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = text(r);
    expect(r.offered).toBe(true);
    expect(out).toContain("Acme NRR");
    expect(out).toContain("Includes numbers offered by other Workspaces.");
    expect(r.takeaway.kind).toBe("answer");
    for (const m of [own, a, b, c]) { expect(out).not.toContain(m.slug); expect(out).not.toContain(`"id":"${m.id}"`); expect(out).not.toContain(`"${m.id}"`); expect(r.takeaway ? text(r.takeaway) : "").not.toContain(String(m.id)); }
    expect(out).not.toContain("offered:");
    // An own-only standing is not marked.
    const o2 = await s.ownMetric("Eve NRR", 70); const o3 = await s.ownMetric("Fay NRR", 60);
    const plain = await askStanding(s.mine, { peers: [own.id, o2.id, o3.id] });
    expect(plain.ok && plain.offered).toBe(false);
  });

  it("names a peer once even when two Metrics share a name, and counts all of them", async () => {
    const s = await setup();
    const own = await s.ownMetric("Acme NRR", 80);
    const a = await s.offered(s.src, s.owner, "Acme NRR", 100);
    const c = await s.offered(s.src2, s.owner2, "Acme NRR", 95);
    await canvasAdd(s.mine, [a.id, c.id]);
    const r = await askStanding(s.mine, { peers: [own.id, a.id, c.id] });
    expect(r.ok && r.takeaway.kind).toBe("answer");
    expect(r.ok && text(r.takeaway)).toContain("Company A");
    expect(r.ok && text(r.takeaway)).toContain("Company B");
  });

  it("drops a peer whose Offer was withdrawn, says how many were used without naming it, and refuses below 3", async () => {
    const s = await setup();
    const { own, a, b, c } = await fundWithPeers(s);
    const all = [own.id, a.id, b.id, c.id];
    await s.withdraw(c.offer);
    const r = await askStanding(s.mine, { peers: all });
    expect(r.ok && r.takeaway.kind).toBe("answer");
    const out = r.ok ? text(r) : "";
    expect(out).toContain("3 of 4 inputs used");
    expect(out).not.toContain("Cora");
    await s.withdraw(b.offer);
    expect(await askStanding(s.mine, { peers: all })).toEqual({ ok: false, message: "No longer available" });
  });

  it("answers the same plain words for an Offer never made to this Workspace, a Metric that does not exist and an own Metric hidden from the person", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    // Offered to a different fund only: the stranger is not offered to this one, though it is of the same Organisation.
    const strange = await s.offered(s.src, s.owner, "Secret NRR", 50, s.other);
    const hiddenOwn = await s.ownMetric("Hidden NRR", 40, await s.colleague());
    const nope = await askStanding(s.mine, { peers: [own.id, a.id, 987654321] });
    expect(nope).toMatchObject({ ok: false });
    expect(await askStanding(s.mine, { peers: [own.id, a.id, strange.id] })).toEqual(nope);
    expect(await askStanding(s.mine, { peers: [own.id, a.id, hiddenOwn.id] })).toEqual(nope);
    expect(text(await askStanding(s.mine, { peers: [own.id, a.id, strange.id] }))).not.toContain("Secret");
    // The control: the same pick without the stranger works.
    expect((await askStanding(s.mine, { peers: [own.id, a.id, b.id] })).ok).toBe(true);
  });

  it("does not use an Offer that is not on the person's canvas when it has ended, and uses none for a Guest or a key", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    const loose = await s.offered(s.src, s.owner, "Loose NRR", 30);
    await s.withdraw(loose.offer);
    const gone = await askStanding(s.mine, { peers: [own.id, a.id, loose.id] });
    expect(gone).toMatchObject({ ok: false, message: expect.not.stringContaining("Loose") });
    expect(gone).toEqual(await askStanding(s.mine, { peers: [own.id, a.id, 987654321] }));
    const guest = s.as(s.guestId, s.fund, "guest");
    const key = { ...s.mine, viaKey: true as const };
    const nope = await askStanding(s.mine, { peers: [own.id, a.id, 987654321] });
    for (const who of [guest, key]) expect(await askStanding(who, { peers: [own.id, a.id, b.id] })).toEqual(nope);
    // The stranger's member of the other fund reads nothing of this fund's Offers.
    expect(await askStanding(s.as(s.otherMember, s.other), { peers: [a.id, b.id, own.id] })).toEqual(nope);
  });

  it("leaves a value waiting for Approval in the source out, so the newest period is an earlier one", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    const first = await askStanding(s.mine, { peers: [own.id, a.id, b.id] });
    expect(first.ok && text(first.takeaway)).toContain("June 2026");
    await must(db().from("period_states").insert({ metric_id: a.id, period_start: month(5), state: "approval", workspace_id: s.src.id }));
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id] });
    expect(r.ok && text(r.takeaway)).not.toContain("June 2026");
    expect(r.ok && text(r.takeaway)).toContain("May 2026");
  });

  it("counts offered peers in the gate: four picks over the free 3 are refused in words, offered or not", async () => {
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    const s = await setup();
    const { own, a, b, c } = await fundWithPeers(s);
    // The standing follows the full analysis (spec 0116): the fund needs a Billing Owner whose account has it.
    const payer = await s.colleague();
    await must(db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.fund).eq("user_id", payer));
    await must(db().from("workspace_billing").upsert({ workspace_id: s.fund, billing_owner_id: payer }));
    await setCloudFeatureAccount({ cloud: true }, { account: payer, size: null, overrides: [{ key: "analyses_paid", value: true, reason: "Test", endsAt: null }] });
    expect(await askStanding(s.mine, { peers: [own.id, a.id, b.id] })).toMatchObject({ ok: true });
    const four = await askStanding(s.mine, { peers: [own.id, a.id, b.id, c.id] });
    expect(four).toMatchObject({ ok: false, message: expect.stringContaining("3 peers") });
    expect(text(four)).not.toContain("Acme");
  });
});

describe("a standing kept as a widget and its table over time (spec 0097 ticket 5)", () => {
  const spec = (peers: number[], on?: string) => ({ type: "spec" as const, template: "analysis" as const, metricIds: [], settings: { analysis: { entry: "standing", slots: { peers }, settings: on ? { on } : {} } } as never });

  it("hands back the picks as the widget, never the result, and marks an offered one: no Finding may keep it", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id] });
    expect(r.ok && r.widget).toEqual({ template: "analysis", metricIds: [own.id, a.id, b.id], showTarget: false, analysis: { entry: "standing", slots: { peers: [own.id, a.id, b.id] }, settings: {} }, offered: true });
    expect(r.ok && r.keepRefused).toContain("can't be kept as a Finding");
    expect(text(r.ok && r.widget)).not.toMatch(/Acme|Beta|takeaway|middle/);
    // Control: own peers only are not marked and may be kept.
    const o2 = await s.ownMetric("Eve NRR", 70); const o3 = await s.ownMetric("Fay NRR", 60);
    const plain = await askStanding(s.mine, { peers: [own.id, o2.id, o3.id], on: "2026-05-14" });
    expect(plain.ok && plain.keepRefused).toBeUndefined();
    expect(plain.ok && plain.widget).toEqual({ template: "analysis", metricIds: [own.id, o2.id, o3.id], showTarget: false, analysis: { entry: "standing", slots: { peers: [own.id, o2.id, o3.id] }, settings: { on: "2026-05-14" } } });
  });

  it("keeps only the peers still used: an Offer that ended is not in the widget, and fewer than 3 left is refused", async () => {
    const s = await setup();
    const { own, a, b, c } = await fundWithPeers(s);
    await s.withdraw(c.offer);
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id, c.id] });
    expect(r.ok && r.widget.metricIds).toEqual([own.id, a.id, b.id]);
    expect(r.ok && text(r.widget)).not.toContain(String(c.id) + ",");
    await s.withdraw(b.offer);
    expect(await askStanding(s.mine, { peers: [own.id, a.id, b.id, c.id] })).toEqual({ ok: false, message: "No longer available" });
  });

  it("shows each peer's place over the last 4 periods, from final values only, and fills nothing in", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    // Acme's May value waits for Approval at the source: in May it has no value and the table says so.
    await must(db().from("period_states").insert({ metric_id: a.id, period_start: month(4), state: "approval", workspace_id: s.src.id }));
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rows = r.takeaway.numbers.filter((n) => n.label.endsWith(", by period"));
    expect(rows).toHaveLength(3);
    const acme = rows.find((n) => n.label.startsWith("Acme"))!;
    expect(acme.text.split("; ")).toHaveLength(4);
    expect(acme.text).toContain("May 2026: too few values to compare");
    expect(acme.text).toContain("April 2026:");
    expect(acme.text).toContain("March 2026:");
    // A period before any value is "too few to compare", never a number.
    expect(text(r.takeaway.numbers)).not.toContain("NaN");
    expect(text(r.takeaway.numbers)).not.toMatch(/\bid\b/);
  });

  it("re-evaluates every period with the live Offers: a withdrawn peer is in none of them", async () => {
    const s = await setup();
    const { own, a, b, c } = await fundWithPeers(s);
    await s.withdraw(c.offer);
    const r = await askStanding(s.mine, { peers: [own.id, a.id, b.id, c.id] });
    expect(r.ok && text(r.takeaway.numbers)).not.toContain("Cora");
    expect(r.ok && r.takeaway.numbers.filter((n) => n.label.endsWith(", by period"))).toHaveLength(3);
  });

  it("keeps the offered ids in a pinned widget, marks the Snapshot, and leaves the widget and every name out of a View Link", async () => {
    const s = await setup();
    const { own, a, b } = await fundWithPeers(s);
    const board = await createDashboard(s.mine, "Fund board");
    await placeWidget(s.mine, board, spec([own.id, a.id, b.id]));
    const snap = await takeSnapshot(s.mine, board, { kind: "month", start: "2026-01-01" });
    const frozen = (await must(db().from("dashboard_snapshots").select("frozen").eq("id", snap).single())).frozen as { includesOffered?: boolean };
    expect(frozen.includesOffered).toBe(true);
    const token = await createViewLink(s.mine, "dashboard", board, { label: "S", expires: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), frozen: false });
    const link = text(await openViewLink(token));
    expect(link).not.toMatch(/Acme|Beta|Company A|"offered"|standing/);
    expect(link).not.toContain('"template":"analysis"');
  });

  it("refuses a pinned standing a person may not see, as for any Metric, and one with too few peers", async () => {
    const s = await setup();
    const { own, a } = await fundWithPeers(s);
    const hidden = await s.ownMetric("Hidden NRR", 40, await s.colleague());
    const board = await createDashboard(s.mine, "Board");
    await expect(placeWidget(s.mine, board, spec([own.id, a.id, hidden.id]))).rejects.toThrow();
    await expect(placeWidget(s.mine, board, spec([own.id, a.id]))).rejects.toThrow();
  });
});
