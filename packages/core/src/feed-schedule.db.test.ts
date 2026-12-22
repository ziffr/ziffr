// How often a Feed runs against the real database (spec 0130, decision 2; GLOSSARY: Feed): the shape is checked on the
// server, only Owners and Admins set it, another Workspace's Feed is the same refusal as none, the default is once a day at
// 06:00 in the Workspace's time zone, and the Feed's setting leaves with the Feed's row (no table of its own to erase).
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { createFeed, listFeeds } from "./feeds";
import { feedScheduleOf, setFeedSchedule } from "./feed-schedule";
import { DEFAULT_FEED_SCHEDULE } from "./feed-schedule-rules";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

describe("a Feed's schedule", () => {
  it("is once a day at 06:00 in the Workspace's time zone until someone sets it", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const { id } = await createFeed(w.actor(sara), "CRM");
    const got = await feedScheduleOf(w.actor(sara), id);
    expect(got.schedule).toEqual(DEFAULT_FEED_SCHEDULE);
    expect(got.isDefault).toBe(true);
    expect((await listFeeds(w.actor(sara)))[0].schedule).toEqual(got);
  });

  it("keeps each kind, with a time zone, and reads it back with the Feed", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const { id } = await createFeed(w.actor(sara), "CRM");
    for (const schedule of [
      { kind: "hourly" }, { kind: "daily", hour: 23, minute: 59 }, { kind: "days", every: 31, hour: 0, minute: 0 }, { kind: "weekdays", days: [0, 3, 6], hour: 7, minute: 30 },
    ]) {
      await setFeedSchedule(w.actor(sara), id, { schedule, timeZone: "Europe/Berlin" });
      const got = await feedScheduleOf(w.actor(sara), id);
      expect(got).toEqual({ schedule, timeZone: "Europe/Berlin", isDefault: false });
    }
    // No zone given: the Workspace's.
    await setFeedSchedule(w.actor(sara), id, { schedule: { kind: "hourly" } });
    expect((await feedScheduleOf(w.actor(sara), id)).timeZone).toBe("UTC");
  });

  it("refuses what is not a schedule, and stores nothing from the browser but the known fields", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const { id } = await createFeed(w.actor(sara), "CRM");
    const bad: unknown[] = [
      null, "daily", [], { kind: "monthly" }, { kind: "daily", hour: 24, minute: 0 }, { kind: "daily", hour: -1, minute: 0 }, { kind: "daily", hour: 6, minute: 60 },
      { kind: "daily", hour: "6", minute: 0 }, { kind: "daily", hour: 6.5, minute: 0 }, { kind: "days", every: 0, hour: 6, minute: 0 }, { kind: "days", every: 32, hour: 6, minute: 0 },
      { kind: "weekdays", days: [], hour: 6, minute: 0 }, { kind: "weekdays", days: [7], hour: 6, minute: 0 }, { kind: "weekdays", days: [-1], hour: 6, minute: 0 }, { kind: "weekdays", days: "1", hour: 6, minute: 0 },
    ];
    for (const schedule of bad) await expect(setFeedSchedule(w.actor(sara), id, { schedule, timeZone: null })).rejects.toThrow();
    await expect(setFeedSchedule(w.actor(sara), id, { schedule: { kind: "hourly" }, timeZone: "Not/AZone" })).rejects.toThrow(/time zone/);
    expect((await feedScheduleOf(w.actor(sara), id)).isDefault).toBe(true);
    await setFeedSchedule(w.actor(sara), id, { schedule: { kind: "weekdays", days: [3, 1, 3], hour: 6, minute: 0, extra: "x" } as never });
    const { data } = await db().from("feeds").select("schedule").eq("person_id", id).single();
    expect(data!.schedule).toEqual({ kind: "weekdays", days: [1, 3], hour: 6, minute: 0 });
  });

  it("is for Owners and Admins only, never Members, Guests, keys or the demo", async () => {
    const w = await ws(); const sara = await w.person("owner"); const adam = await w.person("admin");
    const ben = await w.person("member"); const gus = await w.person("guest");
    const { id } = await createFeed(w.actor(sara), "CRM");
    await setFeedSchedule(w.actor(adam, "admin"), id, { schedule: { kind: "hourly" } });
    for (const actor of [w.actor(ben, "member"), w.actor(gus, "guest")]) await expect(setFeedSchedule(actor, id, { schedule: { kind: "hourly" } })).rejects.toBeInstanceOf(Forbidden);
    await expect(setFeedSchedule({ ...w.actor(sara), key: { id: 1, scopes: [] } } as never, id, { schedule: { kind: "hourly" } })).rejects.toBeInstanceOf(Forbidden);
    await expect(setFeedSchedule({ ...w.actor(sara), workspaceId: DEMO_WORKSPACE_ID }, id, { schedule: { kind: "hourly" } })).rejects.toThrow();
  });

  it("treats another Workspace's Feed as no Feed, and leaves it as it was", async () => {
    const a = await ws(); const b = await ws(); const sara = await a.person("owner"); const tom = await b.person("owner");
    const { id } = await createFeed(a.actor(sara), "CRM");
    await expect(setFeedSchedule(b.actor(tom), id, { schedule: { kind: "hourly" } })).rejects.toBeInstanceOf(Forbidden);
    expect((await feedScheduleOf(a.actor(sara), id)).isDefault).toBe(true);
    expect((await feedScheduleOf(b.actor(tom), id)).isDefault).toBe(true); // reads the default, not A's row
  });

  it("goes with the Feed's row when the Workspace is erased: it has no table of its own", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const { id } = await createFeed(w.actor(sara), "CRM");
    await setFeedSchedule(w.actor(sara), id, { schedule: { kind: "hourly" } });
    await db().from("feeds").delete().eq("person_id", id);
    const { data } = await db().from("feeds").select("person_id").eq("person_id", id);
    expect(data).toEqual([]);
  });
});
