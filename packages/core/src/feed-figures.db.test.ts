// Feed figures against the real database (spec 0130, decision 3; GLOSSARY: Feed figure): which figure of the other system a Feed brings in for a
// Metric. Who may set one, what text is refused, that only the Feed's own key reads it, and that it goes when the Feed leaves the Metric.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, type FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, deleteFeed, feedFiguresOfMetric, feedOverview, removeFeedFromMetric, setFeedFigure } from "./feeds";
import { DEMO_WORKSPACE_ID } from "./team";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const rows = async (feedId: string) => (await db().from("feed_metric_figures").select("metric_id, figure").eq("feed_id", feedId)).data ?? [];

/** An Owner, a Metric, and a Feed on it with its key as an actor. */
async function withFeed(name = "CRM") {
  const w = await ws(); const sara = await w.person("owner");
  const m = await w.metric(sara, { sources: ["web_form", "api"] });
  const { id: feedId } = await createFeed(w.actor(sara), name);
  await addFeedToMetric(w.actor(sara), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: inDays(30) });
  return { w, sara, m, feedId, feed: (await actorForSecret(secret)) as FeedActor };
}
const figureOf = async (feed: FeedActor) => (await feedOverview(feed, { limit: 10 })).metrics.items.map((i) => i.figure);

describe("setting a Feed figure", () => {
  it("is saved and read back by the Feed's own key, and set again or cleared", async () => {
    const { w, sara, m, feedId, feed } = await withFeed();
    expect(await figureOf(feed)).toEqual([null]);
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "closed:owner=1234567")).toBe("closed:owner=1234567");
    expect(await figureOf(feed)).toEqual(["closed:owner=1234567"]);
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, " pipeline ")).toBe("pipeline");
    expect(await rows(feedId)).toEqual([{ metric_id: m.id, figure: "pipeline" }]);
    expect(await feedFiguresOfMetric(w.actor(sara), m.id)).toEqual({ [feedId]: "pipeline" });
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "")).toBeNull();
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "x")).toBe("x");
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, null)).toBeNull();
    expect(await rows(feedId)).toEqual([]);
    expect(await figureOf(feed)).toEqual([null]);
  });

  it("refuses a text that is empty of meaning, too long or outside a-z A-Z 0-9 : = . _ - , and never touches the stored figure", async () => {
    const { w, sara, m, feedId } = await withFeed();
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    for (const bad of ["Closed Won", "a b", "closed;drop", "it's", 'a"b', "a,b", "ö", "closed\nx", "a".repeat(81), "%", "a/b"]) {
      await expect(setFeedFigure(w.actor(sara), m.id, feedId, bad), bad).rejects.toThrow(/figure is 1 to 80/);
    }
    await expect(setFeedFigure(w.actor(sara), m.id, feedId, 5 as never)).rejects.toThrow();
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "a".repeat(80))).toBe("a".repeat(80));
    expect(await rows(feedId)).toHaveLength(1);
    // The table itself refuses what the core would let through.
    const { error } = await db().from("feed_metric_figures").insert({ workspace_id: w.id, feed_id: feedId, metric_id: m.id + 1, figure: "Bad Text" });
    expect(error).not.toBeNull();
  });

  it("accepts capitals, as the CRM templates name figures (closedWon), keeps them as written and the table accepts them too", async () => {
    const { w, sara, m, feedId } = await withFeed();
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "closedWon")).toBe("closedWon");
    expect(await rows(feedId)).toEqual([{ metric_id: m.id, figure: "closedWon" }]);
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "closedWon:owner=Ab-1")).toBe("closedWon:owner=Ab-1");
    const { error } = await db().from("feed_metric_figures").upsert({ workspace_id: w.id, feed_id: feedId, metric_id: m.id, figure: "yearWon" }, { onConflict: "feed_id,metric_id" });
    expect(error).toBeNull();
  });

  it("is for whoever may change the Metric's Submitters, never another person, a key, another Workspace or the demo", async () => {
    const { w, sara, m, feedId } = await withFeed();
    const ben = await w.person("member"); const gus = await w.person("guest");
    await expect(setFeedFigure(w.actor(ben, "member"), m.id, feedId, "closed")).rejects.toThrow(Forbidden);
    await expect(setFeedFigure(w.actor(gus, "guest"), m.id, feedId, "closed")).rejects.toThrow(Forbidden);
    await expect(setFeedFigure({ ...w.actor(sara), key: { id: "1", scopes: ["metrics:write"] } } as never, m.id, feedId, "closed")).rejects.toThrow(Forbidden);
    const other = await ws(); const olga = await other.person("owner");
    await expect(setFeedFigure(other.actor(olga), m.id, feedId, "closed")).rejects.toThrow(Forbidden);
    await expect(feedFiguresOfMetric(w.actor(ben, "member"), m.id)).rejects.toThrow(Forbidden);
    await expect(setFeedFigure({ personId: sara, workspaceId: DEMO_WORKSPACE_ID, role: "owner" }, m.id, feedId, "closed")).rejects.toThrow(Forbidden);
    // The Metric's owner is not an Admin: a Member who owns a Metric may set the figure of a Feed that submits to it.
    const mine = await w.metric(ben, { sources: ["web_form", "api"] });
    await addFeedToMetric(w.actor(ben, "member"), mine.id, feedId);
    expect(await setFeedFigure(w.actor(ben, "member"), mine.id, feedId, "closed")).toBe("closed");
    expect(await rows(feedId)).toEqual([{ metric_id: mine.id, figure: "closed" }]);
  });

  it("a figure for one person (any key=value part) is for an Owner or Admin only; a plain figure stays with the Metric's Editor", async () => {
    const { w, sara, m, feedId, feed } = await withFeed();
    const ed = await w.person("member"); const adm = await w.person("admin");
    await setFeedFigure(w.actor(sara), m.id, feedId, "pipeline:owner=1234567");
    const mine = await w.metric(ed, { sources: ["web_form", "api"] });
    await addFeedToMetric(w.actor(ed, "member"), mine.id, feedId);
    await expect(setFeedFigure(w.actor(ed, "member"), mine.id, feedId, "pipeline:owner=1234567")).rejects.toThrow("Only an Admin can choose a figure that names a person or a question.");
    await expect(setFeedFigure(w.actor(ed, "member"), mine.id, feedId, "owner=1")).rejects.toThrow(Forbidden);
    expect(await rows(feedId)).toEqual([{ metric_id: m.id, figure: "pipeline:owner=1234567" }]);
    expect(await setFeedFigure(w.actor(ed, "member"), mine.id, feedId, "pipeline")).toBe("pipeline");
    const theirs = await w.metric(adm, { sources: ["web_form", "api"] });
    await addFeedToMetric(w.actor(adm, "admin"), theirs.id, feedId);
    expect(await setFeedFigure(w.actor(adm, "admin"), theirs.id, feedId, "pipeline:owner=7654321")).toBe("pipeline:owner=7654321");
    // A figure stored earlier is still read by the Feed.
    expect(await figureOf(feed)).toContain("pipeline:owner=1234567");
    // A figure that names a question of a source (Google Forms) picks what is read: Owner or Admin only, plain `count` stays open.
    for (const q of ["avg:salary", "sum:salary", "share:health=yes", "count:salary"]) await expect(setFeedFigure(w.actor(ed, "member"), mine.id, feedId, q)).rejects.toThrow(Forbidden);
    expect(await setFeedFigure(w.actor(ed, "member"), mine.id, feedId, "count")).toBe("count");
    expect(await setFeedFigure(w.actor(adm, "admin"), theirs.id, feedId, "avg:satisfaction-score")).toBe("avg:satisfaction-score");
    expect(await setFeedFigure(w.actor(sara), m.id, feedId, "share:would-you-recommend-us=yes")).toBe("share:would-you-recommend-us=yes");
  });

  it("needs the Feed to be a Submitter of the Metric, and a Feed of this Workspace", async () => {
    const { w, sara, feedId } = await withFeed();
    const loose = await w.metric(sara, { sources: ["web_form", "api"] });
    await expect(setFeedFigure(w.actor(sara), loose.id, feedId, "closed")).rejects.toThrow(/Add the Feed/);
    const other = await ws(); const olga = await other.person("owner");
    const theirs = await other.metric(olga, { sources: ["web_form", "api"] });
    await expect(setFeedFigure(other.actor(olga), theirs.id, feedId, "closed")).rejects.toThrow(Forbidden);
    expect(await rows(feedId)).toEqual([]);
  });

  it("writes who set it and what to the Audit Log, never anything else", async () => {
    const { w, sara, m, feedId } = await withFeed();
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    const audit = await auditRowsOf(w.id, "feed.figure_set");
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toEqual({ metric: m.id, figure: "closed" });
  });
});

