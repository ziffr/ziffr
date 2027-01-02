// Putting a Metric on a rhythm from the Schedule: who is offered it, which Workflow it takes, and who is refused.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { putOnRhythm, rhythmChoices } from "./schedule-rhythm";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

const NOW = new Date("2027-01-02T12:00:00Z"); // a Saturday
const flowsOf = async (id: string) => (await db().from("workflows").select("id, config").eq("workspace_id", id)).data ?? [];
const workflowOf = async (metricId: number) => (await db().from("metrics").select("workflow_id").eq("id", metricId).single()).data!.workflow_id as number | null;
const submittersOf = async (metricId: number) => ((await db().from("tokens").select("submitter_id").eq("metric_id", metricId)).data ?? []).map((t) => t.submitter_id);

describe("the Metrics the Schedule offers a rhythm for", () => {
  it("lists the actor's own without a Workflow, says who sends them and which come in on their own", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const a = await w.metric(sara, { name: "New customers" });
    const b = await w.metric(sara, { name: "Leads", period: "week" });
    await w.metric(sara, { name: "Revenue", connect_way: "spreadsheet" });
    await w.metric(ben, { name: "Not mine" });
    await w.token(b.id, ben);
    const got = (await rhythmChoices(w.actor(sara), NOW))!;
    expect(got.total).toBe(3);
    expect(got.rows.map((r) => [r.name, r.fed?.kind ?? null, r.sends.length])).toEqual([["New customers", null, 0], ["Leads", null, 1], ["Revenue", "spreadsheet", 0]]);
    expect(got.next).toMatchObject({ name: "New customers", day: "2027-01-04", hour: 8, workflowId: null });
    expect(a.id).toBeTruthy();
  });
  it("offers nothing to a Guest or an Access Key", async () => {
    const w = await ws(); await w.person("owner"); const gus = await w.person("guest"); const sara = await w.person("member");
    const m = await w.metric(sara);
    expect(await rhythmChoices(w.actor(gus, "guest"), NOW)).toBeNull();
    await expect(putOnRhythm(w.actor(gus, "guest"), m.id)).rejects.toEqual(expect.any(Forbidden));
    expect(await rhythmChoices({ ...w.actor(sara, "member"), key: { id: 1 } as never }, NOW)).toBeNull();
  });
});

describe("putting a Metric on a rhythm", () => {
  it("makes one plain ask-only Workflow, reuses it, and adds the owner when nobody submits", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const a = await w.metric(sara, { name: "New customers" });
    const b = await w.metric(sara, { name: "Churn" });
    const first = await putOnRhythm(w.actor(sara), a.id, NOW);
    expect(first).toMatchObject({ day: "2027-01-04", hour: 8 });
    await putOnRhythm(w.actor(sara), b.id, NOW);
    const flows = await flowsOf(w.id);
    expect(flows).toHaveLength(1);
    expect(flows[0].config).toMatchObject({ steps: [{ type: "publish", lock: false }], asking: { hour: null, days: { kind: "weekdays" } } });
    expect([await workflowOf(a.id), await workflowOf(b.id)]).toEqual([first.workflowId, first.workflowId]);
    expect(await submittersOf(a.id)).toEqual([sara]);
    expect((await db().from("prompts").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    await expect(putOnRhythm(w.actor(sara), a.id)).rejects.toThrow(/already/);
  });
  it("does not join a Workflow that has Approvers", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await db().from("workflows").insert({ workspace_id: w.id, name: "Approved", owner_id: sara, config: { dueWorkingDays: 3, steps: [{ type: "approve", userIds: [sara] }] } });
    const m = await w.metric(sara);
    await putOnRhythm(w.actor(sara), m.id, NOW);
    expect(await flowsOf(w.id)).toHaveLength(2);
  });
  it("does not join a colleague's fitting Workflow, but makes one of the actor's own", async () => {
    const w = await ws(); const ann = await w.person("admin"); const sara = await w.person("member");
    await db().from("workflows").insert({ workspace_id: w.id, name: "Ann's", owner_id: ann, config: { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] } });
    const m = await w.metric(sara);
    expect((await rhythmChoices(w.actor(sara, "member"), NOW))!.next!.workflowId).toBeNull();
    const got = await putOnRhythm(w.actor(sara, "member"), m.id, NOW);
    const flow = (await db().from("workflows").select("owner_id").eq("id", got.workflowId).single()).data!;
    expect(flow.owner_id).toBe(sara);
    expect(await flowsOf(w.id)).toHaveLength(2);
    expect(await workflowOf(m.id)).toBe(got.workflowId);
  });
  it("is refused on another's Metric, another Workspace's, a fed one and a made-up id, and leaves nothing behind", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("admin");
    const other = await ws(); const eve = await other.person("owner");
    const m = await w.metric(sara);
    const fed = await w.metric(sara, { connect_way: "system" });
    await expect(putOnRhythm(w.actor(ann, "admin"), m.id)).rejects.toEqual(expect.any(Forbidden));
    await expect(putOnRhythm(other.actor(eve), m.id)).rejects.toEqual(expect.any(Forbidden));
    await expect(putOnRhythm(w.actor(sara), String(m.id))).rejects.toEqual(expect.any(Forbidden));
    await expect(putOnRhythm(w.actor(sara), fed.id)).rejects.toThrow(/come in on their own/);
    expect(await flowsOf(w.id)).toEqual([]);
    expect(await workflowOf(m.id)).toBeNull();
  });
});
