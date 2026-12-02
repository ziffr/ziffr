// Home's Waiting for you against the real database (spec 0080, ticket #1670): the same open items as the Schedule's To do
// view, the count of things and not of rows, values due together as one row, the person's own duties only, only about
// Metrics they may see, an Away person's items on their Stand-in's Home, answered Questions to close, and what a Guest
// gets.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { actionsAskedByMe } from "./actions-overview";
import { db } from "./db";
import { schedule } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { waitingForYou } from "./waiting-for-you";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

// Thursday 19 November 2026, noon in UTC.
const NOW = new Date("2026-11-19T12:00:00Z");
const LONG_AGO = "2026-01-01T00:00:00Z";
const STILL_VALID = "2099-01-31";
const MONTHLY_CLOSE = { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 2 }, { type: "publish", lock: false }] };

type W = Awaited<ReturnType<typeof ws>>;
async function workflow(w: W, owner: string) {
  const { data } = await db().from("workflows").insert({ owner_id: owner, name: "Monthly close", config: MONTHLY_CLOSE, workspace_id: w.id }).select("id").single();
  return data!.id as number;
}
async function token(metricId: number, submitter: string, over: Record<string, unknown> = {}) {
  const { error } = await db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: metricId, submitter_id: submitter, created_at: LONG_AGO, ...over });
  if (error) throw new Error(error.message);
}
async function action(w: W, row: Record<string, unknown>) {
  const { data, error } = await db().from("actions").insert({ question: "Why?", kind: "question", workspace_id: w.id, ...row }).select("id").single();
  if (error) throw new Error(error.message);
  return data!.id as number;
}
const share = (w: W, metricId: number, person: string) => db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metricId, user_id: person, role: "viewer" });

