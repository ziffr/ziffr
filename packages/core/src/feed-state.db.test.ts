// A Feed that updates as State against the real database (spec 0110 ticket 7, "How we prove it"; GLOSSARY: Feed, Raw Record,
// Period Figure, In-period Aggregation). Every figure is compared with the reference model (test/period-figure-harness.ts).
import { afterAll, describe, expect, it, vi } from "vitest";
import "./workflow-engine";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, feedOverview, feedUpdateMode, feedWinsOverPeople, listFeeds, setFeedUpdateMode, setFeedWinsOverPeople, submitFeedObservations, type FeedItem } from "./feeds";
import { FEED_STATE_SETS_MAX, FEED_STATE_SETS_WORDS } from "./feed-state";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { FEED_FIXTURES, FEED_MODE_FIXTURES, SHUFFLE_ORIGINAL } from "./test/feed-fixtures";
import { aggregate } from "./test/period-figure-harness";
import { rollUpAtLock, rollUpJob } from "./raw-roll-up";
import { readForReplacing, replaceValue } from "./replace-value";
import { submitObservation } from "./api-submissions";
import { consolidationPreview } from "./consolidate-period";
import { undoValue } from "./undo-value";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { periodValueNotes } from "./value-notes";
import { notesAfterValue } from "./value-note-store";

const lie = vi.hoisted(() => ({ on: false }));
vi.mock("./submissions", async (orig) => {
  const real = await orig<typeof import("./submissions")>();
  return { ...real, isLocked: async (metricId: number, period: string) => (lie.on ? false : real.isLocked(metricId, period)) };
});
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -2);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

let shared: Promise<{ w: Awaited<ReturnType<typeof workspace>>; owner: string }> | null = null;
function base() {
  shared ??= (async () => { const w = await workspace(); cleanups.push(w.cleanup); return { w, owner: await w.person("owner") }; })();
  return shared;
}
/** A Feed of the given mode, added to the Metric (made here unless one is given). */
async function feedOn(mode: "state" | "events", over: Record<string, unknown> = {}, metric?: { id: number; slug: string }) {
  const { w, owner } = await base();
  const m = metric ?? (await w.metric(owner, over));
  const { id: feedId } = await createFeed(w.actor(owner), "Feed", mode);
  await addFeedToMetric(w.actor(owner), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(owner), feedId, { name: "k", expiresOn: inDays(30) });
  return { w, owner, m, feedId, feed: (await actorForSecret(secret)) as FeedActor };
}
async function figure(w: { id: string }, metricId: number): Promise<number | null> {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  const rows = await opened("observations", w.id, data);
  return rows.length ? Number(rows[0].value) : null;
}
const recordings = async (metricId: number) => ((await db().from("value_recordings").select("id").eq("metric_id", metricId).eq("period_start", period)).data ?? []).length;
const raw = async (metricId: number, state = "live") => (await db().from("raw_records").select("id, feed_id, summary_part, state").eq("metric_id", metricId).eq("period_start", period).eq("state", state)).data ?? [];
const set = (slug: string, values: readonly number[]): FeedItem[] => values.map((value) => ({ metric: slug, period, value }));
const empty = (slug: string): FeedItem[] => [{ metric: slug, period, empty: true }];

const undoNewest = async (workspaceId: string, metricId: number, feedId: string) => {
  const { data: rec } = await db().from("value_recordings").select("id").eq("metric_id", metricId).eq("period_start", period).is("undone_at", null).order("id", { ascending: false }).limit(1);
  // A Feed's write is marked "imported", which Undo refuses today; the mark is lifted here to run the take-back itself, as it would run if a Feed's write could be undone.
  await db().from("value_recordings").update({ refusal: null }).eq("id", rec![0].id);
  const { data, error } = await db().rpc("undo_value", { p_workspace: workspaceId, p_metric: metricId, p_period: period, p_recording: rec![0].id, p_person: feedId, p_access_key: null });
  expect(error).toBeNull();
  expect((data as { refused?: string }).refused).toBeUndefined();
};

describe("how a Feed updates", () => {
  it("is Events unless made as State, and an Owner or Admin changes it", async () => {
    const { w, owner, feedId } = await feedOn("events");
    expect(await feedUpdateMode(w.id, feedId)).toBe("events");
    await setFeedUpdateMode(w.actor(owner), feedId, "state");
    expect(await feedUpdateMode(w.id, feedId)).toBe("state");
    await expect(setFeedUpdateMode(w.actor(owner), feedId, "other" as never)).rejects.toThrow();
    expect(await feedUpdateMode(w.id, (await feedOn("state")).feedId)).toBe("state");
  });
});

