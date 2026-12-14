// Release Reminders against the real database (spec 0081; GLOSSARY: Release Reminder): off sends nothing, a due reminder goes once
// to the Owner only, a second run sends nothing, nothing changed or a draft value sends nothing, a Metric the Owner no longer
// sees is not named, no number is written, and a lapsed feature, an ended list or a person who is no longer an Owner get none.
// Written for CI and the shared agent stack.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { openRows } from "@ziffr/core/sealed-columns";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { addMetricToReleaseList, createReleaseList, publishRelease } from "./release-lists";
import { getReleaseReminder, runReleaseReminders, setReleaseReminder } from "./release-reminders";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { delete process.env.ZIFFR_CLOUD_KEY; size = `Size ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

// 2027-05-05 is the 3rd working day after April 2027 ended: the reminder for April is due from then on.
const SET_ON = new Date("2027-04-20T08:00:00Z");
const DUE = new Date("2027-05-10T08:00:00Z");

async function cloud(owner: string, on: boolean) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values: { release_lists: on, release_list_recipients: 10 } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
}

/** An Owner with a list holding one Metric that has an April value, and the reminder set monthly. */
async function setup(every: "week" | "month" | "quarter" | "half" | "year" | null = "month", days = 3) {
  const w = await workspace("Reminders");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const actor = w.actor(owner);
  await cloud(owner, true);
  const metric = await w.metric(owner, { name: "Surcharge" });
  await w.value(metric.id, "2027-04-01", 12);
  const list = await createReleaseList(actor, { name: "Prices", metricId: metric.id });
  if (every) await setReleaseReminder(actor, list.id, every, days, SET_ON);
  return { w, owner, actor, metric, list: list.id };
}

/** What the Owner was sent, opened. */
async function sentTo(w: { id: string }, person: string) {
  const { data } = await db().from("deliveries").select("id, kind, subject, body").eq("workspace_id", w.id).eq("recipient_id", person).order("id");
  return openRows("deliveries", w.id, (data ?? []) as Record<string, unknown>[]);
}

describe("the Release Reminder", () => {
  it("sends nothing while it is off", async () => {
    const { w, owner, list } = await setup(null);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toEqual([]);
  });

  it("waits while the Workspace is still being imported", async () => {
    const { w, owner, list } = await setup();
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", w.id).throwOnError();
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toEqual([]);
  });

  it("sends once to the Owner when due, never a number, and nothing on a second run", async () => {
    const { w, owner, list } = await setup();
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 1 });
    const mails = await sentTo(w, owner);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe("Time to publish the results of Prices");
    expect(String(mails[0].body)).toContain("Surcharge");
    expect(String(mails[0].body)).not.toContain("12");
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0, none: 1 });
    expect(await runReleaseReminders(new Date("2027-05-20T08:00:00Z"), [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toHaveLength(1);
    expect((await db().from("release_list_reminders").select("state").eq("list_id", list)).data).toEqual([{ state: "sent" }]);
  });

  it("is not due before the 3rd working day, and switching it on late waits for the next period", async () => {
    const { actor, list } = await setup();
    expect(await runReleaseReminders(new Date("2027-05-04T08:00:00Z"), [list])).toMatchObject({ sent: 0, none: 1 });
    // Off and on again counts as switching on: it starts from that day. Only the lag changed would keep the first day.
    await setReleaseReminder(actor, list, null);
    await setReleaseReminder(actor, list, "month", 3, DUE);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0, none: 1 });
  });

  it("keeps a reminder that is waiting when only the lag changes", async () => {
    const { w, owner, actor, list } = await setup("month", 20);
    // Due on 2027-05-28 with lag 20; shortening the lag on 2027-05-10 must not move the switch-on day past April's period.
    await setReleaseReminder(actor, list, "month", 3, DUE);
    expect((await db().from("release_lists").select("remind_from").eq("id", list).single()).data).toEqual({ remind_from: "2027-04-20" });
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 1 });
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  it("does not let rows of an earlier cadence hide the new cadence's reminder", async () => {
    // Monthly rows for October and November share the first day of the Q4 period; the quarterly reminder still goes.
    const m = await setup("quarter", 3);
    await db().from("release_lists").update({ remind_from: "2027-09-01" }).eq("id", m.list).throwOnError();
    await db().from("release_list_reminders").insert([
      { list_id: m.list, workspace_id: m.w.id, remind_every: "month", period_start: "2027-10-01", state: "sent" },
      { list_id: m.list, workspace_id: m.w.id, remind_every: "month", period_start: "2027-11-01", state: "sent" },
    ]).throwOnError();
    await m.w.value(m.metric.id, "2027-10-01", 14);
    expect(await runReleaseReminders(new Date("2028-01-05T08:00:00Z"), [m.list])).toMatchObject({ sent: 1 });
    expect(await sentTo(m.w, m.owner)).toHaveLength(1);
    // The same cadence still sends once per period.
    expect(await runReleaseReminders(new Date("2028-01-06T08:00:00Z"), [m.list])).toMatchObject({ sent: 0 });
    expect(await sentTo(m.w, m.owner)).toHaveLength(1);
  });

  it("sends the yearly reminder after weekly rows of the same year", async () => {
    const y = await setup("year", 3);
    await db().from("release_lists").update({ remind_from: "2027-12-01" }).eq("id", y.list).throwOnError();
    await db().from("release_list_reminders").insert({ list_id: y.list, workspace_id: y.w.id, remind_every: "week", period_start: "2027-01-01", state: "sent" }).throwOnError();
    expect(await runReleaseReminders(new Date("2028-01-05T08:00:00Z"), [y.list])).toMatchObject({ sent: 1 });
    expect(await sentTo(y.w, y.owner)).toHaveLength(1);
  });

  it("sends nothing and records it when nothing changed since the last Release", async () => {
    const { w, owner, actor, metric, list } = await setup();
    await publishRelease(actor, list, metric.id, "First");
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0, skipped: 1 });
    expect(await sentTo(w, owner)).toEqual([]);
    expect((await db().from("release_list_reminders").select("state").eq("list_id", list)).data).toEqual([{ state: "skipped" }]);
  });

  it("counts a newer period or a different value, but never a value that waits for Approval", async () => {
    const { w, owner, actor, metric, list } = await setup();
    await publishRelease(actor, list, metric.id, "First");
    await w.value(metric.id, "2027-04-01", 13);
    await db().from("period_states").insert({ metric_id: metric.id, period_start: "2027-04-01", state: "approval", so_far: false, workspace_id: w.id }).throwOnError();
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0, skipped: 1 });
    expect(await sentTo(w, owner)).toEqual([]);
  });

  it("counts a changed final value", async () => {
    const { w, owner, actor, metric, list } = await setup();
    await publishRelease(actor, list, metric.id, "First");
    await w.value(metric.id, "2027-04-01", 13);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 1 });
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  it("does not name a Metric the Owner no longer sees", async () => {
    const { w, owner, actor, list } = await setup();
    const member = await w.person("member");
    const hidden = await w.metric(member, { name: "Hidden margin" });
    await w.value(hidden.id, "2027-04-01", 7);
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: hidden.id, user_id: owner, role: "viewer" }).throwOnError();
    await addMetricToReleaseList(actor, list, hidden.id);
    await db().from("shares").delete().eq("object_id", hidden.id).eq("user_id", owner).throwOnError();
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 1 });
    const body = String((await sentTo(w, owner))[0].body);
    expect(body).toContain("Surcharge");
    expect(body).not.toContain("Hidden");
    expect(body).toContain("this Metric has a new value");
  });

  it("sends nothing for a list without Metrics", async () => {
    const { w, owner, actor } = await setup();
    const empty = await createReleaseList(actor, { name: "Empty" });
    // Monthly: April's day (5 May) lies after the day it was switched on; a quarterly one would wait for the next quarter.
    await setReleaseReminder(actor, empty.id, "month", 3, SET_ON);
    expect(await runReleaseReminders(DUE, [empty.id])).toMatchObject({ sent: 0, skipped: 1 });
    expect(await sentTo(w, owner)).toEqual([]);
  });

  it("stops when the feature lapsed, when the list ended, and when the person is no longer an Owner", async () => {
    const lapsed = await setup();
    await cloud(lapsed.owner, false);
    expect(await runReleaseReminders(DUE, [lapsed.list])).toMatchObject({ sent: 0, none: 1 });
    expect(await sentTo(lapsed.w, lapsed.owner)).toEqual([]);
    // The reminder can still be switched off, never on.
    await expect(setReleaseReminder(lapsed.actor, lapsed.list, "quarter")).rejects.toBeInstanceOf(FeatureUnavailable);
    await setReleaseReminder(lapsed.actor, lapsed.list, null);
    expect(await getReleaseReminder(lapsed.actor, lapsed.list)).toBeNull();

    const ended = await setup();
    await db().from("release_lists").update({ owner_id: null }).eq("id", ended.list).throwOnError();
    expect(await runReleaseReminders(DUE, [ended.list])).toMatchObject({ sent: 0, none: 0 });
    expect(await sentTo(ended.w, ended.owner)).toEqual([]);

    const demoted = await setup();
    // A Workspace keeps one Owner at all times: a second Owner first, then the list's Owner can be made an Admin.
    await demoted.w.person("owner");
    await db().from("memberships").update({ role: "admin" }).eq("workspace_id", demoted.w.id).eq("user_id", demoted.owner).throwOnError();
    expect(await runReleaseReminders(DUE, [demoted.list])).toMatchObject({ sent: 0, none: 1 });
    expect(await sentTo(demoted.w, demoted.owner)).toEqual([]);
  });

  it("is set by an Owner only, on their own list, with one of the five words and a lag within its limits", async () => {
    const { w, actor, list } = await setup(null);
    const admin = await w.person("admin");
    await expect(setReleaseReminder(w.actor(admin), list, "month")).rejects.toBeInstanceOf(Forbidden);
    await expect(setReleaseReminder(actor, list, "daily")).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, list, "")).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, "not-an-id", "month")).rejects.toBeInstanceOf(Forbidden);
    await expect(setReleaseReminder(actor, list, "month", 21)).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, list, "month", -1)).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, list, "month", 1.5)).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, list, "month", "3")).rejects.toBeInstanceOf(Refused);
    await expect(setReleaseReminder(actor, list, "week", 5)).rejects.toBeInstanceOf(Refused);
    await setReleaseReminder(actor, list, "week", 4);
    await setReleaseReminder(actor, list, "year", 20);
    await setReleaseReminder(actor, list, "quarter");
    expect(await getReleaseReminder(actor, list)).toEqual({ every: "quarter", workingDays: 3 });
    await setReleaseReminder(actor, list, null);
    expect(await getReleaseReminder(actor, list)).toBeNull();
  });

  // Each period is due from its own day: the first date is when its due day has come, the second a day before it.
  it.each([
    ["week", 3, "2027-05-05", "2027-05-04"],
    ["month", 3, "2027-05-05", "2027-05-04"],
    ["quarter", 3, "2027-07-05", "2027-07-04"],
    ["half", 3, "2027-07-05", "2027-07-04"],
    ["year", 3, "2028-01-05", "2028-01-04"],
  ] as const)("sends once for a period of %s", async (every, days, due, before) => {
    const { w, owner, list } = await setup(every, days);
    // Switched on the day before: an earlier period whose day lies before that is never reminded.
    await db().from("release_lists").update({ remind_from: before }).eq("id", list).throwOnError();
    expect(await runReleaseReminders(new Date(`${before}T08:00:00Z`), [list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(new Date(`${due}T08:00:00Z`), [list])).toMatchObject({ sent: 1 });
    expect(await runReleaseReminders(new Date(`${due}T20:00:00Z`), [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  it("sends a weekly reminder once for a week that crosses a year boundary, on the day its lag gives", async () => {
    const { w, owner, list } = await setup("week", 0);
    await db().from("release_lists").update({ remind_from: "2027-01-03" }).eq("id", list).throwOnError();
    // The week of Monday 2026-12-28 ends on Sunday 2027-01-03: lag 0 is due on Monday 2027-01-04.
    expect(await runReleaseReminders(new Date("2027-01-03T08:00:00Z"), [list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(new Date("2027-01-04T08:00:00Z"), [list])).toMatchObject({ sent: 1 });
    expect(await runReleaseReminders(new Date("2027-01-05T08:00:00Z"), [list])).toMatchObject({ sent: 0 });
    expect((await db().from("release_list_reminders").select("period_start").eq("list_id", list)).data).toEqual([{ period_start: "2026-12-28" }]);
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  it("honours a lag of 0 and of 20", async () => {
    const zero = await setup("month", 0);
    await db().from("release_lists").update({ remind_from: "2027-04-29" }).eq("id", zero.list).throwOnError();
    expect(await runReleaseReminders(new Date("2027-04-30T08:00:00Z"), [zero.list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(new Date("2027-05-01T08:00:00Z"), [zero.list])).toMatchObject({ sent: 1 });
    const twenty = await setup("month", 20);
    await db().from("release_lists").update({ remind_from: "2027-05-01" }).eq("id", twenty.list).throwOnError();
    expect(await runReleaseReminders(new Date("2027-05-27T08:00:00Z"), [twenty.list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(new Date("2027-05-28T08:00:00Z"), [twenty.list])).toMatchObject({ sent: 1 });
  });

  it("does not send twice for a period when the lag is changed in the middle of it", async () => {
    const { w, owner, actor, list } = await setup("month", 3);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 1 });
    await setReleaseReminder(actor, list, "month", 0, DUE);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0 });
    // A longer lag must not make the month before, whose day it would no longer have reached, due again.
    await setReleaseReminder(actor, list, "month", 20, DUE);
    expect(await runReleaseReminders(DUE, [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  // The Workspace's own clock: its first day of the week, its time zone and its run hour.
  const clock = (ws: string, over: { week_start?: number; time_zone?: string; run_hour?: number }) => db().from("workspaces").update(over).eq("id", ws).throwOnError();

  it("starts a week on the Workspace's first day of the week: Sunday and Monday give different due days", async () => {
    const mon = await setup("week", 0);
    await clock(mon.w.id, { week_start: 1 });
    await db().from("release_lists").update({ remind_from: "2027-01-05" }).eq("id", mon.list).throwOnError();
    const sun = await setup("week", 0);
    await clock(sun.w.id, { week_start: 0 });
    await db().from("release_lists").update({ remind_from: "2027-01-01" }).eq("id", sun.list).throwOnError();
    // Sunday 2027-01-10: the Sunday week of 3 January has just ended (lag 0: due that day); the Monday week of 4 January has not.
    const sunday = new Date("2027-01-10T08:00:00Z");
    expect(await runReleaseReminders(sunday, [mon.list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(sunday, [sun.list])).toMatchObject({ sent: 1 });
    expect((await db().from("release_list_reminders").select("period_start").eq("list_id", sun.list)).data).toEqual([{ period_start: "2027-01-03" }]);
    // Monday 2027-01-11 is the Monday week's day.
    expect(await runReleaseReminders(new Date("2027-01-11T08:00:00Z"), [mon.list])).toMatchObject({ sent: 1 });
    expect((await db().from("release_list_reminders").select("period_start").eq("list_id", mon.list)).data).toEqual([{ period_start: "2027-01-04" }]);
  });

  it("does not send again for the same days when the Workspace changes its first day of the week", async () => {
    const { w, owner, list } = await setup("week", 0);
    await clock(w.id, { week_start: 1 });
    await db().from("release_lists").update({ remind_from: "2027-01-01" }).eq("id", list).throwOnError();
    expect(await runReleaseReminders(new Date("2027-01-11T08:00:00Z"), [list])).toMatchObject({ sent: 1 }); // the week of Monday 4 January
    // Changed to Sunday: the week of Sunday 10 January ends on Saturday the 16th, but Sunday 10 January was in the week already told.
    await clock(w.id, { week_start: 0 });
    expect(await runReleaseReminders(new Date("2027-01-17T08:00:00Z"), [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toHaveLength(1);
    // The change applies from the next week: the one starting on Sunday 17 January is told as usual.
    expect(await runReleaseReminders(new Date("2027-01-24T08:00:00Z"), [list])).toMatchObject({ sent: 1 });
  });

  it("puts the due day on the local date of a time zone far from UTC, at the run hour", async () => {
    const { w, owner, list } = await setup("month", 3);
    await clock(w.id, { time_zone: "Pacific/Auckland", run_hour: 8 });
    await db().from("release_lists").update({ remind_from: "2027-05-01" }).eq("id", list).throwOnError();
    // 2027-05-05 07:59 in Auckland (UTC+12 then) is 2027-05-04 19:59 UTC: April's 3rd working day has come there but not the run hour.
    expect(await runReleaseReminders(new Date("2027-05-04T19:59:00Z"), [list])).toMatchObject({ sent: 0 });
    expect(await runReleaseReminders(new Date("2027-05-04T20:00:00Z"), [list])).toMatchObject({ sent: 1 });
    expect(await runReleaseReminders(new Date("2027-05-05T20:00:00Z"), [list])).toMatchObject({ sent: 0 });
    expect(await sentTo(w, owner)).toHaveLength(1);
  });

  it("holds a weekly lag to 0 to 4", async () => {
    const { actor, list } = await setup(null);
    await expect(setReleaseReminder(actor, list, "week", 5)).rejects.toBeInstanceOf(Refused);
    await setReleaseReminder(actor, list, "week", 4);
    expect(await getReleaseReminder(actor, list)).toEqual({ every: "week", workingDays: 4 });
  });
});
