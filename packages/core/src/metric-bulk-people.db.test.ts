// Changing who owns, submits and sees many Metrics at once (spec 0138) against the real database: the single operations'
// refusals, one message instead of one per Metric, and an Undo that leaves nobody with more than before.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { registerHierarchyLead, unregisterHierarchyLead } from "./hierarchy-lead-hook";
import { handOverMetric } from "./metric-owner";
import { addSubmitters, removeSubmitters } from "./metrics";
import { applyChange, previewChange, redoChange, undoChange } from "./metric-bulk";
import { shareRoleOf } from "./sharing";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64"); });
afterEach(async () => {
  unregisterHierarchyLead();
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member", { email: "ben@people.test" }); const mo = await w.person("member");
  const a = (await w.metric(sara)).id; const b = (await w.metric(sara)).id; const hidden = (await w.metric(ben)).id;
  const submits = async (metric: number, person: string) => Boolean((await db().from("tokens").select("code").eq("metric_id", metric).eq("submitter_id", person)).data?.length);
  const ownerOf = async (metric: number) => (await db().from("metrics").select("owner_id").eq("id", metric).single()).data!.owner_id as string;
  const roleOf = (metric: number, person: string) => shareRoleOf(w.id, "metric", metric, { person, group: null });
  const sent = async (person: string) => (await db().from("deliveries").select("id, kind").eq("workspace_id", w.id).eq("recipient_id", person)).data ?? [];
  return { w, sara, ben, mo, a, b, hidden, as: w.actor(sara, "owner"), asMo: w.actor(mo, "member"), submits, ownerOf, roleOf, sent };
}

describe("changing who owns, submits and sees many Metrics", () => {
  it("adds a Submitter without asking, and undoes and redoes", async () => {
    const t = await team();
    const input = { mode: "add", person: t.ben };
    const done = await applyChange(t.as, "submitters", [t.a, t.b], input);
    expect(done).toMatchObject({ changed: 2, skipped: [] });
    expect(await t.sent(t.ben)).toEqual([]);
    expect((await previewChange(t.as, "submitters", [t.a], input))[0].outcome).toBe("already");
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 2 });
    expect(await t.submits(t.a, t.ben)).toBe(false);
    expect(await redoChange(t.as, done.batch)).toMatchObject({ changed: 2 });
    expect(await t.submits(t.b, t.ben)).toBe(true);
    expect(await applyChange(t.as, "submitters", [t.a, t.b], { mode: "remove", person: t.ben })).toMatchObject({ changed: 2 });
    expect(await t.submits(t.a, t.ben)).toBe(false);
  });

  it("with Ask them now asks for the ended period on a Workflow, and not whose own spreadsheet fills it", async () => {
    const t = await team();
    const config = { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] };
    const flow = (await db().from("workflows").insert({ workspace_id: t.w.id, name: "Ask", owner_id: t.sara, config }).select("id").single()).data!.id as number;
    await db().from("metrics").update({ workflow_id: flow }).eq("id", t.a);
    const source = await db().from("spreadsheet_sources").insert({ workspace_id: t.w.id, person_id: t.ben, name: "x" }).select("id").single();
    await db().from("spreadsheet_places").insert({ id: crypto.randomUUID(), source_id: source.data!.id, workspace_id: t.w.id, metric_id: t.b, shape: "single", detail: "{}" }).throwOnError();
    await applyChange(t.as, "submitters", [t.a, t.b], { mode: "add", person: t.ben, askNow: true });
    const prompts = (await db().from("prompts").select("metric_id, period_start").eq("workspace_id", t.w.id)).data!;
    expect(prompts.map((p) => p.metric_id)).toEqual([t.a]);
    const states = (await db().from("period_states").select("period_start, done_steps").eq("metric_id", t.a)).data!;
    expect(states.map((s) => s.period_start)).toEqual([prompts[0].period_start]);
  });

  it("asks once for all of them with Ask them now", async () => {
    const t = await team();
    expect(await applyChange(t.as, "submitters", [t.a, t.b], { mode: "add", person: t.ben, askNow: true })).toMatchObject({ changed: 2 });
    // One message names both figures: at most one per way, not one per Metric.
    const rows = await t.sent(t.ben);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.id)).size).toBe(1);
  });

  it("refuses a person who may not, and says nothing of unseen Metrics", async () => {
    const t = await team();
    for (const [kind, input] of [["owner", { to: t.mo }], ["submitters", { mode: "add", person: t.mo }], ["access", { mode: "add", person: t.ben, role: "viewer" }]] as const) {
      const rows = await previewChange(t.asMo, kind, [t.a], input);
      expect(rows[0]).toMatchObject({ outcome: "cannot", name: null });
      expect(await applyChange(t.asMo, kind, [t.a], input)).toMatchObject({ changed: 0, batch: null });
    }
    expect((await previewChange(t.as, "owner", [t.hidden], { to: t.mo }))[0].name).toBeNull();
  });

  it("adds and removes access without lowering it, and undo gives back what was", async () => {
    const t = await team();
    await applyChange(t.as, "access", [t.a], { mode: "add", person: t.mo, role: "editor" });
    const done = await applyChange(t.as, "access", [t.a, t.b], { mode: "add", person: t.mo, role: "viewer" });
    expect(done).toMatchObject({ changed: 1, already: 1 });
    expect([await t.roleOf(t.a, t.mo), await t.roleOf(t.b, t.mo)]).toEqual(["editor", "viewer"]);
    await undoChange(t.as, done.batch);
    expect([await t.roleOf(t.a, t.mo), await t.roleOf(t.b, t.mo)]).toEqual(["editor", null]);
    const removed = await applyChange(t.as, "access", [t.a, t.b], { mode: "remove", person: t.mo });
    expect(removed).toMatchObject({ changed: 1, already: 1 });
    await undoChange(t.as, removed.batch);
    expect(await t.roleOf(t.a, t.mo)).toBe("editor");
  });

  it("hands over with one message, and undo leaves no Editor Share behind", async () => {
    const t = await team();
    const done = await applyChange(t.as, "owner", [t.a, t.b], { to: t.ben });
    expect(done).toMatchObject({ changed: 2, skipped: [] });
    expect(await t.ownerOf(t.a)).toBe(t.ben);
    expect(await t.sent(t.ben)).toHaveLength(1);
    // Sara gave them away as their owner; an Owner of the Workspace may take them back.
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 2 });
    expect([await t.ownerOf(t.a), await t.ownerOf(t.b)]).toEqual([t.sara, t.sara]);
    expect(await t.roleOf(t.a, t.ben)).toBeNull();
    expect(await t.sent(t.ben)).toHaveLength(1);
  });

  it("refuses a hand-over when the owner is not the one that was checked", async () => {
    const t = await team();
    await expect(handOverMetric(t.as, t.a, t.ben, { expectFrom: t.ben })).rejects.toThrow(/changed hands/);
    expect(await t.ownerOf(t.a)).toBe(t.sara);
  });

  it("tells the owner once when Ask them now reaches nobody, and leaves added up numbers to the schedule", async () => {
    const t = await team();
    const nobody = await t.w.person("member");
    const notices = async () => (await t.sent(t.sara)).filter((d) => d.kind === "notice");
    registerHierarchyLead({ sentence: async () => null, below: async () => ({ complete: false }) });
    const done = await applyChange(t.as, "submitters", [t.a, t.b], { mode: "add", person: t.ben, askNow: true });
    expect(done.note).toMatch(/^2 added up numbers/);
    expect(await t.sent(t.ben)).toEqual([]);
    unregisterHierarchyLead();
    // A Metric that takes values from programs only reaches no person.
    for (const m of [t.a, t.b]) await t.w.patchMetric(m, { sources: ["api"] });
    expect(await applyChange(t.as, "submitters", [t.a, t.b], { mode: "add", person: nobody, askNow: true })).toMatchObject({ changed: 2 });
    expect(await notices()).toHaveLength(1);
  });

  it("marks the Metrics a new owner does not see yet", async () => {
    const t = await team();
    await applyChange(t.as, "access", [t.a], { mode: "add", person: t.mo, role: "viewer" });
    const rows = await previewChange(t.as, "owner", [t.a, t.b], { to: t.mo });
    expect(rows.map((r) => "unseen" in r)).toEqual([false, true]);
  });

  it("undoes only the Submitter the batch itself added", async () => {
    const t = await team();
    const done = await applyChange(t.as, "submitters", [t.a], { mode: "add", person: t.ben });
    await removeSubmitters(t.as, t.a, [t.ben]);
    await addSubmitters(t.as, t.a, [t.ben], { recordCreated: async () => {}, promptSubmitter: async () => false });
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 0 });
    expect(await t.submits(t.a, t.ben)).toBe(true);
  });
});