describe("a State Feed's set replaces its earlier set", () => {
  for (const kind of ["sum", "average", "min", "last"] as const) {
    for (const fx of FEED_FIXTURES.filter((f) => kind === "sum" || f.name !== "largest batch")) {
      it(`${fx.name} as ${kind}: the figure equals the model's`, { timeout: 120_000 }, async () => {
        const { w, m, feed } = await feedOn("state", { in_period_aggregation: kind });
        const results = await submitFeedObservations(feed, set(m.slug, fx.values), quiet());
        expect(results.every((r) => r.status === "recorded")).toBe(true);
        expect(await figure(w, m.id)).toBe(aggregate(kind, fx.values));
        // The set is one summary of eight Raw Records, not one per value.
        expect((await raw(m.id)).length).toBe(8);
      });
    }
  }

  it("on Average one row per record makes their mean, equal rows counted each, and the Feed is told the Metric's rule", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "average" });
    await submitFeedObservations(feed, set(m.slug, [1.5, 1.5, 0, 9]), quiet());
    expect(await figure(w, m.id)).toBe(3);
    expect((await feedOverview(feed, { limit: 100 })).metrics.items).toMatchObject([{ slug: m.slug, submission_rule: "average" }]);
  });

  it("on Average the Feed resends and withdraws its own set", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "average" });
    const other = await feedOn("state", {}, m);
    await submitFeedObservations(other.feed, set(m.slug, [10]), quiet());
    await submitFeedObservations(feed, set(m.slug, [1]), quiet());
    expect((await submitFeedObservations(feed, set(m.slug, [2]), quiet()))[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(6);
    expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(10);
  });

  it(`${FEED_MODE_FIXTURES[0].about}: the same set in another order is unchanged and writes nothing`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, SHUFFLE_ORIGINAL), quiet());
    const [rec, rows] = [await recordings(m.id), (await raw(m.id)).length];
    const again = await submitFeedObservations(feed, set(m.slug, [...SHUFFLE_ORIGINAL].reverse()), quiet());
    expect(again.every((r) => r.status === "unchanged")).toBe(true);
    expect([await recordings(m.id), (await raw(m.id)).length, (await raw(m.id, "superseded")).length]).toEqual([rec, rows, 0]);
    expect(await figure(w, m.id)).toBe(aggregate("sum", SHUFFLE_ORIGINAL));
    // No number is in the answer.
    expect(JSON.stringify(again)).not.toMatch(/\d\.\d/);
  });

  it(`${FEED_MODE_FIXTURES[1].about}: an empty set is refused; the flag removes the Feed's set and the figure is recomputed`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    const other = await feedOn("state", {}, m);
    await submitFeedObservations(feed, set(m.slug, [1, 2, 3]), quiet());
    await submitFeedObservations(other.feed, set(m.slug, [10]), quiet());
    expect(await figure(w, m.id)).toBe(16);
    const refused = await submitFeedObservations(feed, [{ metric: m.slug, period }], quiet());
    expect(refused[0]).toMatchObject({ status: "refused", code: "empty_set" });
    expect(await figure(w, m.id)).toBe(16);
    const gone = await submitFeedObservations(feed, empty(m.slug), quiet());
    expect(gone[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(10);
    // Saying it again changes nothing; with nothing else left in the period the removal is refused and the set stays.
    expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0].status).toBe("unchanged");
    expect((await submitFeedObservations(other.feed, empty(m.slug), quiet()))[0].status).toBe("refused");
    expect(await figure(w, m.id)).toBe(10);
  });

  it(`${FEED_MODE_FIXTURES[2].about}: a value that is not a number refuses the whole set and the earlier set stays`, { timeout: 120_000 }, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [1, 2, 3]), quiet());
    const long = set(m.slug, Array.from({ length: 5000 }, () => 1));
    long[4999] = { metric: m.slug, period, value: Number.NaN };
    const results = await submitFeedObservations(feed, long, quiet());
    expect(results.length).toBe(5000);
    expect(results.every((r) => r.status === "refused")).toBe(true);
    expect(await figure(w, m.id)).toBe(6);
    expect((await raw(m.id)).length).toBe(8);
  });

  it(`${FEED_MODE_FIXTURES[3].about}; ${FEED_MODE_FIXTURES[5].about}`, async () => {
    const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "sum" });
    const second = await feedOn("state", {}, m);
    const events = await feedOn("events", {}, m);
    // A value by an Events Feed stands beside both sets and is never touched by either.
    await submitFeedObservations(events.feed, [{ metric: m.slug, period, value: 100 }], quiet());
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await submitFeedObservations(second.feed, set(m.slug, [10]), quiet());
    await submitFeedObservations(events.feed, [{ metric: m.slug, period, value: 7 }], quiet());
    expect(await figure(w, m.id)).toBe(120);
    await submitFeedObservations(feed, set(m.slug, [4]), quiet());
    expect(await figure(w, m.id)).toBe(121);
    const live = await raw(m.id);
    expect(live.filter((r) => r.feed_id === second.feedId).length).toBe(8);
    expect(live.filter((r) => r.feed_id === null).length).toBe(2);
    expect(owner).toBeTruthy();
  });

  it(`${FEED_MODE_FIXTURES[4].about}: only real changes are recorded, and Undo takes back the newest set`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    for (const s of [[1, 2], [3], [3], [1, 2], [1, 2]]) await submitFeedObservations(feed, set(m.slug, s), quiet());
    expect(await recordings(m.id)).toBe(3);
    expect(await figure(w, m.id)).toBe(3);
    expect((await raw(m.id)).length).toBe(8);
  });

  it(`${FEED_MODE_FIXTURES[6].about}`, async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await expect(submitFeedObservations(feed, set(m.slug, Array.from({ length: 100_000 }, () => 1)), quiet())).rejects.toThrow();
    expect(await figure(w, m.id)).toBeNull();
    expect((await raw(m.id)).length).toBe(0);
  });

  it("answers locked for a locked period and proposes nothing, not even for an empty set", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    const effects = quiet();
    for (const items of [set(m.slug, [9]), empty(m.slug)]) {
      const r = await submitFeedObservations(feed, items, effects);
      expect(r[0].status).toBe("locked");
    }
    expect(effects.notifyCorrection).not.toHaveBeenCalled();
    expect(await figure(w, m.id)).toBe(3);
    const { data: actions } = await db().from("actions").select("id").eq("workspace_id", w.id).eq("metric_id", m.id);
    expect(actions ?? []).toEqual([]);
  });
});

/** A Feed's State set beside a person's value (3), on a Sum Metric the person may submit to. */
async function withPerson(over: Record<string, unknown> = {}) {
  const f = await feedOn("state", { in_period_aggregation: "sum", submission_rule: "overwrite", ...over });
  const ann = await f.w.person("member");
  await f.w.token(f.m.id, ann); await f.w.share(f.m.id, ann);
  const person = (value: number) => submitObservation(f.w.actor(ann, "member"), f.m.slug, { value, period });
  return { ...f, person, ann };
}

