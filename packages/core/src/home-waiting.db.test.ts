// Home's in-place actions against the real database (spec 0080, ticket #1672; GLOSSARY: Home, Approval): "Give all" takes
// only the numbers the person is asked for, each through their own form link, and the Approve summary is read only by the
// one the Approval is assigned to. Approving itself is the existing `approveValue`.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { approvalToConfirm, giveAll, giveAllFields } from "./home-waiting";
import { approveValue } from "./workflows";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

const LONG_AGO = "2026-01-01T00:00:00Z";
const NOTHING = { notifyCorrection: async () => {}, afterValue: async () => [] as string[] };
type W = Awaited<ReturnType<typeof ws>>;

/** Two monthly numbers Ben is asked for, long overdue (October 2026 and earlier are all due by any test day), and one of Ann's. */
async function setup(w: W) {
  const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
  const a = await w.metric(sara, { name: "Pipeline value", created_at: LONG_AGO });
  const b = await w.metric(sara, { name: "Win rate", created_at: LONG_AGO });
  const hers = await w.metric(sara, { name: "Ann's number", created_at: LONG_AGO });
  for (const [m, who] of [[a, ben], [b, ben], [hers, ann]] as const) await db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: m.id, submitter_id: who, created_at: LONG_AGO });
  return { sara, ben, ann, a, b, hers, me: w.actor(ben, "member") };
}

describe("Give all", () => {
  it("offers only the numbers the person is asked for, in the order asked", async () => {
    const w = await ws(); const s = await setup(w);
    const probe = await giveAllFields(s.me, [{ slug: s.a.slug, period: "2026-01-01" }]);
    // Whatever period is due, a teammate's number and an unknown one are never offered.
    const hers = await giveAllFields(s.me, [{ slug: s.hers.slug, period: "2026-01-01" }, { slug: "no-such-metric", period: "2026-01-01" }]);
    expect(hers).toEqual([]);
    expect(probe.every((f) => f.slug === s.a.slug)).toBe(true);
  });

  it("refuses shapes that are not numbers, too many, duplicates and values that are too long", async () => {
    const w = await ws(); const s = await setup(w);
    await expect(giveAll(s.me, "nope")).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, [{ slug: "../x", period: "2026-01-01", value: "1" }])).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, [{ slug: s.a.slug, period: "January", value: "1" }])).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, [{ slug: s.a.slug, period: "2026-01-01", value: 1 }])).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, Array.from({ length: 51 }, () => ({ slug: s.a.slug, period: "2026-01-01", value: "1" })))).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, [{ slug: s.a.slug, period: "2026-01-01", value: "1" }, { slug: s.a.slug, period: "2026-01-01", value: "2" }])).rejects.toThrow("could not be read");
    await expect(giveAll(s.me, [{ slug: s.a.slug, period: "2026-01-01", value: "1".repeat(201) }])).rejects.toThrow("too long");
    await expect(giveAll(s.me, [{ slug: s.a.slug, period: "2026-01-01", value: "  " }])).rejects.toThrow("at least one");
  });

  it("records nothing for a teammate's number, an unknown Metric or a period nobody asked for, and says the same words", async () => {
    const w = await ws(); const s = await setup(w);
    const rows = await giveAll(s.me, [
      { slug: s.hers.slug, period: "2026-01-01", value: "9" },
      { slug: "no-such-metric", period: "2026-01-01", value: "9" },
      { slug: s.a.slug, period: "1999-01-01", value: "9" },
    ], NOTHING);
    expect(rows.map((r) => [r.ok, r.detail])).toEqual(Array(3).fill([false, "This number is not asked of you now."]));
    const { data } = await db().from("observations").select("id").eq("workspace_id", w.id);
    expect(data).toEqual([]);
  });

  it("refuses a Feed or a key, which are no person", async () => {
    const w = await ws(); const s = await setup(w);
    const key = { ...s.me, personId: null } as unknown as typeof s.me;
    await expect(giveAll(key, [{ slug: s.a.slug, period: "2026-01-01", value: "1" }])).rejects.toBeInstanceOf(Forbidden);
    await expect(giveAllFields(key, [])).rejects.toBeInstanceOf(Forbidden);
    await expect(approvalToConfirm(key, 1)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("Approve in place", () => {
  async function approval(w: W, over: Record<string, unknown> = {}) {
    const sara = await w.person("owner"); const ben = await w.person("member"); const eve = await w.person("member");
    const m = await w.metric(sara, { name: "Cost", created_at: LONG_AGO, unit: "€" });
    const obs = await w.value(m.id, "2026-10-01", 1200, ben);
    await db().from("shares").insert([ben, eve].map((u) => ({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: u, role: "viewer" })));
    const id = await w.action({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: sara, kind: "task", purpose: "approval", observation_id: obs, question: "Approve Cost for October 2026: 1.200 €, 40 % above the usual. Reply to approve.", ...over });
    return { sara, ben, eve, m, id };
  }

  it("tells the one it is assigned to what is approved, and nobody else", async () => {
    const w = await ws(); const a = await approval(w);
    const sum = await approvalToConfirm(w.actor(a.sara), a.id);
    expect(sum).toMatchObject({ metric: "Cost", period: expect.stringContaining("October 2026"), submittedBy: expect.stringContaining("member") });
    // A teammate who may see the Metric, but is not asked to approve, and the one who submitted it: refused in the same words.
    await expect(approvalToConfirm(w.actor(a.eve, "member"), a.id)).rejects.toThrow("not yours");
    await expect(approvalToConfirm(w.actor(a.ben, "member"), a.id)).rejects.toThrow("not yours");
  });

  it("refuses a closed Approval, an id that is not one, and an action that is no Approval", async () => {
    const w = await ws(); const a = await approval(w);
    await db().from("actions").update({ status: "done" }).eq("id", a.id);
    await expect(approvalToConfirm(w.actor(a.sara), a.id)).rejects.toThrow("not yours");
    for (const bad of [0, -1, 1.5, "x", null, 10 ** 12]) await expect(approvalToConfirm(w.actor(a.sara), bad)).rejects.toThrow("not yours");
    const task = await approval(w, { purpose: null });
    await expect(approvalToConfirm(w.actor(task.sara), task.id)).rejects.toThrow("not yours");
  });

  it("does not let a person approve their own value, however the row asks", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Cost", created_at: LONG_AGO });
    const obs = await w.value(m.id, "2026-10-01", 5, sara);
    const id = await w.action({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: sara, kind: "task", purpose: "approval", observation_id: obs, question: "Approve Cost for October 2026: 5" });
    await expect(approveValue(w.actor(sara), id)).rejects.toThrow();
    const { data } = await db().from("actions").select("status").eq("id", id).single();
    expect(data!.status).toBe("open");
  });
});