describe("who reads a Feed figure", () => {
  it("is only the Feed's own key, for its own Metrics, and never another Feed's or Workspace's figure", async () => {
    const a = await withFeed("CRM");
    const { id: otherFeed } = await createFeed(a.w.actor(a.sara), "Warehouse");
    await addFeedToMetric(a.w.actor(a.sara), a.m.id, otherFeed);
    const { secret } = await createFeedKey(a.w.actor(a.sara), otherFeed, { name: "k", expiresOn: inDays(30) });
    const warehouse = (await actorForSecret(secret)) as FeedActor;
    await setFeedFigure(a.w.actor(a.sara), a.m.id, a.feedId, "closed");
    await setFeedFigure(a.w.actor(a.sara), a.m.id, otherFeed, "pipeline");
    expect(await figureOf(a.feed)).toEqual(["closed"]);
    expect(await figureOf(warehouse)).toEqual(["pipeline"]);
    // A Feed in another Workspace with a figure on its own Metric sees none of these, nor they its.
    const b = await withFeed("CRM");
    await setFeedFigure(b.w.actor(b.sara), b.m.id, b.feedId, "other");
    expect(await figureOf(b.feed)).toEqual(["other"]);
    expect(await figureOf(a.feed)).toEqual(["closed"]);
    // The overview holds what a Feed needs and no more: the Submission Rule is for a Feed that sends one row per record.
    const item = (await feedOverview(a.feed, { limit: 10 })).metrics.items[0];
    expect(Object.keys(item).sort()).toEqual(["current", "decimals", "due_working_days", "figure", "filled", "format", "name", "period", "slug", "submission_rule", "unit"]);
  });
});