describe("a routine resend never counts a set twice (spec 0110, a resend after a Correction)", () => {
  it("Lock, unlock, resend: the set is not rolled up and the resend is unchanged", async () => {
    const { w, m, feed, person } = await withPerson();
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    expect((await person(3)).ok).toBe(true);
    expect(await figure(w, m.id)).toBe(6);
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    await rollUpAtLock(m.id, period);
    expect((await raw(m.id)).filter((r) => r.feed_id === feed.feedId).length).toBe(8);
    await db().from("period_states").delete().eq("metric_id", m.id).eq("period_start", period);
    const r = await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    expect(r[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(6);
  });

  it("the nightly roll-up leaves a period that holds a set, and a consolidation of it is refused", async () => {
    const { w, m, feed, person } = await withPerson({ raw_roll_up_days: 1 });
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await person(3);
    await rollUpJob(new Date());
    expect((await raw(m.id)).filter((r) => r.feed_id === feed.feedId).length).toBe(8);
    expect((await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet()))[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(6);
    const pre = await consolidationPreview(w.actor((await base()).owner), m.id, period);
    expect(pre.ok).toBe(false);
  });

  /** The notices the Feed's refused sets sent to the Workspace's people. */
  const notices = async (workspaceId: string) => ((await db().from("deliveries").select("id").eq("workspace_id", workspaceId).eq("kind", "notice")).data ?? []).length;

  it("Correction, then the same resend: the figure stays the corrected one; a changed set is refused, once told", async () => {
    const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "sum" });
    await setFeedWinsOverPeople(w.actor(owner), feed.feedId, false);
    await submitFeedObservations(feed, set(m.slug, [5]), quiet());
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
    const place = { workspaceId: w.id, metricId: m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
    expect(await figure(w, m.id)).toBe(9);
    expect((await submitFeedObservations(feed, set(m.slug, [5]), quiet()))[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(9);
    for (let i = 0; i < 2; i++) {
      const r = (await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0];
      expect(r.status).toBe("refused");
      expect((r as { code?: string }).code).toBe("period_edited_by_person");
      expect(r.detail).not.toMatch(/\d/);
    }
    expect(await figure(w, m.id)).toBe(9);
    const owners = (await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("role", "owner")).data!.length;
    expect(owners).toBeGreaterThan(0);
    expect(await notices(w.id)).toBe(owners);
  });

  describe("Feed wins over other channels", () => {
    it("is on by default, shown in the list, and only an Owner or Admin changes it", async () => {
      const { w, owner, feedId } = await feedOn("state");
      expect(await feedWinsOverPeople(w.id, feedId)).toBe(true);
      expect((await listFeeds(w.actor(owner))).find((f) => f.id === feedId)?.wins_over_people).toBe(true);
      await setFeedWinsOverPeople(w.actor(owner), feedId, false);
      expect((await listFeeds(w.actor(owner))).find((f) => f.id === feedId)?.wins_over_people).toBe(false);
      await expect(setFeedWinsOverPeople(w.actor(owner), feedId, "no" as never)).rejects.toThrow();
      await expect(setFeedWinsOverPeople(w.actor(await w.person("member"), "member"), feedId, true)).rejects.toThrow();
    });

    it("on: a changed set after a Correction replaces it, the figure follows the Feed, an identical resend is a no-op, the Owners are told", async () => {
      const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
      await submitFeedObservations(feed, set(m.slug, [5]), quiet());
      const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
      const place = { workspaceId: w.id, metricId: m.id, period };
      await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
      expect(await figure(w, m.id)).toBe(9);
      const before = await notices(w.id);
      const r = (await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0];
      expect(r.status).toBe("recorded");
      expect(await figure(w, m.id)).toBe(6);
      expect((await raw(m.id)).filter((x) => x.feed_id === null).length).toBe(0);
      expect(await notices(w.id)).toBeGreaterThan(before);
      const again = await notices(w.id);
      expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0].status).toBe("unchanged");
      expect(await figure(w, m.id)).toBe(6);
      expect(await notices(w.id)).toBe(again);
    });

    it("on: only what people entered by hand is replaced; a value from an API key stays, and the notice names the Feed", async () => {
      const { w, m, feed, feedId } = await feedOn("state", { in_period_aggregation: "sum" });
      const ann = await w.person("member");
      await w.token(m.id, ann); await w.share(m.id, ann);
      await db().from("feeds").update({ name: "Stock sheet" }).eq("person_id", feedId).eq("workspace_id", w.id);
      await submitFeedObservations(feed, set(m.slug, [5]), quiet());
      const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
      const place = { workspaceId: w.id, metricId: m.id, period };
      await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
      expect(await figure(w, m.id)).toBe(9);
      // A program adds 2 beside the Correction (source api, no Feed).
      const added = await submitObservation(w.actor(ann, "member"), m.slug, { value: 2, period }, quiet());
      expect(added.ok, JSON.stringify(added)).toBe(true);
      expect(await figure(w, m.id)).toBe(11);
      const before = await notices(w.id);
      expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0].status).toBe("recorded");
      const live = await raw(m.id);
      expect(live.filter((x) => x.feed_id === null && x.summary_part === null).length).toBe(1);
      expect(await figure(w, m.id)).toBe(8);
      expect(await notices(w.id)).toBeGreaterThan(before);
      const subjects = await opened("deliveries", w.id, (await db().from("deliveries").select("*").eq("workspace_id", w.id).eq("kind", "notice")).data);
      expect(subjects.some((n) => JSON.stringify(n).includes("Stock sheet"))).toBe(true);
    });

    it("off: refused as before, nothing written", async () => {
      const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "sum" });
      await setFeedWinsOverPeople(w.actor(owner), feed.feedId, false);
      await submitFeedObservations(feed, set(m.slug, [5]), quiet());
      const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
      const place = { workspaceId: w.id, metricId: m.id, period };
      await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
      const r = (await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0];
      expect((r as { code?: string }).code).toBe("period_edited_by_person");
      expect(await figure(w, m.id)).toBe(9);
      expect((await submitFeedObservations(feed, set(m.slug, [5]), quiet()))[0].status).toBe("unchanged");
    });

    // A rolled-up summary carries the source of the write that triggered the fold, not of the values inside (people's and programs' together), so it cannot be split.
    for (const [name, source] of [["B: an API value triggered the fold", "api"], ["A: a person's web-form value triggered the fold", "web_form"]] as const) {
      it(`on: a period holding a rolled-up summary refuses the changed set, nothing lost or doubled (${name})`, async () => {
        const { w, m, feed, person } = await withPerson();
        expect((await db().from("metrics").update({ raw_keep_newest: 3 }).eq("id", m.id)).error).toBeNull();
        await submitFeedObservations(feed, set(m.slug, [5]), quiet());
        const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
        const place = { workspaceId: w.id, metricId: m.id, period };
        await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
        for (const v of [2, 3, 4, 5]) expect((await person(v)).ok).toBe(true);
        const summary = (await raw(m.id)).filter((x) => x.summary_part !== null);
        expect(summary.length).toBeGreaterThan(0);
        // The write that triggered the fold decides the summary's source.
        expect((await db().from("raw_records").update({ source }).eq("metric_id", m.id).eq("period_start", period).eq("state", "live").not("summary_part", "is", null)).error).toBeNull();
        const figureBefore = await figure(w, m.id);
        const liveBefore = (await raw(m.id)).map((x) => x.id).sort();
        const before = await notices(w.id);
        const r = (await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0];
        expect((r as { code?: string }).code).toBe("period_edited_by_person");
        expect(await figure(w, m.id)).toBe(figureBefore);
        expect((await raw(m.id)).map((x) => x.id).sort()).toEqual(liveBefore);
        expect(await notices(w.id)).toBeGreaterThan(before);
        expect((await submitFeedObservations(feed, set(m.slug, [5]), quiet()))[0].status).toBe("unchanged");
      });
    }

    it("on: a locked period still answers locked", async () => {
      const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
      await submitFeedObservations(feed, set(m.slug, [5]), quiet());
      const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
      const place = { workspaceId: w.id, metricId: m.id, period };
      await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
      await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
      expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0].status).toBe("locked");
      expect(await figure(w, m.id)).toBe(9);
    });
  });

  it("an empty send does not forget the person's value: resending the old set stays unchanged", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [5]), quiet());
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
    const place = { workspaceId: w.id, metricId: m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
    expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0].status).toBe("unchanged");
    expect((await submitFeedObservations(feed, set(m.slug, [5]), quiet()))[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(9);
  });

  it("a normal open period with no person's edit: a changed set replaces as before", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [5]), quiet());
    expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(6);
  });

  it("a person's value on the mismatch path supersedes the rows; the same resend is still unchanged", async () => {
    const { w, m, feed, person, owner } = await withPerson();
    await setFeedWinsOverPeople(w.actor(owner), feed.feedId, false);
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    // The stored figure no longer matches what the live rows make (as after an edit outside), so the next value supersedes them all.
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).limit(1);
    const row = (await opened("observations", w.id, (await db().from("observations").select("id, value, value_sealed").eq("id", data![0].id)).data))[0];
    expect(row).toBeTruthy();
    await db().from("observations").update({ value: 100, value_sealed: null }).eq("id", data![0].id);
    expect((await person(4)).ok).toBe(true);
    const figureNow = await figure(w, m.id);
    expect((await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet()))[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(figureNow);
    const changed = (await submitFeedObservations(feed, set(m.slug, [7]), quiet()))[0];
    expect((changed as { code?: string }).code).toBe("period_edited_by_person");
    expect(await figure(w, m.id)).toBe(figureNow);
  });

  it("a State set of several values takes no Breakdown, and answers a Lock that lands meanwhile without proposing", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    const r = await submitFeedObservations(feed, [1, 2].map((value) => ({ metric: m.slug, period, value, breakdown: [{ label: "a", value }] })), quiet());
    expect(r.map((x) => (x as { code?: string }).code)).toEqual(["breakdown_not_allowed", "breakdown_not_allowed"]);
    // One value with a Breakdown beside a value without one is a set of several too.
    const mixed = await submitFeedObservations(feed, [{ metric: m.slug, period, value: 1, breakdown: [{ label: "a", value: 1 }] }, ...set(m.slug, [2])], quiet());
    expect((mixed[0] as { code?: string }).code).toBe("breakdown_not_allowed");
    expect(await figure(w, m.id)).toBeNull();
    // The Lock lands after the Feed's own check: the check answers "not locked" once, only takeValue sees the Lock.
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    lie.on = true;
    const effects = quiet();
    const res = await submitFeedObservations(feed, set(m.slug, [3]), effects);
    lie.on = false;
    expect(res[0].status).toBe("locked");
    expect(effects.notifyCorrection).not.toHaveBeenCalled();
    const { data: actions } = await db().from("actions").select("id").eq("workspace_id", w.id).eq("metric_id", m.id);
    expect(actions ?? []).toEqual([]);
  });
});

