// The marks of the Metrics list against the real database (spec 0080, ticket #1675): the Late chip comes only from the
// person's own Schedule, and the count of open actions holds only what they may read about a Metric they see.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { metricListMarks } from "./metric-list-marks";
import { scheduleAroundToday } from "./schedule-now";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

// Thursday 19 November 2026, noon in UTC; the October number of a monthly Metric was due on 2 November.
const NOW = new Date("2026-11-19T12:00:00Z");
const LONG_AGO = "2026-01-01T00:00:00Z";
const named = (id: string, name: string) => db().from("profiles").update({ name }).eq("id", id);
const token = (metricId: number, submitter: string) => db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: metricId, submitter_id: submitter, created_at: LONG_AGO });

describe("the marks of the Metrics list", () => {
  it("marks a late number only for the person who is asked for it", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    await named(ben, "Ben Ortiz");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    await w.share(m.id, ben); await w.share(m.id, ann);
    await token(m.id, ben);
    expect((await metricListMarks(w.actor(ben, "member"), NOW)).get(m.id)).toEqual({ due: { date: "2026-11-02", late: true }, othersDue: null, asks: null, openActions: 0 });
    // A colleague who sees the Metric is not told of Ben's duty; its owner is told only that it is late, as "othersDue" (#1764).
    expect((await metricListMarks(w.actor(ann, "member"), NOW)).get(m.id)).toBeUndefined();
    expect((await metricListMarks(w.actor(sara), NOW)).get(m.id)).toEqual({ due: null, othersDue: { date: "2026-11-02", late: true, who: "Ben", more: 0 }, asks: null, openActions: 0 });
  });

  it("counts only open Actions the person may read, on Metrics they see", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    await named(sara, "Sara Lind");
    const m = await w.metric(sara, { name: "Payroll", created_at: LONG_AGO });
    const hidden = await w.metric(sara, { name: "Secret", created_at: LONG_AGO });
    await w.share(m.id, ben); await w.share(m.id, ann);
    const { data: g } = await db().from("groups").insert({ workspace_id: w.id, name: "HR" }).select("id").single();
    const base = { period_start: "2026-10-01", asker_id: sara, assignee_id: sara };
    await w.action({ ...base, metric_id: m.id, kind: "question" });
    await w.action({ ...base, metric_id: m.id, kind: "task" });
    // Sara asks Ben something.
    await w.action({ ...base, metric_id: m.id, kind: "question", assignee_id: ben });
    await w.action({ ...base, metric_id: m.id, kind: "task", status: "closed" });
    // Kept to a Group Ben and Ann are not in: in no count of theirs.
    await w.action({ ...base, metric_id: m.id, kind: "question", read_group_id: g!.id });
    await w.action({ ...base, metric_id: hidden.id, kind: "question" });
    const forBen = await metricListMarks(w.actor(ben, "member"), NOW);
    expect(forBen.get(m.id)).toEqual({ due: null, othersDue: null, asks: { who: "Sara", more: 0 }, openActions: 2 });
    // A Metric Ben does not see has no entry, though Actions exist on it.
    expect(forBen.has(hidden.id)).toBe(false);
  });

  it("marks the same with the request's one shared Schedule as with its own read", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    await w.share(m.id, ben);
    await token(m.id, ben);
    const actor = w.actor(ben, "member");
    let reads = 0;
    const shared = () => { reads += 1; return scheduleAroundToday(actor, NOW); };
    const own = await metricListMarks(actor, NOW);
    const viaShared = await metricListMarks(actor, NOW, shared);
    expect([...viaShared]).toEqual([...own]);
    expect(reads).toBe(1);
  });

  it("tells only a Metric's owner and Owners and Admins who is late with a value, by first name and never by id", async () => {
    const w = await ws(); const sara = await w.person("owner"); const lead = await w.person("member"); const adm = await w.person("admin");
    const ben = await w.person("member"); const ann = await w.person("member"); const guest = await w.person("guest");
    await named(ben, "Ben Ortiz");
    const m = await w.metric(lead, { name: "Revenue", created_at: LONG_AGO });
    const other = await w.metric(ben, { name: "Churn", created_at: LONG_AGO });
    for (const p of [ben, ann, guest, adm, sara]) await w.share(m.id, p);
    await w.share(other.id, ann);
    await token(m.id, ben); await token(other.id, ben);
    const late = { date: "2026-11-02", late: true };
    const benLate = { ...late, who: "Ben", more: 0 };
    // The Metric's owner, an Admin and the Workspace Owner are told it is late; the chip holds no id.
    for (const [p, role] of [[lead, "member"], [adm, "admin"], [sara, "owner"]] as const) {
      const mark = (await metricListMarks(w.actor(p, role), NOW)).get(m.id);
      expect(mark?.othersDue).toEqual(benLate);
      expect(mark?.due).toBeNull();
      expect(JSON.stringify(mark)).not.toContain(ben);
    }
    // An Owner who does not see the Metric (not shared with them) is told nothing of it.
    const unseen = await w.metric(ben, { name: "Hidden", created_at: LONG_AGO }); await token(unseen.id, ann);
    expect((await metricListMarks(w.actor(sara), NOW)).get(unseen.id)).toBeUndefined();
    // A Member who is not the Metric's owner, even with the Metric shared, is not told; nor is a Guest.
    expect((await metricListMarks(w.actor(ann, "member"), NOW)).get(m.id)).toBeUndefined();
    expect((await metricListMarks(w.actor(guest, "guest"), NOW)).get(m.id)).toBeUndefined();
    // The lead owns Revenue only: Ben's duty on Churn, which they own not, is not shown to them.
    expect((await metricListMarks(w.actor(lead, "member"), NOW)).get(other.id)).toBeUndefined();
    // Ben is asked for it himself: the chip is his own, and not "asked of someone else".
    const own = (await metricListMarks(w.actor(ben, "member"), NOW)).get(m.id);
    expect(own?.due).toEqual(late);
    expect(own?.othersDue).toBeNull();
  });

  it("counts the others who owe it, and names a colleague who asks only from Actions the person may read", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const cleo = await w.person("member"); const guest = await w.person("guest");
    await named(ben, "Ben Ortiz"); await named(ann, "Ann Fox"); await named(cleo, "Cleo May"); await named(sara, "Sara Lind");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    for (const p of [ben, ann, cleo, guest]) await w.share(m.id, p);
    await token(m.id, ben); await token(m.id, ann); await token(m.id, cleo);
    expect((await metricListMarks(w.actor(sara), NOW)).get(m.id)?.othersDue).toEqual({ date: "2026-11-02", late: true, who: "Ann", more: 2 });
    const ask = { metric_id: m.id, period_start: "2026-10-01", kind: "question" as const };
    await w.action({ ...ask, asker_id: ben, assignee_id: ann });
    await w.action({ ...ask, asker_id: cleo, assignee_id: ann });
    // Not for Ann: asked of somebody else, answered, or made by Ziffr itself.
    await w.action({ ...ask, asker_id: ben, assignee_id: sara });
    await w.action({ ...ask, asker_id: sara, assignee_id: ann, status: "answered" });
    await w.action({ ...ask, asker_id: sara, assignee_id: ann, purpose: "escalation" });
    const forAnn = (await metricListMarks(w.actor(ann, "member"), NOW)).get(m.id)!;
    expect(forAnn.asks).toEqual({ who: "Ben", more: 1 });
    expect(forAnn.openActions).toBe(3);
    expect(forAnn.othersDue).toBeNull();
    expect(JSON.stringify(forAnn)).not.toContain(ben);
    // A Guest is named nobody, neither as asked nor as asking.
    await w.action({ ...ask, asker_id: ben, assignee_id: guest });
    const forGuest = (await metricListMarks(w.actor(guest, "guest"), NOW)).get(m.id);
    expect(forGuest?.asks ?? null).toBeNull();
    expect(forGuest?.othersDue ?? null).toBeNull();
    // A Metric that is not seen gives no asker.
    const hidden = await w.metric(sara, { name: "Secret", created_at: LONG_AGO });
    await w.action({ ...ask, metric_id: hidden.id, asker_id: sara, assignee_id: ben });
    expect((await metricListMarks(w.actor(ben, "member"), NOW)).has(hidden.id)).toBe(false);
  });

  it("does not tell of a value that is in, a person who left, or an archived Metric", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const gone = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    await token(m.id, gone);
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", gone);
    expect((await metricListMarks(w.actor(sara), NOW)).get(m.id)).toBeUndefined();
    await token(m.id, ben);
    await w.value(m.id, "2026-10-01", 1, ben);
    expect((await metricListMarks(w.actor(sara), NOW)).get(m.id)).toBeUndefined();
    const arch = await w.metric(sara, { name: "Old", created_at: LONG_AGO });
    await token(arch.id, ben);
    await db().from("metrics").update({ archived_at: LONG_AGO }).eq("id", arch.id);
    expect((await metricListMarks(w.actor(sara), NOW)).get(arch.id)).toBeUndefined();
  });

  it("tells of every Metric of the list in one read, whoever owes them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const ms = [];
    for (const n of ["A", "B", "C"]) { const m = await w.metric(sara, { name: n, created_at: LONG_AGO }); await token(m.id, ben); await token(m.id, ann); ms.push(m); }
    const marks = await metricListMarks(w.actor(sara), NOW);
    expect(ms.every((m) => marks.get(m.id)?.othersDue?.late === true)).toBe(true);
  });

  it("gives a key nothing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    expect((await metricListMarks({ ...w.actor(sara), key: { id: "k", scopes: ["metrics:read"] } } as never, NOW)).size).toBe(0);
  });
});