describe("Waiting for you", () => {
  it("lists what the To do view lists, counting things and putting values due together in one row", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const flow = await workflow(w, sara);
    const a = await w.metric(sara, { name: "Pipeline value", created_at: "2026-09-01T00:00:00Z", workflow_id: flow });
    const b = await w.metric(sara, { name: "Win rate", created_at: "2026-09-01T00:00:00Z", workflow_id: flow });
    await token(a.id, ben); await token(b.id, ben);
    for (const m of [a, b]) { await w.value(m.id, "2026-08-01", 1, ben); await w.value(m.id, "2026-09-01", 1, ben); }
    const cost = await w.metric(sara, { name: "Cost", created_at: "2026-09-01T00:00:00Z" });
    await share(w, cost.id, ben);
    await action(w, { metric_id: cost.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose: "approval", question: "Approve Cost for October 2026: 1,200", created_at: "2026-11-18T09:00:00Z" });
    const task = await action(w, { metric_id: cost.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", question: "Check the invoice", due_date: "2026-11-20" });
    const me = w.actor(ben, "member");
    const home = await waitingForYou(me, NOW);
    // October's two numbers were due together on 4 November: one row, counted as two.
    const values = home.rows.filter((r) => r.kind === "values");
    expect(values.map((r) => [r.title, r.items, r.button, r.numbers.map((n) => n.name).sort(), r.overdue])).toEqual([["2 numbers for October 2026", 2, "Give both", ["Pipeline value", "Win rate"], true]]);
    expect(values[0].numbers.every((n) => n.path.startsWith("/schedule/submit/") && n.path.endsWith(`?period=${n.period}`))).toBe(true);
    // November's numbers are due on 3 December, past the 14 days (to 2 December): not here yet.
    expect(home.rows.map((r) => r.kind)).toEqual(["values", "approval", "task"]);
    expect(home.rows.find((r) => r.kind === "task")).toMatchObject({ title: "Check the invoice", path: `/actions/${task}`, items: 1 });
    expect(home.count).toBe(4);
    // The same open items as the To do view: the Schedule's list over the same span.
    const s = await schedule(me, calendarSpan(home.today, 1), NOW);
    const todo = [...s.overdue, ...s.days.filter((d) => d.date <= "2026-12-02").flatMap((d) => d.entries.filter((e) => e.kind !== "value_due" || e.date === null || e.date <= home.today)), ...s.undated];
    expect(home.count).toBe(todo.length);
  });

  it("does not hold values that are not due yet: a daily Metric's coming days are neither rows nor count", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const flow = await workflow(w, sara);
    const daily = await w.metric(sara, { name: "Orders per day", period: "day", created_at: "2026-11-01T00:00:00Z", workflow_id: flow });
    await token(daily.id, sara);
    const home = await waitingForYou(w.actor(sara, "owner"), NOW);
    expect(home.rows.filter((r) => r.kind === "values").every((r) => r.date !== null && r.date <= home.today)).toBe(true);
    expect(home.count).toBe(home.rows.reduce((n, r) => n + r.items, 0));
  });

  it("counts an answered Question the person asked, to close or reply to, once", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    const asked = await action(w, { metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "question", status: "answered", question: "Why is October low?" });
    await action(w, { metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "question", status: "open", question: "Still open" });
    const home = await waitingForYou(w.actor(sara), NOW);
    expect(home.rows.map((r) => [r.kind, r.button, r.path])).toEqual([["answered", "Close or reply", `/actions/${asked}`]]);
    expect(home.count).toBe(1);
    // Exactly what "Asked by me" calls answered.
    expect((await actionsAskedByMe(w.actor(sara))).filter((a) => a.group === "answered").map((a) => a.id)).toEqual([asked]);
    // Ben's Home holds the open Question he was asked, not the answered one that waits for Sara.
    expect((await waitingForYou(w.actor(ben, "member"), NOW)).rows.map((r) => [r.kind, r.title])).toEqual([["question", "Still open"]]);
  });

  it("shows a person only their own duties, never a teammate's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("admin");
    const m = await w.metric(sara, { name: "Cost", created_at: LONG_AGO });
    await share(w, m.id, ben); await share(w, m.id, ann);
    await action(w, { metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", question: "Ben's task" });
    // Even the Owner and an Admin see none of Ben's items on their own Home.
    expect((await waitingForYou(w.actor(sara), NOW)).rows).toEqual([]);
    expect((await waitingForYou(w.actor(ann, "admin"), NOW)).rows).toEqual([]);
    expect((await waitingForYou(w.actor(ben, "member"), NOW)).rows.map((r) => r.title)).toEqual(["Ben's task"]);
  });

  it("holds back a value of a Metric the person may not see, but keeps an Action assigned to them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Secret", created_at: LONG_AGO, workflow_id: await workflow(w, sara) });
    // Ben has no Token and no Share: no value of it is his.
    expect((await waitingForYou(w.actor(ben, "member"), NOW)).rows).toEqual([]);
    const approval = await action(w, { metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose: "approval", question: "Approve Secret: 5", created_at: "2026-11-18T09:00:00Z" });
    const home = await waitingForYou(w.actor(ben, "member"), NOW);
    expect(home.rows.map((r) => [r.kind, r.path])).toEqual([["approval", `/actions/${approval}`]]);
    // Nothing that identifies a Metric, a Token or a code is sent besides the row's words and paths.
    expect(JSON.stringify(home)).not.toMatch(/tk-test|metric_id|"id"/);
    // No row carries a key built from an internal id, and no string of a row is the held-back Metric's id.
    for (const r of home.rows) {
      expect(Object.keys(r)).not.toContain("key");
      expect(Object.values(r).filter((v) => typeof v === "string")).not.toContain(String(m.id));
    }
  });

  it("moves an item to the Stand-in's Home while the submitter is Away", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ana = await w.person("member"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO, workflow_id: await workflow(w, sara) });
    await token(m.id, ana, { stand_in_id: ben });
    await token(m.id, ben, { stands_in_for: ana, expires_at: STILL_VALID });
    await w.value(m.id, "2026-08-01", 1, ana); await w.value(m.id, "2026-09-01", 1, ana);
    await db().from("away").insert({ user_id: ana, starts: "2026-11-01", ends: "2026-11-10" });
    const bens = await waitingForYou(w.actor(ben, "member"), NOW);
    expect(bens.rows).toHaveLength(1);
    expect(bens.rows[0]).toMatchObject({ kind: "values", standingInFor: expect.stringContaining("member"), overdue: true });
    // Ana is back before November's Due Date: October's item is not hers while it is Ben's, November's is hers.
    const anas = await waitingForYou(w.actor(ana, "member"), NOW);
    expect(anas.rows.map((r) => r.title)).toEqual([]);
    // A Stand-in who does not see the Metric gets nothing about it.
    await db().from("tokens").delete().eq("metric_id", m.id).eq("submitter_id", ben);
    expect((await waitingForYou(w.actor(ben, "member"), NOW)).rows).toEqual([]);
  });

  it("gives a Guest only what is theirs, refuses a Feed Key, ", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest");
    const m = await w.metric(sara, { name: "Cost", created_at: LONG_AGO });
    await share(w, m.id, gus);
    const task = await action(w, { metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: gus, kind: "question", question: "Is this right?" });
    expect((await waitingForYou(w.actor(gus, "guest"), NOW)).rows.map((r) => r.path)).toEqual([`/actions/${task}`]);
    await expect(waitingForYou({ ...w.actor(sara), feed: true } as never, NOW)).rejects.toBeInstanceOf(Forbidden);
    // A person who lost access is refused by the membership check in currentActor, not here: no case for it.
  });

  it("names whom a Guest stands in for \"a colleague\"", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ana = await w.person("member"); const gus = await w.person("guest");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO, workflow_id: await workflow(w, sara) });
    await token(m.id, ana, { stand_in_id: gus });
    await token(m.id, gus, { stands_in_for: ana, expires_at: STILL_VALID });
    await w.value(m.id, "2026-08-01", 1, ana); await w.value(m.id, "2026-09-01", 1, ana);
    await db().from("away").insert({ user_id: ana, starts: "2026-11-01", ends: "2026-11-10" });
    const rows = (await waitingForYou(w.actor(gus, "guest"), NOW)).rows;
    expect(rows.map((r) => r.standingInFor)).toEqual(["a colleague"]);
  });
});