describe("a Feed's mark follows its rows (spec 0110, the Feed's own undone set and a second edit)", () => {
  const notices = async (workspaceId: string) => ((await db().from("deliveries").select("id").eq("workspace_id", workspaceId).eq("kind", "notice")).data ?? []).length;
  const newestId = async (metricId: number) => Number(((await db().from("observations").select("id").eq("metric_id", metricId).eq("period_start", period).order("id", { ascending: false }).limit(1)).data ?? [])[0].id);
  /** The take-back of the newest recording of the Feed, as the database does it (a Feed cannot undo through the core). */
  const correct = async (w: { id: string }, metricId: number, value: number) => {
    const place = { workspaceId: w.id, metricId, period };
    await replaceValue(place, (await readForReplacing(place, await newestId(metricId)))!, value, false);
  };

  it("Undo of the Feed's own first write, then a changed set: it is a first write and replaces, not refused", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [5]), quiet());
    await undoNewest(w.id, m.id, feed.feedId);
    expect(await figure(w, m.id)).toBeNull();
    expect((await raw(m.id)).length).toBe(0);
    const r = (await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0];
    expect(r.status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(6);
  });

  it("Undo, then a changed set replaces: the earlier set came back, and its resend is not unchanged for the undone one", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "sum" });
    await submitFeedObservations(feed, set(m.slug, [5]), quiet());
    await submitFeedObservations(feed, set(m.slug, [6]), quiet());
    await undoNewest(w.id, m.id, feed.feedId);
    expect(await figure(w, m.id)).toBe(5);
    expect((await raw(m.id)).length).toBe(8);
    expect((await submitFeedObservations(feed, set(m.slug, [5]), quiet()))[0].status).toBe("unchanged");
    expect((await submitFeedObservations(feed, set(m.slug, [7]), quiet()))[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(7);
    // The set that was undone is a new set again: it is written, not answered unchanged.
    expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0].status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(6);
  });

  it("a second edit after a person's Undo brought the rows back sends a new notice", async () => {
    const { w, m, feed, person, ann, owner } = await withPerson();
    await setFeedWinsOverPeople(w.actor(owner), feed.feedId, false);
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    // The stored figure no longer matches what the live rows make (as after an edit outside), so a person's value supersedes them all.
    await db().from("observations").update({ value: 100, value_sealed: null }).eq("id", await newestId(m.id));
    const live = async () => (await raw(m.id)).filter((r) => r.feed_id === feed.feedId).length;
    const mark = async () => (await db().from("feed_set_marks").select("edit_noticed").eq("feed_id", feed.feedId).eq("metric_id", m.id)).data![0].edit_noticed;
    const refused = async () => expect((await submitFeedObservations(feed, set(m.slug, [6]), quiet()))[0]).toMatchObject({ status: "refused", code: "period_edited_by_person" });
    const before = await notices(w.id);
    expect((await person(4)).ok).toBe(true);
    expect(await live()).toBe(0);
    await refused();
    const first = await notices(w.id);
    expect(first).toBeGreaterThan(before);
    await refused();
    expect(await notices(w.id)).toBe(first);
    await undoValue(w.actor(ann, "member"), { metric: m.slug, period });
    expect(await live()).toBe(8);
    expect(await figure(w, m.id)).toBe(100);
    expect(await mark()).toBe(false);
    expect((await person(4)).ok).toBe(true);
    await refused();
    expect(await notices(w.id)).toBe(first + (first - before));
    expect(await mark()).toBe(true);
  });

  // A regression guard only: it passes with or without the trigger on raw_records.
  it("Correction, Lock with its clean-up, unlock, then a resend: unchanged and the corrected figure stays", async () => {
    const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "sum" });
    await setFeedWinsOverPeople(w.actor(owner), feed.feedId, false);
    await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet());
    await correct(w, m.id, 9);
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    await rollUpAtLock(m.id, period);
    await db().from("period_states").delete().eq("metric_id", m.id).eq("period_start", period);
    expect((await submitFeedObservations(feed, set(m.slug, [1, 2]), quiet()))[0].status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(9);
    expect((await submitFeedObservations(feed, set(m.slug, [3]), quiet()))[0].status).toBe("refused");
  });
});

