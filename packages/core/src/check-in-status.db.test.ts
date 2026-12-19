// The Check-in status for a person (spec 0124 section 6; GLOSSARY: Check-in status, Rating, Submitter), against the database: it reads the schedule that exists
// (a Goal's Workflow and Submitters), a Rating or a person the viewer may not see is as if it did not exist, the plan gate, and a View Link leaves it out.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { checkInStatus } from "./check-in-status";
import { openOne } from "./sealed-columns";
import { createMetric } from "./metrics";
import { GOAL_TILE_NEEDS_A_PLAN } from "./rating-widget-guard";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { buildView, createViewLink, openViewLink, previewViewLink } from "./view-links";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
// A Tuesday: the monthly period asked for is November, due the last day of November (no working days after), so 15 December is late.
const NOW = new Date("2026-12-15T12:00:00Z");
let size: string;
beforeEach(() => { size = `checkins ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const nameOf = async (id: string) => String((await db().from("profiles").select("name").eq("id", id).single()).data!.name);

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest"); const ana = await w.person("member");
  const owner = w.actor(sara);
  const { data: wf } = await db().from("workflows").insert({ owner_id: sara, name: "Monthly", config: { dueWorkingDays: 0, steps: [] }, workspace_id: w.id }).select("id").single();
  const rating = async (name: string, scheduled: boolean) => {
    const m = await createMetric(owner, { name, kind: "rating", scalePreset: "1-5" } as never, effects);
    if (scheduled) { await w.patchMetric(m.id, { workflow_id: wf!.id }); await w.token(m.id, ana); }
    return m;
  };
  const late = await rating("Delivery", true);
  const done = await rating("Quality", true);
  const loose = await rating("Hiring", false);
  const secret = await rating("Secret reorganisation", true);
  await w.value(done.id, "2026-11-01", 4);
  for (const m of [late, done, loose]) { await w.share(m.id, ben); await w.share(m.id, gus); }
  return { w, owner, ben: w.actor(ben, "member"), gus: w.actor(gus, "guest"), ana, late, done, loose, secret };
}

describe("checkInStatus", () => {
  it("reads the Workflow and Submitters that exist: late, done, and no schedule, with the progress counts", async () => {
    const t = await setup();
    const facts = await checkInStatus(t.owner, { ratingSource: "all" }, NOW);
    const by = Object.fromEntries(facts.rows.map((r) => [r.name, r]));
    expect(by.Delivery).toMatchObject({ state: "late", words: "11 days late" });
    expect(by.Quality.state).toBe("done");
    expect(by.Quality.words).toMatch(/^Done/);
    expect(by.Hiring).toMatchObject({ state: "none", words: "no schedule", who: [] });
    expect([facts.done, facts.total]).toEqual([1, 3]);
    expect(by.Delivery.who).toEqual([await nameOf(t.ana)]);
    // What needs a person comes first: late, then due, then done, then without a schedule.
    expect(facts.rows.map((r) => r.state)).toEqual(["late", "late", "done", "none"]);
  });
  it("gives a person who may not see a Rating the same answer as if it did not exist, for all and for a chosen list", async () => {
    const t = await setup();
    const all = await checkInStatus(t.ben, { ratingSource: "all" }, NOW);
    const chosen = await checkInStatus(t.ben, { metricIds: [t.late.id, t.secret.id] }, NOW);
    const without = await checkInStatus(t.ben, { metricIds: [t.late.id] }, NOW);
    expect(chosen).toEqual(without);
    expect(all.rows.map((r) => r.name)).not.toContain("Secret reorganisation");
    expect(JSON.stringify([all, chosen])).not.toContain("Secret");
    expect([all.done, all.total]).toEqual([1, 2]);
    expect((await checkInStatus(t.owner, { ratingSource: "all" }, NOW)).rows.map((r) => r.name)).toContain("Secret reorganisation");
  });
  it("names a person only to someone who may see them: a Guest sees no other name", async () => {
    const t = await setup();
    const asGuest = await checkInStatus(t.gus, { ratingSource: "all" }, NOW);
    expect(asGuest.rows.length).toBeGreaterThan(0);
    expect(asGuest.rows.every((r) => r.who.length === 0 && r.whoMore === 0)).toBe(true);
    expect(JSON.stringify(asGuest)).not.toContain(await nameOf(t.ana));
    expect((await checkInStatus(t.ben, { ratingSource: "all" }, NOW)).rows.find((r) => r.name === "Delivery")!.who).toEqual([await nameOf(t.ana)]);
  });
  it("refuses ids that are not whole numbers", async () => {
    const t = await setup();
    await expect(checkInStatus(t.ben, { metricIds: ["1 or 1=1"] })).rejects.toEqual(expect.any(Forbidden));
  });
});

describe("a Check-in status widget", () => {
  it("is titled Check-in status, is left out of a View Link (with a chosen list too), and is refused as all Ratings on a plan without Ratings and Goals", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    const chosen = await placeWidget(t.owner, dash, { type: "spec", template: "goals-check-ins" as never, metricIds: [t.late.id] });
    await placeWidget(t.owner, dash, { type: "spec", template: "goals-check-ins" as never, metricIds: [], settings: { ratingSource: "all" } });
    expect((await openOne("widgets", t.w.id, (await db().from("widgets").select("id, title").eq("id", chosen).single()).data))!.title).toBe("Check-in status");
    expect((await buildView("dashboard", dash))?.widgets ?? []).toEqual([]);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount(caller, { account: t.owner.personId, size, overrides: [] });
    await expect(placeWidget(t.owner, dash, { type: "spec", template: "goals-check-ins" as never, metricIds: [], settings: { ratingSource: "all" } })).rejects.toEqual(new Refused(GOAL_TILE_NEEDS_A_PLAN));
  });

  it("carries none of the data of a Rating only it showed, on a live link, a Snapshot link and its preview", async () => {
    const t = await setup();
    const dash = await createDashboard(t.owner, "Goals");
    await placeWidget(t.owner, dash, { type: "spec", template: "goal" as never, metricIds: [t.done.id] });
    await placeWidget(t.owner, dash, { type: "spec", template: "goals-check-ins" as never, metricIds: [t.late.id] });
    const onlyDone = (v: { data: { metrics: { id: number }[]; series: Record<string, unknown>; goals?: Record<string, unknown> }; widgets?: { template: string }[] } | null) => {
      expect(v!.data.metrics.map((m) => m.id)).toEqual([t.done.id]);
      expect(Object.keys(v!.data.series)).not.toContain(t.late.slug);
      expect(Object.keys(v!.data.goals ?? {})).not.toContain(String(t.late.id));
      expect((v!.widgets ?? []).map((w) => w.template)).not.toContain("goals-check-ins");
    };
    onlyDone(await buildView("dashboard", dash));
    const snapshot = await takeSnapshot(t.owner, dash, { kind: "month", start: "2026-11-01" });
    await showSnapshot(t.owner, snapshot);
    onlyDone(await previewViewLink(t.owner, dash, snapshot));
    const token = await createViewLink(t.owner, "dashboard", dash, { label: "", expires: new Date(Date.now() + 86400000).toISOString().slice(0, 10), frozen: false, snapshotId: snapshot });
    onlyDone(await openViewLink(token));
  });
});
