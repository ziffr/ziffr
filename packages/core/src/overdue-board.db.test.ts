// The Overdue board against the database (spec 0126; GLOSSARY: Overdue board): a person sees only Metrics they may see and only people they may see; a Metric without a Workflow is not on it;
// the day is the Workspace's; "Ask again" is for the owner and Admins; the carriers never take the widget into a View Link or Snapshot.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { askAgain, overdueBoard } from "./overdue-board";
import { namesPeople } from "./rating-widget-kinds";
import { readsAllSeen } from "./what-changed-rank";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const NOW = new Date("2026-11-19T12:00:00Z");
const LONG_AGO = "2026-01-01T00:00:00Z";
const FLOW = { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 2 }, { type: "publish", lock: false }] };

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const eve = await w.person("member");
  const guest = await w.person("guest");
  const { data: flow } = await db().from("workflows").insert({ owner_id: sara, name: "Close", config: FLOW, workspace_id: w.id }).select("id").single();
  const ask = async (m: { id: number }, who: string) => { await db().from("tokens").insert({ code: `tk-ob-${m.id}-${who.slice(0, 6)}`, metric_id: m.id, submitter_id: who, created_at: LONG_AGO }); };
  const shown = await w.metric(sara, { name: "Revenue", period: "month", created_at: LONG_AGO });
  const secret = await w.metric(sara, { name: "Secret churn", period: "month", created_at: LONG_AGO });
  const loose = await w.metric(sara, { name: "No workflow", period: "month", created_at: LONG_AGO });
  for (const m of [shown, secret]) await db().from("metrics").update({ workflow_id: flow!.id }).eq("id", m.id);
  for (const m of [shown, loose]) await ask(m, ben);
  await ask(secret, eve);
  await ask(shown, eve);
  await w.share(shown.id, ben); await w.share(loose.id, ben); await w.share(shown.id, guest);
  return { w, owner: w.actor(sara), ben: w.actor(ben, "member"), guest: w.actor(guest, "guest"), shown, secret, loose, sara, benId: ben, eveId: eve };
}