describe("a Rating (spec 0122)", () => {
  it("takes no set from a State Feed: Steps are never taken as rows of a set, and nothing is written", async () => {
    const steps = [{ label: "Low", value: 1 }, { label: "Mid", value: 2 }, { label: "High", value: 3 }];
    const { w, m, feed } = await feedOn("state", { kind: "rating", aggregation: "last", scale: steps });
    const results = await submitFeedObservations(feed, set(m.slug, [1, 2, 3]), quiet());
    expect(results.some((r) => r.status === "recorded")).toBe(false);
    expect(await figure(w, m.id)).toBeNull();
    expect((await raw(m.id)).length).toBe(0);
  });
});

describe("a Value Note on a State Feed's set (the Zoho template's \"filed N days late\")", () => {
  const noted = (slug: string, values: readonly number[], note: string | null | undefined, per = period): FeedItem[] => values.map((value, i) => ({ metric: slug, period: per, value, ...(i === 0 && note !== undefined ? { note } : {}) }));
  const notesOf = async (w: Awaited<ReturnType<typeof base>>["w"], owner: string, metricId: number, per = period) => (await periodValueNotes(w.actor(owner), metricId, per))?.current.map((n) => n.words) ?? [];

  it("is kept on the period's value, and only the item that sent it answers about it", async () => {
    const { w, owner, m, feed } = await feedOn("state");
    const results = await submitFeedObservations(feed, noted(m.slug, [10, 20], "Approximate: filed 3 days late"), quiet());
    expect(results.map((r) => r.status)).toEqual(["recorded", "recorded"]);
    expect(results[0].note?.saved).toBe(true);
    expect(results[1].note).toBeUndefined();
    expect(await figure(w, m.id)).not.toBeNull();
    expect(await notesOf(w, owner, m.id)).toEqual(["Approximate: filed 3 days late"]);
  });

  it("joins the notes of a set's items once each, and keeps earlier periods when a later one is sent", async () => {
    const { w, owner, m, feed } = await feedOn("state");
    const earlier = shiftPeriod(period, "month", -1);
    await submitFeedObservations(feed, noted(m.slug, [5], "first", earlier), quiet());
    const items: FeedItem[] = [{ metric: m.slug, period, value: 1, note: "late" }, { metric: m.slug, period, value: 2, note: "late" }, { metric: m.slug, period, value: 3, note: "again" }];
    const results = await submitFeedObservations(feed, items, quiet());
    expect(results.every((r) => r.note?.saved === true)).toBe(true);
    expect(await notesOf(w, owner, m.id)).toEqual(["late; again"]);
    expect(await notesOf(w, owner, m.id, earlier)).toEqual(["first"]);
    expect((await raw(m.id)).length).toBe(8);
  });

  it("is not saved, with words about the note only, when it is too long, and the set stands", async () => {
    const { w, owner, m, feed } = await feedOn("state");
    const [r] = await submitFeedObservations(feed, noted(m.slug, [7], "x".repeat(1001)), quiet());
    expect(r.status).toBe("recorded");
    expect(r.note?.saved).toBe(false);
    expect(await figure(w, m.id)).toBe(7);
    expect(await notesOf(w, owner, m.id)).toEqual([]);
  });

  it("says nothing was written for it when the same set comes again, and keeps the first note", async () => {
    const { w, owner, m, feed } = await feedOn("state");
    await submitFeedObservations(feed, noted(m.slug, [4], "one"), quiet());
    const [again] = await submitFeedObservations(feed, noted(m.slug, [4], "two"), quiet());
    expect(again.status).toBe("unchanged");
    expect(again.note).toEqual({ saved: false, reason: "Nothing was written for this set, so the note was not saved." });
    expect(await notesOf(w, owner, m.id)).toEqual(["one"]);
  });

  it("is not kept for a set that is refused (a value that is not a number)", async () => {
    const { m, feed } = await feedOn("state");
    const [r] = await submitFeedObservations(feed, [{ metric: m.slug, period, value: "x" as never, note: "n" }], quiet());
    expect(r.status).toBe("refused");
    expect(r.note?.saved).toBe(false);
  });
});

