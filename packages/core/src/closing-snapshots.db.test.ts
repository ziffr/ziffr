// Interim and Closing Snapshots (spec 0139; GLOSSARY: Interim Snapshot, Closing Snapshot), against the database: which one is
// taken, what takes the place of what and who may cause it, and who reads what of the box "What was missing".
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { createDashboard, placeWidget, removeWidget } from "./dashboards";
import { closePeriodNow, editSnapshotWords, listSnapshots, openSnapshot, showSnapshot, snapshotForLink, takeSnapshot } from "./snapshots";
import { setLock } from "./workflow-engine";
import { share } from "./sharing";
import { opened, workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const october = { kind: "month", start: "2026-10-01" };
/** Two days after October ended: the closing day (5 days) has not passed. */
const early = { today: "2026-11-02" };

/** Sara's dashboard with Revenue (in) and Costs (not in, asked of nobody); Ben edits it, Ann may open it and sees Revenue only. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const [sara, ben, ann] = [await w.person("owner"), await w.person("member"), await w.person("member")];
  const rev = await w.metric(sara, { name: "Revenue" }); const costs = await w.metric(sara, { name: "Costs" });
  await db().from("metrics").update({ created_at: "2026-01-01T00:00:00Z" }).in("id", [rev.id, costs.id]);
  await w.value(rev.id, "2026-10-01", 100); await w.value(costs.id, "2026-09-01", 50);
  const dash = await createDashboard(w.actor(sara), "Monthly overview");
  for (const m of [rev, costs]) await placeWidget(w.actor(sara), dash, { type: "metric", id: m.id });
  for (const m of [rev, costs]) await w.share(m.id, ben);
  await w.share(rev.id, ann);
  await share(w.actor(sara), "dashboard", dash, ben, "editor");
  await share(w.actor(sara), "dashboard", dash, ann, "viewer");
  const live = async () => ((await db().from("dashboard_snapshots").select("id, interim").eq("dashboard_id", dash).is("deleted_at", null).order("id")).data ?? []).map((r) => [r.id, r.interim]);
  const deleted = async () => (await opened("audit_events", w.id, (await db().from("audit_events").select("id, details").eq("workspace_id", w.id).eq("kind", "snapshot.deleted").order("id")).data)).map((e) => e.details as Record<string, unknown>);
  return { w, dash, rev, costs, sara, owner: w.actor(sara), ben: w.actor(ben, "member"), ann: w.actor(ann, "member"), live, deleted };
}

describe("which Snapshot is taken", () => {
  it("is an interim one before the period is closed, and the Closing one once its day passed, all is Locked or it is closed by hand", async () => {
    const { dash, owner, live, rev, costs, w, sara } = await setup();
    const first = await takeSnapshot(owner, dash, october, early);
    expect(await live()).toEqual([[first, true]]);
    const closed = await closePeriodNow(owner, dash, october, early);
    expect(await live()).toEqual([[closed, false]]);
    await expect(takeSnapshot(owner, dash, october, early)).rejects.toThrow(/already/);
    const passed = await takeSnapshot(owner, dash, { kind: "month", start: "2026-09-01" }, early);
    expect(await live()).toContainEqual([passed, false]);
    for (const m of [rev, costs]) await setLock(w.id, m.id, "2026-08-01", true, sara);
    const locked = await takeSnapshot(owner, dash, { kind: "month", start: "2026-08-01" }, { today: "2026-09-02" });
    expect(await live()).toContainEqual([locked, false]);
  });
});

describe("replacing an interim Snapshot", () => {
  it("through an Access Key takes the place only of the person's own untouched draft, the owner's key too", async () => {
    const { w, sara, dash, owner, live } = await setup();
    const { data: key } = await db().from("access_keys").insert({ workspace_id: w.id, created_by: sara, name: "k", prefix: randomUUID().slice(0, 6), secret_hash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), scopes: ["metrics:read"], expires_on: "2099-01-01" }).select("id").single();
    const viaKey = { ...early, accessKeyId: key!.id as number };
    const one = await takeSnapshot(owner, dash, october, viaKey);
    const two = await takeSnapshot(owner, dash, october, viaKey);
    expect(two).not.toBe(one);
    expect(await live()).toEqual([[two, true]]);
    // Written in, then shown: the key leaves it, the owner in person replaces it.
    await editSnapshotWords(owner, two, { intro: "Mine" });
    await expect(takeSnapshot(owner, dash, october, viaKey)).rejects.toThrow(/in Ziffr only/);
    await showSnapshot(owner, two);
    await expect(takeSnapshot(owner, dash, october, viaKey)).rejects.toThrow(/in Ziffr only/);
    expect(await live()).toEqual([[two, true]]);
    const three = await takeSnapshot(owner, dash, october, early);
    expect(await live()).toEqual([[three, true]]);
    expect(three).not.toBe(two);
  });
  it("through an Access Key never takes the place of one somebody else took, the owner's key too", async () => {
    const { w, sara, dash, owner, ben, live } = await setup();
    const { data: key } = await db().from("access_keys").insert({ workspace_id: w.id, created_by: sara, name: "k", prefix: randomUUID().slice(0, 6), secret_hash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), scopes: ["metrics:read"], expires_on: "2099-01-01" }).select("id").single();
    const bens = await takeSnapshot(ben, dash, october, early);
    await expect(takeSnapshot(owner, dash, october, { ...early, accessKeyId: key!.id as number })).rejects.toThrow(/in Ziffr only/);
    expect(await live()).toEqual([[bens, true]]);
  });
  it("keeps to the rules of deleting one, and writes each down", async () => {
    const { dash, owner, ben, live, deleted } = await setup();
    // An Editor replaces their own untouched draft.
    const one = await takeSnapshot(ben, dash, october, early);
    const two = await takeSnapshot(ben, dash, october, early);
    expect(await live()).toEqual([[two, true]]);
    expect(await deleted()).toEqual([expect.objectContaining({ snapshot_id: one, replaced_by: two })]);
    // Not one that was written in, not the owner's, not one that was shown.
    await editSnapshotWords(ben, two, { intro: "Written." });
    await expect(takeSnapshot(ben, dash, october, early)).rejects.toThrow(/only the dashboard's owner/);
    const three = await takeSnapshot(owner, dash, october, early);
    expect(await live()).toEqual([[three, true]]);
    await expect(takeSnapshot(ben, dash, october, early)).rejects.toThrow(/only the dashboard's owner/);
    await showSnapshot(owner, three);
    await expect(takeSnapshot(ben, dash, october, early)).rejects.toThrow(/only the dashboard's owner/);
    expect(await live()).toEqual([[three, true]]);
    // The owner's new one takes the place of a shown one.
    const four = await takeSnapshot(owner, dash, october, early);
    expect(await live()).toEqual([[four, true]]);
    expect((await deleted()).map((d) => d.replaced_by)).toEqual([two, three, four]);
  });

  it("leaves a shown one, and an Editor's closing leaves the owner's draft; what stays counts toward the most a dashboard keeps", async () => {
    const { dash, owner, ben, live, w } = await setup();
    const draft = await takeSnapshot(owner, dash, october, early);
    const limit = vi.spyOn(await import("./sending-limit"), "sendingLimit").mockResolvedValue(1);
    await expect(closePeriodNow(ben, dash, october, early)).rejects.toThrow(/at most/);
    limit.mockRestore();
    const closing = await closePeriodNow(ben, dash, october, early);
    expect(await live()).toEqual([[draft, true], [closing, false]]);
    expect((await listSnapshots(owner, dash)).map((s) => s.id)).toEqual([closing, draft]);
    expect(w.id).toBeTruthy();
  });
});

describe("a Closing Snapshot Ziffr takes by itself", () => {
  it("keeps an unshown interim draft someone wrote in, listed under it", async () => {
    const { dash, owner, live, deleted } = await setup();
    const draft = await takeSnapshot(owner, dash, october, early);
    await editSnapshotWords(owner, draft, { intro: "Written." });
    const closing = await takeSnapshot(owner, dash, october, { ...early, automatic: true });
    expect(await live()).toEqual([[draft, true], [closing, false]]);
    expect((await listSnapshots(owner, dash)).map((s) => s.id)).toEqual([closing, draft]);
    expect(await deleted()).toEqual([]);
  });
});

describe("What was missing", () => {
  it("is fixed when it is taken, tells what arrived since, and names a Metric only to who sees it", async () => {
    const { dash, owner, ann, costs, w } = await setup();
    const id = await closePeriodNow(owner, dash, october, early);
    await showSnapshot(owner, id);
    const read = async (who = owner) => (await openSnapshot(who, id, { asPerson: true })).missing;
    expect(await read()).toMatchObject({ at: early.today, lines: [{ kind: "value", name: "Costs", periods: ["2026-10-01"], since: [] }] });
    await w.value(costs.id, "2026-10-01", 42);
    expect((await read())!.lines).toMatchObject([{ name: "Costs", since: [{ start: "2026-10-01", value: 42 }] }]);
    const seen = await openSnapshot(owner, id, { asPerson: true });
    expect((seen.data.series[costs.slug] ?? []).some((x) => x.period === "2026-10-01")).toBe(false);
    // Costs leaves the dashboard, which is all that let Ann see it: no box for her, and no word that there is more.
    expect((await read(ann))!.lines).toHaveLength(1);
    await removeWidget(owner, (await db().from("widgets").select("id").eq("dashboard_id", dash).order("id")).data!.at(-1)!.id);
    expect((await read(ann))?.lines ?? []).toEqual([]);
    expect(JSON.stringify(await openSnapshot(ann, id, { asPerson: true }))).not.toContain("Costs");
  });

  it("names an open Question only to who may read its Thread, and nobody to a program, a Guest or a View Link", async () => {
    const { dash, owner, ann, ben, rev, costs, w } = await setup();
    const gus = await w.person("guest");
    await share(owner, "dashboard", dash, gus, "viewer");
    const group = (await db().from("groups").insert({ workspace_id: w.id, name: "Finance" }).select("id").single()).data!.id as number;
    await db().from("group_members").insert({ group_id: group, user_id: ben.personId, workspace_id: w.id });
    const ask = async (metricId: number, question: string, readGroup: number | null) => expect((await db().from("actions").insert({ workspace_id: w.id, metric_id: metricId, period_start: "2026-10-01", asker_id: owner.personId, assignee_id: ben.personId, kind: "question", question, read_group_id: readGroup })).error).toBeNull();
    await ask(rev.id, "Why so high?", null);
    await ask(rev.id, "Finance only", group);
    const id = await closePeriodNow(owner, dash, october, early);
    await showSnapshot(owner, id);
    const words = async (who: typeof owner, opts: { asPerson?: true } = { asPerson: true }) => ((await openSnapshot(who, id, opts)).missing?.lines ?? []).flatMap((l) => (l.kind === "question" ? [l.text] : [])).sort();
    expect(await words(ben)).toEqual(["Finance only", "Why so high?"]);
    expect(await words(ann)).toEqual(["Why so high?"]);
    expect(await words(owner, {})).toEqual([]);
    const guest = await openSnapshot(w.actor(gus, "guest"), id, { asPerson: true });
    expect(JSON.stringify(guest)).not.toMatch(/Finance only|Why so high/);
    expect(JSON.stringify(await snapshotForLink(id, dash))).not.toMatch(/Finance only|Why so high|missing/);
    expect(costs.id).toBeGreaterThan(0);
  });
});

describe("a Rating answered Not applicable", () => {
  it("is not listed as missing", async () => {
    const { w, dash, sara, owner, ben, ann } = await setup();
    const mood = await w.metric(sara, { name: "Mood", kind: "rating", scale: [{ label: "Low", value: 1 }, { label: "High", value: 2 }, { label: "Not applicable", value: null }] });
    await db().from("metrics").update({ created_at: "2026-01-01T00:00:00Z" }).eq("id", mood.id).throwOnError();
    for (const who of [ben, ann]) await w.share(mood.id, who.personId);
    await placeWidget(owner, dash, { type: "metric", id: mood.id });
    const names = async (id: number) => (await openSnapshot(owner, id)).missing!.lines.flatMap((l) => (l.kind === "value" ? [l.name] : []));
    expect(await names(await takeSnapshot(owner, dash, october, early))).toContain("Mood");
    await w.value(mood.id, "2026-10-01", -1);
    expect(await names(await takeSnapshot(owner, dash, october, early))).toEqual(["Costs"]);
  });
});