describe("overdueBoard", () => {
  it("lists a late value of a Metric with a Workflow, and nothing of a Metric the person may not see", async () => {
    const t = await setup();
    const mine = await overdueBoard(t.ben, { metricSource: "all" }, NOW);
    expect(mine.overdue.map((r) => r.name)).toEqual(["Revenue"]);
    expect(mine.overdue[0]!.days).toBeGreaterThan(0);
    expect(JSON.stringify(mine)).not.toContain("Secret");
    expect(JSON.stringify(await overdueBoard(t.ben, { metricIds: [t.secret.id] }, NOW))).not.toContain("Secret");
    const owners = await overdueBoard(t.owner, { metricSource: "all" }, NOW);
    expect(owners.overdue.map((r) => r.name).sort()).toEqual(["Revenue", "Secret churn"]);
  });
  it("leaves out a Metric without a Workflow", async () => {
    const t = await setup();
    const all = await overdueBoard(t.owner, { metricSource: "all" }, NOW);
    expect(all.overdue.map((r) => r.name)).not.toContain("No workflow");
  });
  it("names people only as the viewer may see them: a Guest sees nobody else and cannot ask", async () => {
    const t = await setup();
    const g = await overdueBoard(t.guest, { metricSource: "all" }, NOW);
    expect(g.overdue).toHaveLength(1);
    expect(g.overdue[0]!.owner).toBeNull();
    expect(g.overdue[0]!.owedBy).toEqual([]);
    expect(g.overdue[0]!.canAsk).toBe(false);
    const o = await overdueBoard(t.owner, { metricSource: "all" }, NOW);
    expect(o.overdue.find((r) => r.name === "Revenue")!.owedBy).toHaveLength(2);
    expect(o.overdue.find((r) => r.name === "Revenue")!.canAsk).toBe(true);
    expect((await overdueBoard(t.ben, { metricSource: "all" }, NOW)).overdue[0]!.canAsk).toBe(false);
  });
  it("takes the day from the Workspace, west of UTC at the day boundary", async () => {
    const t = await setup();
    await db().from("workspaces").update({ time_zone: "America/Los_Angeles" }).eq("id", t.w.id);
    const justAfterUtcMidnight = new Date("2026-11-19T03:00:00Z");
    const la = await overdueBoard(t.owner, { metricSource: "all" }, justAfterUtcMidnight);
    expect(la.today).toBe("2026-11-18");
    await db().from("workspaces").update({ time_zone: "UTC" }).eq("id", t.w.id);
    const utc = await overdueBoard(t.owner, { metricSource: "all" }, justAfterUtcMidnight);
    expect(utc.today).toBe("2026-11-19");
    const a = la.overdue.find((r) => r.name === "Revenue")!;
    const b = utc.overdue.find((r) => r.name === "Revenue")!;
    expect(b.days - a.days).toBe(1);
  });
  it("refuses too many ids", async () => {
    const t = await setup();
    await expect(overdueBoard(t.owner, { metricIds: Array.from({ length: 61 }, (_, i) => i + 1) }, NOW)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("askAgain", () => {
  it("is for the Metric's owner or an Admin, and for a Metric the person sees", async () => {
    const t = await setup();
    const start = (await overdueBoard(t.owner, { metricSource: "all" }, NOW)).overdue.find((r) => r.name === "Revenue")!.start;
    await expect(askAgain(t.ben, { metricId: t.shown.id, start }, NOW)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAgain(t.guest, { metricId: t.shown.id, start }, NOW)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAgain(t.ben, { metricId: t.secret.id, start }, NOW)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAgain(t.owner, { metricId: t.shown.id, start: "not a day" }, NOW)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAgain(t.owner, { metricId: t.loose.id, start }, NOW)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("askAgain rest", () => {
  it("sends nobody a second reminder while a claim holds, and sends nothing when the claim cannot be made", async () => {
    const t = await setup();
    const start = (await overdueBoard(t.owner, { metricSource: "all" }, NOW)).overdue.find((r) => r.name === "Revenue")!.start;
    // Both people owing it were just asked (the claim a first press leaves): a press now asks nobody.
    for (const who of [t.benId, t.eveId]) await db().from("ask_again_claims").insert({ workspace_id: t.w.id, metric_id: t.shown.id, submitter_id: who });
    const [a, b] = await Promise.all([askAgain(t.owner, { metricId: t.shown.id, start }, NOW), askAgain(t.owner, { metricId: t.shown.id, start }, NOW)]);
    expect(a.asked + b.asked).toBe(0);
    const { data: sent } = await db().from("prompts").select("id").eq("metric_id", t.shown.id);
    expect(sent ?? []).toHaveLength(0);
  });
  it("never asks again for a value not yet due", async () => {
    const t = await setup();
    // A Metric that began in the middle of last month: its only missing value is October's, due three working days after it ends.
    const NOW_SOON = new Date("2026-11-02T12:00:00Z");
    const fresh = await t.w.metric(t.sara, { name: "Fresh", period: "month", created_at: "2026-10-15T00:00:00Z" });
    const { data: flow } = await db().from("workflows").select("id").eq("workspace_id", t.w.id).limit(1).single();
    await db().from("metrics").update({ workflow_id: flow!.id }).eq("id", fresh.id);
    await db().from("tokens").insert({ code: `tk-ob-fresh`, metric_id: fresh.id, submitter_id: t.benId, created_at: "2026-10-15T00:00:00Z" });
    const row = (await overdueBoard(t.owner, { metricIds: [fresh.id] }, NOW_SOON)).soon.find((r) => r.metricId === fresh.id);
    expect(row, "a row in the soon group").toBeDefined();
    expect(row!.canAsk).toBe(false);
    await expect(Promise.resolve(askAgain(t.owner, { metricId: fresh.id, start: row!.start }, NOW_SOON))).resolves.toEqual({ asked: 0 });
    const { data: sent } = await db().from("prompts").select("id").eq("metric_id", fresh.id);
    expect(sent ?? []).toHaveLength(0);
  });
  it("rests a person across Metrics", async () => {
    const t = await setup();
    const row = (await overdueBoard(t.owner, { metricSource: "all" }, NOW)).overdue.find((r) => r.name === "Revenue")!;
    const first = await askAgain(t.owner, { metricId: t.shown.id, start: row.start }, NOW);
    expect(first.asked).toBeGreaterThan(0);
    // The per-Metric claim is cleared, so only the rest per person can stop a second press.
    await db().from("ask_again_claims").delete().eq("metric_id", t.shown.id);
    expect((await askAgain(t.owner, { metricId: t.shown.id, start: row.start }, NOW)).asked).toBe(0);
  });
  it("is not rested by a Prompt the same person got in another Workspace", async () => {
    const t = await setup();
    const other = await workspace();
    cleanups.push(other.cleanup);
    const oMetric = await other.metric(await other.person("owner"), { name: "Elsewhere", period: "month", created_at: LONG_AGO });
    await db().from("prompts").insert({ metric_id: oMetric.id, submitter_id: t.benId, source: "email", text: "x", period_start: "2026-10-01", sent_at: NOW.toISOString() });
    const row = (await overdueBoard(t.owner, { metricSource: "all" }, NOW)).overdue.find((r) => r.name === "Revenue")!;
    expect((await askAgain(t.owner, { metricId: t.shown.id, start: row.start }, NOW)).asked).toBeGreaterThan(0);
  });
  it("fails closed when the claim cannot be made", async () => {
    const t = await setup();
    const start = (await overdueBoard(t.owner, { metricSource: "all" }, NOW)).overdue.find((r) => r.name === "Revenue")!.start;
    const spy = vi.spyOn(db(), "rpc").mockResolvedValue({ data: null, error: { message: "down" } } as never);
    try { await expect(askAgain(t.owner, { metricId: t.shown.id, start }, NOW)).rejects.toThrow(); } finally { spy.mockRestore(); }
    const { data: sent } = await db().from("prompts").select("id").eq("metric_id", t.shown.id);
    expect(sent ?? []).toHaveLength(0);
  });
});

describe("carriers", () => {
  it("never carries the board into a View Link or a Snapshot", () => {
    expect(namesPeople("overdue-board")).toBe(true);
    expect(readsAllSeen("overdue-board", { metricSource: "all" })).toBe(true);
    expect(readsAllSeen("overdue-board", {})).toBe(false);
  });
});