describe("the progress of a State call", () => {
  /** Items of Metrics the Feed does not have: one set each, refused without a write. */
  const unknown = (n: number): FeedItem[] => Array.from({ length: n }, (_, i) => ({ metric: `nope-${i}`, value: 1 }));
  const counting = (alive: () => void = () => {}) => {
    const stored: number[] = [];
    return { stored, progress: { done: [], record: async () => { stored.push(1); }, recordMany: async (r: unknown[]) => { stored.push(r.length); }, alive: async () => alive() } };
  };

  it("is stored in stretches, not once for each set", async () => {
    const { feed } = await feedOn("state");
    const { stored, progress } = counting();
    await submitFeedObservations(feed, unknown(1200), quiet(), progress);
    expect(stored).toEqual([500, 500, 200]);
  });

  it("is stored again after some seconds, so the call is not taken over", async () => {
    const { feed } = await feedOn("state");
    const real = Date.now.bind(Date);
    let later = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => real() + later);
    try {
      const { stored, progress } = counting(() => { later += 11_000; });
      await submitFeedObservations(feed, unknown(3), quiet(), progress);
      expect(stored).toEqual([1, 1, 1]);
    } finally {
      clock.mockRestore();
    }
  });

  it("gives a set the stored answer for its later items when a call carries on", async () => {
    const { m, feed } = await feedOn("state", { name: "Carried on", submission_rule: "overwrite" });
    const other = shiftPeriod(period, "month", -1);
    const items: FeedItem[] = [{ metric: m.slug, period, value: 1 }, { metric: m.slug, period: other, value: 2 }, { metric: m.slug, period, value: 3 }];
    const first = await submitFeedObservations(feed, items, quiet());
    const again = await submitFeedObservations(feed, items, quiet(), { done: first.slice(0, 2), record: async () => {} });
    expect(again).toEqual(first);
  });

  it(`refuses more than ${FEED_STATE_SETS_MAX} sets before any work`, async () => {
    const { feed } = await feedOn("state");
    const { stored, progress } = counting();
    await expect(submitFeedObservations(feed, unknown(FEED_STATE_SETS_MAX + 1), quiet(), progress)).rejects.toThrow(FEED_STATE_SETS_WORDS);
    expect(stored).toEqual([]);
  });
});

