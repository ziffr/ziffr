// Making a Feed in one go against the real database (spec 0130, option C; GLOSSARY: Feed, Feed Key, Feed figure): everything saved together,
// nothing saved when something is wrong, and who may.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { listFeeds } from "./feeds";
import { createFeedWithSetup, feedSetupMetricChoices } from "./feed-setup";
import { feedScheduleOf } from "./feed-schedule";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const feedCount = async (id: string) => (await db().from("feeds").select("person_id").eq("workspace_id", id)).data?.length ?? 0;

describe("createFeedWithSetup", () => {
  it("saves the name, Metrics with figures, schedule and key together and shows the key once", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { sources: ["web_form"] }); const b = await w.metric(sara, { sources: ["web_form"] });
    const r = await createFeedWithSetup(w.actor(sara), {
      name: "  CRM  ", metrics: [{ metricId: a.id, figure: "closed" }, { metricId: b.id }],
      schedule: { schedule: { kind: "weekdays", days: [1, 3], hour: 7, minute: 30 }, timeZone: "Europe/Berlin" },
      key: { name: "Main key", expiresOn: inDays(30) },
    });
    expect(r.secret).toMatch(/^zk_/);
    const [feed] = await listFeeds(w.actor(sara));
    expect(feed.name).toBe("CRM");
    expect(feed.metrics.map((m) => m.id).sort()).toEqual([a.id, b.id].sort());
    expect(feed.keys).toHaveLength(1);
    expect((await feedScheduleOf(w.actor(sara), r.feedId)).schedule).toEqual({ kind: "weekdays", days: [1, 3], hour: 7, minute: 30 });
    const figs = (await db().from("feed_metric_figures").select("metric_id, figure").eq("feed_id", r.feedId)).data;
    expect(figs).toEqual([{ metric_id: a.id, figure: "closed" }]);
    // The secret is not stored anywhere readable.
    expect(JSON.stringify(feed)).not.toContain(r.secret!);
  });

  it("takes figures with capitals as the Attio guide names them (closedWon), written as typed", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { sources: ["web_form"] }); const b = await w.metric(sara, { sources: ["web_form"] });
    const r = await createFeedWithSetup(w.actor(sara), { name: "Attio", metrics: [{ metricId: a.id, figure: "closedWon" }, { metricId: b.id, figure: "nextPipeline" }] });
    const figs = (await db().from("feed_metric_figures").select("metric_id, figure").eq("feed_id", r.feedId)).data ?? [];
    expect(figs.map((f) => f.figure).sort()).toEqual(["closedWon", "nextPipeline"]);
  });

  it("takes a figure that names a question from an Admin and refuses it from a Member or a key", async () => {
    const w = await ws(); const adm = await w.person("admin"); const ben = await w.person("member");
    const m = await w.metric(adm, { sources: ["web_form"] });
    const r = await createFeedWithSetup(w.actor(adm, "admin"), { name: "Survey", metrics: [{ metricId: m.id, figure: "avg:satisfaction-score" }] });
    expect((await db().from("feed_metric_figures").select("figure").eq("feed_id", r.feedId)).data).toEqual([{ figure: "avg:satisfaction-score" }]);
    await expect(createFeedWithSetup(w.actor(ben, "member"), { name: "S2", metrics: [{ metricId: m.id, figure: "avg:salary" }] })).rejects.toBeInstanceOf(Forbidden);
    await expect(createFeedWithSetup({ ...w.actor(adm, "admin"), key: { id: "1", scopes: ["metrics:write"] } } as never, { name: "S3", metrics: [{ metricId: m.id, figure: "sum:salary" }] })).rejects.toBeInstanceOf(Forbidden);
  });

  it("takes more than fifty Metrics at once, and refuses more than it takes before writing anything", { timeout: 120_000 }, async () => {
    const w = await ws(); const sara = await w.person("owner");
    const ids: number[] = [];
    for (let i = 0; i < 76; i++) ids.push((await w.metric(sara, { sources: ["web_form"] })).id);
    const started = Date.now();
    const r = await createFeedWithSetup(w.actor(sara), { name: "All", metrics: ids.map((metricId) => ({ metricId })), key: { name: "Main key", expiresOn: inDays(30) } });
    console.log(`76 Metrics set up in ${Date.now() - started} ms`);
    expect(r.metricIds).toHaveLength(76);
    expect((await listFeeds(w.actor(sara)))[0].metrics).toHaveLength(76);
    await expect(createFeedWithSetup(w.actor(sara), { name: "Too many", metrics: Array.from({ length: 201 }, (_, i) => ({ metricId: i + 1 })) })).rejects.toThrow(/at most 200/);
    expect(await feedCount(w.id)).toBe(1);
  });

  it("makes a bare Feed with no Metric, schedule or key", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const r = await createFeedWithSetup(w.actor(sara), { name: "Own program", metrics: [] });
    expect(r.secret).toBeNull();
    expect((await listFeeds(w.actor(sara)))[0].keys).toEqual([]);
  });

  it("writes nothing when any part is wrong, with the plain reason", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const mine = await w.metric(sara, { sources: ["web_form"] }); const his = await w.metric(ben, { sources: ["web_form"] });
    const bad: [string, Parameters<typeof createFeedWithSetup>[1], RegExp][] = [
      ["no name", { name: "  ", metrics: [] }, /name/],
      ["odd figure", { name: "X", metrics: [{ metricId: mine.id, figure: "Closed; drop" }] }, /1 to 80/],
      ["a Metric the person may not change", { name: "X", metrics: [{ metricId: mine.id }, { metricId: his.id }] }, /Only the Metric's owner/],
      ["a Metric twice", { name: "X", metrics: [{ metricId: mine.id }, { metricId: mine.id }] }, /once/],
      ["odd schedule", { name: "X", metrics: [], schedule: { schedule: { kind: "days", every: 99, hour: 1, minute: 0 }, timeZone: null } }, /whole number/],
      ["odd zone", { name: "X", metrics: [], schedule: { schedule: { kind: "hourly" }, timeZone: "Mars/Base" } }, /time zone/],
      ["a key date in the past", { name: "X", metrics: [], key: { name: "k", expiresOn: inDays(-1) } }, /end date/],
      ["a key date too far", { name: "X", metrics: [], key: { name: "k", expiresOn: inDays(400) } }, /end date/],
    ];
    for (const [what, input, words] of bad) await expect(createFeedWithSetup(w.actor(sara), input), what).rejects.toThrow(words);
    expect(await feedCount(w.id)).toBe(0);
  });

  it("is for Owners and Admins only, never a Member, a Guest or a key", async () => {
    const w = await ws(); const ben = await w.person("member"); const gus = await w.person("guest");
    for (const [p, role] of [[ben, "member"], [gus, "guest"]] as const) {
      await expect(createFeedWithSetup(w.actor(p, role), { name: "X", metrics: [] })).rejects.toBeInstanceOf(Forbidden);
      expect(await feedSetupMetricChoices(w.actor(p, role))).toEqual([]);
    }
    expect(await feedCount(w.id)).toBe(0);
  });

  it("offers only Metrics the person may change: their own, never another person's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const mine = await w.metric(sara, { sources: ["web_form"] }); await w.metric(ben, { sources: ["web_form"] });
    expect((await feedSetupMetricChoices(w.actor(sara, "owner"))).map((m) => m.id)).toEqual([mine.id]);
  });
});