describe("a Feed figure goes with what it belongs to", () => {
  it("when the Feed is removed from the Metric, however it is, and the Feed added again starts with none", async () => {
    const { w, sara, m, feedId, feed } = await withFeed();
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    await removeFeedFromMetric(w.actor(sara), m.id, feedId);
    expect(await rows(feedId)).toEqual([]);
    await addFeedToMetric(w.actor(sara), m.id, feedId);
    expect(await figureOf(feed)).toEqual([null]);
    // The Submitter's row removed by any other path takes the figure too.
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    await db().from("tokens").delete().eq("metric_id", m.id).eq("submitter_id", feedId);
    expect(await rows(feedId)).toEqual([]);
  });

  it("when the Feed is deleted, and one Metric's figure leaves another's alone", async () => {
    const { w, sara, m, feedId } = await withFeed();
    const second = await w.metric(sara, { sources: ["web_form", "api"] });
    await addFeedToMetric(w.actor(sara), second.id, feedId);
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    await setFeedFigure(w.actor(sara), second.id, feedId, "pipeline");
    await removeFeedFromMetric(w.actor(sara), m.id, feedId);
    expect(await rows(feedId)).toEqual([{ metric_id: second.id, figure: "pipeline" }]);
    await deleteFeed(w.actor(sara), feedId);
    expect(await rows(feedId)).toEqual([]);
  });

  it("when the Metric is gone, and with the Workspace; and the table is on the erase list", async () => {
    const { w, sara, m, feedId } = await withFeed();
    await setFeedFigure(w.actor(sara), m.id, feedId, "closed");
    await db().from("metrics").delete().eq("id", m.id).eq("workspace_id", w.id).throwOnError();
    expect(await rows(feedId)).toEqual([]);
    const second = await w.metric(sara, { sources: ["web_form", "api"] });
    await addFeedToMetric(w.actor(sara), second.id, feedId);
    await setFeedFigure(w.actor(sara), second.id, feedId, "closed");
    const listed = (await db().from("person_references").select("table_name, column_name, treatment").eq("table_name", "feed_metric_figures")).data;
    expect(listed).toEqual([{ table_name: "feed_metric_figures", column_name: "feed_id", treatment: "erased" }]);
    expect((await db().rpc("person_reference_gaps").throwOnError()).data).not.toContain("feed_metric_figures.feed_id");
    await w.cleanup(); cleanups.pop();
    expect((await db().from("feed_metric_figures").select("feed_id").eq("workspace_id", w.id)).data).toEqual([]);
  });
});