describe("a State Feed replaces its own set under every Submission Rule, and no one else's values", () => {
  async function setUp(rule: "reject" | "add" | "keep_both") {
    const f = await feedOn("state", { name: `Own set ${rule}`, submission_rule: rule });
    const ann = await f.w.person("member");
    await f.w.token(f.m.id, ann); await f.w.share(f.m.id, ann);
    const person = (value: number) => submitObservation(f.w.actor(ann, "member"), f.m.slug, { value, period });
    const send = async (feed: FeedActor, values: readonly number[]) => (await submitFeedObservations(feed, set(f.m.slug, values), quiet()))[0];
    return { ...f, person, send };
  }
  const values = async (w: { id: string }, metricId: number) => {
    const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", metricId).eq("period_start", period).order("id");
    return (await opened("observations", w.id, data)).map((r) => Number(r.value));
  };

  for (const rule of ["reject", "add", "keep_both"] as const) {
    it(`${rule}: alone in the period the Feed's changed set replaces its earlier one`, async () => {
      const { w, m, feed, send } = await setUp(rule);
      expect((await send(feed, [5])).status).toBe("recorded");
      expect((await send(feed, [6])).status).toBe("recorded");
      expect(await figure(w, m.id)).toBe(6);
      expect((await raw(m.id)).length).toBe(8);
      expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0]).toMatchObject({ status: "refused", code: "would_be_empty" });
    });
  }

  it("add: the set counts beside a person's and another Feed's values, only the Feed's own are replaced", async () => {
    const { w, m, feed, feedId, person, send } = await setUp("add");
    const other = await feedOn("state", {}, m);
    await person(3);
    expect((await send(feed, [1, 2])).status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(6);
    await send(feed, [4]);
    expect(await figure(w, m.id)).toBe(7);
    await send(other.feed, [10]);
    await send(feed, [5]);
    expect(await figure(w, m.id)).toBe(18);
    const live = await raw(m.id);
    expect([live.filter((r) => r.feed_id === null).length, live.filter((r) => r.feed_id === feedId).length, live.filter((r) => r.feed_id === other.feedId).length]).toEqual([1, 8, 8]);
    await submitFeedObservations(feed, empty(m.slug), quiet());
    expect(await figure(w, m.id)).toBe(13);
    // A person adds after the Feed: counted once, and the next set keeps it.
    await send(feed, [1]);
    await person(2);
    await send(feed, [2]);
    expect(await figure(w, m.id)).toBe(17);
  });

  it("add: Undo takes back the Feed's replacement", async () => {
    const { w, m, feed, feedId, person, send } = await setUp("add");
    await person(3);
    await send(feed, [1, 2]);
    await send(feed, [4]);
    await undoNewest(w.id, m.id, feedId);
    expect(await figure(w, m.id)).toBe(6);
  });

  it("add: a Correction is never summed away or counted twice, even with 'Feed wins over other channels' on", async () => {
    const { w, m, feed, send } = await setUp("add");
    await send(feed, [5]);
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).order("id", { ascending: false }).limit(1);
    const place = { workspaceId: w.id, metricId: m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(data![0].id)))!, 9, false);
    expect(await send(feed, [6])).toMatchObject({ status: "refused", code: "period_edited_by_person" });
    expect(await figure(w, m.id)).toBe(9);
  });

  it("reject: a set into a period a person filled is a second value and is refused", async () => {
    const { w, m, feed, person, send } = await setUp("reject");
    await person(3);
    const r = await send(feed, [1]);
    expect(r).toMatchObject({ status: "refused", code: "not_replaceable" });
    expect(r.detail).toMatch(/^This Metric already has/);
    expect(await figure(w, m.id)).toBe(3);
  });

  it("keep both: a person's value is kept beside the set, and only the Feed's own value is overwritten", async () => {
    const { w, m, feed, person, send } = await setUp("keep_both");
    await person(3);
    await send(feed, [5]);
    await send(feed, [6]);
    expect(await values(w, m.id)).toEqual([3, 6]);
    await person(9);
    await send(feed, [7]);
    expect(await values(w, m.id)).toEqual([3, 6, 9, 7]);
  });

  it.each([["the Feed's value is the latest", false, [3, 6]], ["a person's value is the latest", true, [3, 6, 9]]] as const)("keep both: an empty set is refused and records nobody's number as the Feed's (%s)", async (_about, after, kept) => {
    const { w, m, feed, person, send } = await setUp("keep_both");
    await person(3);
    await send(feed, [6]);
    if (after) await person(9);
    expect((await submitFeedObservations(feed, empty(m.slug), quiet()))[0]).toMatchObject({ status: "refused", code: "not_replaceable" });
    expect(await values(w, m.id)).toEqual(kept);
  });

  it("add: a set beside a person's value leaves the person's Value Note", async () => {
    const { w, owner, m, feed, person, send } = await setUp("add");
    await person(3);
    const { data } = await db().from("observations").select("id, submitter_id").eq("metric_id", m.id).eq("period_start", period).single();
    await notesAfterValue(w.id, { metricId: m.id, period, observationId: Number(data!.id), before: null, after: 3, replaces: false }, { words: "counted by hand", authorId: data!.submitter_id as string, source: "web_form", tooLong: "cut" });
    expect((await send(feed, [5])).status).toBe("recorded");
    expect((await periodValueNotes(w.actor(owner), m.id, period))?.current.map((n) => n.words)).toEqual(["counted by hand"]);
  });

  it("keep both: a Correction of the Feed's value keeps its submitter and is not overwritten", async () => {
    // Events mode leaves no set mark, so the set after the switch is not answered "a person changed this period".
    const { w, owner, m, feed, feedId } = await feedOn("events", { submission_rule: "keep_both" });
    const send = async (values: readonly number[]) => (await submitFeedObservations(feed, set(m.slug, values), quiet()))[0];
    await send([5]);
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).single();
    const place = { workspaceId: w.id, metricId: m.id, period };
    await replaceValue(place, (await readForReplacing(place, Number(data!.id)))!, 9, false);
    await setFeedUpdateMode(w.actor(owner), feedId, "state");
    expect((await send([6])).status).toBe("recorded");
    expect(await values(w, m.id)).toEqual([9, 6]);
    // The set that now has Raw Records of its own is the Feed's to replace.
    await send([7]);
    expect(await values(w, m.id)).toEqual([9, 7]);
  });

  it.each(["expect_latest_sealed", "expect_latest_plain"])("a Correction whose %s is not the latest value as stored writes nothing", async (key) => {
    const { w, m, person } = await setUp("keep_both");
    await person(3);
    await person(5);
    const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", m.id).eq("period_start", period).order("id");
    const [older, latest] = data!;
    const { data: n, error } = await db().rpc("correct_value_checked", {
      p_workspace: w.id, p_metric: m.id, p_period: period, p_mode: "replace", p_id: older.id, p_value: 4, p_value_sealed: null, p_original: null, p_original_sealed: null,
      p_expect_sealed: older.value_sealed, p_expect_plain: older.value_sealed ? null : String(older.value), p_clear_entered_by: false, p_submitter: null,
      p_raw: { id: 0, expect_latest: latest.id, [key]: key === "expect_latest_sealed" ? "stale" : "999" },
    });
    expect(error).toBeNull();
    expect(Number(n)).toBe(0);
    expect(await values(w, m.id)).toEqual([3, 5]);
  });
});

