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
const token = (metricId: number, submitter: string) => db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: metricId, submitter_id: submitter, created_at: LONG_AGO });

describe("the marks of the Metrics list", () => {
  it("marks a late number only for the person who is asked for it", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", created_at: LONG_AGO });
    await w.share(m.id, ben); await w.share(m.id, ann);
    await token(m.id, ben);
    expect((await metricListMarks(w.actor(ben, "member"), NOW)).get(m.id)).toEqual({ due: { date: "2026-11-02", late: true }, openActions: 0 });
    // Neither a colleague who sees the Metric nor its owner is told of Ben's duty.
    expect((await metricListMarks(w.actor(ann, "member"), NOW)).get(m.id)).toBeUndefined();
    expect((await metricListMarks(w.actor(sara), NOW)).get(m.id)).toBeUndefined();
  });

  it("counts only open Actions the person may read, on Metrics they see", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara, { name: "Payroll", created_at: LONG_AGO });
    const hidden = await w.metric(sara, { name: "Secret", created_at: LONG_AGO });
    await w.share(m.id, ben); await w.share(m.id, ann);
    const { data: g } = await db().from("groups").insert({ workspace_id: w.id, name: "HR" }).select("id").single();
    const base = { period_start: "2026-10-01", asker_id: sara, assignee_id: sara };
    await w.action({ ...base, metric_id: m.id, kind: "question" });
    await w.action({ ...base, metric_id: m.id, kind: "task" });
    await w.action({ ...base, metric_id: m.id, kind: "task", status: "closed" });
    // Kept to a Group Ben and Ann are not in: in no count of theirs.
    await w.action({ ...base, metric_id: m.id, kind: "question", read_group_id: g!.id });
    await w.action({ ...base, metric_id: hidden.id, kind: "question" });
    const forBen = await metricListMarks(w.actor(ben, "member"), NOW);
    expect(forBen.get(m.id)).toEqual({ due: null, openActions: 2 });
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

  it("gives a key nothing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    expect((await metricListMarks({ ...w.actor(sara), key: { id: "k", scopes: ["metrics:read"] } } as never, NOW)).size).toBe(0);
  });
});