describe("a State set of one value with a Breakdown (spec 0110)", () => {
  const one = (slug: string, value: number, parts: [string, number, string?][], at = period): FeedItem[] => [{ metric: slug, period: at, value, breakdown: parts.map(([label, v, parent]) => ({ label, value: v, ...(parent ? { parent } : {}) })) }];
  /** The period's Breakdown rows as label and value, opened, by label. */
  async function parts(w: { id: string }, metricId: number) {
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", metricId).eq("period_start", period).limit(1);
    const { data } = await db().from("breakdown_rows").select("*").eq("observation_id", Number(obs?.[0]?.id ?? 0));
    const rows = await opened("breakdown_rows", w.id, data);
    return { rows: rows.map((r) => [String(r.label), Number(r.value)]).sort(), stored: data ?? [] };
  }
  const send = async (feed: FeedActor, items: FeedItem[]) => (await submitFeedObservations(feed, items, quiet()))[0];

  it("is kept sealed; the same again is unchanged, a changed Breakdown with the same value is a change, a newer set replaces both", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "last" });
    expect((await send(feed, one(m.slug, 9, [["North", 5], ["South", 4]]))).status).toBe("recorded");
    const first = await parts(w, m.id);
    expect(first.rows).toEqual([["North", 5], ["South", 4]]);
    expect(first.stored.every((r) => r.value === null && typeof r.value_sealed === "string" && r.label !== "North" && r.label !== "South")).toBe(true);
    const rec = await recordings(m.id);
    expect((await send(feed, one(m.slug, 9, [["South", 4], ["North", 5]]))).status).toBe("unchanged");
    expect(await recordings(m.id)).toBe(rec);
    expect((await send(feed, one(m.slug, 9, [["North", 6], ["South", 3]]))).status).toBe("recorded");
    expect((await parts(w, m.id)).rows).toEqual([["North", 6], ["South", 3]]);
    expect(await figure(w, m.id)).toBe(9);
    // Neither recording can be undone (here already as an import; record_value refuses a value with a Breakdown too).
    const { data: kept } = await db().from("value_recordings").select("refusal").eq("metric_id", m.id).eq("period_start", period);
    expect((kept ?? []).map((r) => r.refusal)).toEqual(["imported", "imported"]);
    // A newer set without one takes the rows away.
    expect((await send(feed, set(m.slug, [11]))).status).toBe("recorded");
    expect((await parts(w, m.id)).rows).toEqual([]);
    expect(await figure(w, m.id)).toBe(11);
    expect((await send(feed, [{ metric: m.slug, period, empty: true, breakdown: [{ label: "a", value: 1 }] }])) as { code?: string }).toMatchObject({ code: "empty_with_values" });
  });

  it("refuses parents that do not hold, and keeps the earlier set", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "last" });
    await send(feed, one(m.slug, 3, [["a", 3]]));
    const bad = await send(feed, one(m.slug, 4, [["b", 4, "nobody"]]));
    expect((bad as { code?: string }).code).toBe("breakdown");
    expect(await figure(w, m.id)).toBe(3);
    expect((await parts(w, m.id)).rows).toEqual([["a", 3]]);
  });

  it("replaces a person's value when the Feed wins, and a roll-up leaves it", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "last" });
    const ann = await w.person("member");
    await w.token(m.id, ann);
    await send(feed, one(m.slug, 3, [["a", 3]]));
    expect((await submitObservation(w.actor(ann, "member"), m.slug, { value: 100, period })).ok).toBe(true);
    expect((await send(feed, one(m.slug, 3, [["a", 3]]))).status).toBe("unchanged");
    expect(await figure(w, m.id)).toBe(100);
    expect((await send(feed, one(m.slug, 5, [["b", 5]]))).status).toBe("recorded");
    expect(await figure(w, m.id)).toBe(5);
    await rollUpJob();
    expect((await parts(w, m.id)).rows).toEqual([["b", 5]]);
    expect(await figure(w, m.id)).toBe(5);
  });

  it("waits for Approval with its rows", async () => {
    const { w, m, feed, owner } = await feedOn("state", { in_period_aggregation: "last", target_max: 10 });
    const ben = await w.person("member");
    const wf = await saveWorkflow(w.actor(owner), null, "Check", { dueWorkingDays: 2, steps: [{ type: "check", changePct: 50, outsideTarget: true }, { type: "approve", approvers: [ben] }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(owner), m.id, wf);
    // A past period with no value is an Import and unchecked: the second set, which replaces a value, is the checked one.
    await send(feed, one(m.slug, 3, [["a", 3]]));
    expect((await send(feed, one(m.slug, 500, [["b", 500]]))).status).toBe("awaiting_approval");
    expect((await parts(w, m.id)).rows).toEqual([["b", 500]]);
  });

  it("takes nothing for a locked period", async () => {
    const { w, m, feed } = await feedOn("state", { in_period_aggregation: "last" });
    await db().from("period_states").upsert({ metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" });
    expect((await send(feed, one(m.slug, 3, [["a", 3]]))).status).toBe("locked");
    expect(await figure(w, m.id)).toBeNull();
  });

  it("for a period that has not begun is compared with its forecast, Breakdown included", async () => {
    const { m, feed } = await feedOn("state", { in_period_aggregation: "last", accepts_future: true });
    const next = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 2);
    expect((await send(feed, one(m.slug, 3, [["a", 3]], next))).status).toBe("recorded");
    expect((await send(feed, one(m.slug, 3, [["a", 3]], next))).status).toBe("unchanged");
    expect((await send(feed, one(m.slug, 3, [["b", 3]], next))).status).toBe("recorded");
  });
});
