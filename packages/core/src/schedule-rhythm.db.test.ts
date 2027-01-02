// Putting a Metric on a rhythm from the Schedule: who is offered it, which Workflow it takes, and who is refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { isFedMetric } from "./feed-people";
import { askingStops, nextPromptWays } from "./prompt-preview";
import { createAlert } from "./alerts";
import { addSubmitters, createMetric, metricEffects, type MetricInput } from "./metrics";
import { askingFor, putOnRhythm, rhythmChoices, rhythmPreview, setMetricApproval } from "./schedule-rhythm";
import { rowsOf, workspace } from "./test/db-fixtures";
import { addPeopleAsSubmitters, askJoined, createWithPeople } from "./waiting-submitters";
import { runWorkflows } from "./workflow-engine";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.useRealTimers(); for (const c of cleanups.splice(0)) await c(); });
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
    // No one submits it, so there is no upload page for the actor to be sent to.
    expect(got.rows[2]!.fed).toEqual({ kind: "spreadsheet", mine: false, own: false, reminds: false });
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

describe("\"Ask me every month\" at creation", () => {
  const asked: string[] = [];
  const effects = { recordCreated: async () => undefined, promptSubmitter: async (_: number, person: string) => { asked.push(person); return false as const; } };
  const make = async (w: Awaited<ReturnType<typeof ws>>, who: string, more: Partial<MetricInput>, role: "owner" | "member" = "owner") => {
    asked.length = 0;
    return createMetric(w.actor(who, role), { name: "Deals", submitters: [who], ...more }, effects);
  };

  it("ticked makes the creator's own Workflow, asks now and reuses it for the next one", async () => {
    const w = await ws(); const ann = await w.person("admin"); const sara = await w.person("member");
    await db().from("workflows").insert({ workspace_id: w.id, name: "Ann's", owner_id: ann, config: { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] } });
    const first = await make(w, sara, { askEvery: true }, "member");
    expect(asked).toEqual([sara]);
    const second = await make(w, sara, { name: "Churn", askEvery: true }, "member");
    const id = (await workflowOf(first.id))!;
    expect(await workflowOf(second.id)).toBe(id);
    expect((await db().from("workflows").select("owner_id").eq("id", id).single()).data!.owner_id).toBe(sara);
    expect(await flowsOf(w.id)).toHaveLength(2);
    expect(first.notAsked).toBeUndefined();
  });
  it("unticked or fed asks nobody and makes no Workflow", async () => {
    const w = await ws(); const sara = await w.person("owner");
    for (const more of [{ askEvery: false }, { askEvery: true, connectWay: "spreadsheet" }, { askEvery: false, connectWay: "system" }]) {
      const made = await make(w, sara, { name: `M ${JSON.stringify(more)}`, ...more });
      expect([asked, made.quiet, await workflowOf(made.id)]).toEqual([[], true, null]);
    }
    expect(await flowsOf(w.id)).toEqual([]);
  });
  it("saves the Metric and asks nobody when the Metric cannot be put on a Workflow", async () => {
    const w = await ws(); const ann = await w.person("admin"); const ben = await w.person("member");
    asked.length = 0;
    // Refused for real: the Metric is made for Ben, so Ann may not put it on a Workflow.
    const made = await createMetric(w.actor(ann, "admin"), { name: "Deals", submitters: [ben], askEvery: true }, effects, { ownerId: ben });
    expect(made).toMatchObject({ quiet: true, notAsked: true });
    expect([asked, await workflowOf(made.id), await flowsOf(w.id), await submittersOf(made.id)]).toEqual([[], null, [], [ben]]);
  });
  it("gives way to a Workflow chosen in the form, ticked or not", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const chosen = (await db().from("workflows").insert({ workspace_id: w.id, name: "Chosen", owner_id: sara, config: { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] } }).select("id").single()).data!.id as number;
    for (const [i, more] of [{ workflowId: chosen, askEvery: true }, { workflowId: chosen, askEvery: false }, { settings: { workflowId: chosen }, askEvery: false }].entries()) {
      const made = await make(w, sara, { name: `M${i}`, ...more });
      expect([asked, made.quiet, await workflowOf(made.id)]).toEqual([[sara], undefined, chosen]);
    }
    expect(await flowsOf(w.id)).toHaveLength(1);
  });
  it("asks nobody for a fed Metric even with a Workflow chosen", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const chosen = (await db().from("workflows").insert({ workspace_id: w.id, name: "Chosen", owner_id: sara, config: { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] } }).select("id").single()).data!.id as number;
    for (const [i, more] of [{ askEvery: false, fed: true }, { askEvery: true, connectWay: "system" }, { askEvery: true, connectWay: "spreadsheet" }].entries()) {
      const made = await make(w, sara, { name: `M${i}`, workflowId: chosen, ...more });
      expect([asked, made.quiet, await workflowOf(made.id)]).toEqual([[], true, chosen]);
    }
  });
  it("asks for the period that ended with the save, marks that one, and a run does not ask again", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const made = await createMetric(w.actor(sara), { name: "Deals", submitters: [sara], askEvery: true }, metricEffects);
    await createWithPeople(w.actor(sara), [ben], [], async () => made, metricEffects);
    await addPeopleAsSubmitters(w.actor(sara), made.id, [{ personId: ben }]);
    const periods = async () => (await rowsOf("prompts", { metric_id: made.id })).map((p) => p.period_start);
    const states = (await db().from("period_states").select("state, period_start").eq("metric_id", made.id)).data!;
    expect(states).toMatchObject([{ state: "asked" }]);
    expect(await periods()).toEqual([states[0].period_start, states[0].period_start]);
    await runWorkflows(w.id, new Date().toISOString().slice(0, 10), sara);
    expect(await periods()).toHaveLength(2);
  });
  it("asks someone who waited once the Metric has a Workflow, whatever the box said", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); await w.token(m.id, ben);
    const rows = [{ metric_id: m.id, person_id: ben, added_by: sara, do_not_ask: true }];
    await askJoined(rows, ben);
    expect(await rowsOf("prompts", { metric_id: m.id })).toEqual([]);
    await putOnRhythm(w.actor(sara), m.id, NOW);
    await askJoined(rows, ben);
    const [asked] = await rowsOf("prompts", { metric_id: m.id });
    const states = (await db().from("period_states").select("period_start").eq("metric_id", m.id)).data!;
    expect(states).toEqual([{ period_start: asked.period_start }]);
  });
  it("unticked sends no request to people added by email either, and makes no Workflow", async () => {
    const w = await ws(); const sara = await w.person("owner");
    asked.length = 0;
    const made = await createWithPeople(w.actor(sara), [sara], [{ name: "Nia", email: `nia-${w.id}@example.test` }],
      (submitters) => createMetric(w.actor(sara), { name: "Deals", submitters, askEvery: false }, effects), effects, async () => ({ messageId: "test" }));
    expect(made.peopleLeftOut).toBeUndefined();
    expect(await submittersOf(made.id)).toHaveLength(2);
    expect([asked, await workflowOf(made.id), await flowsOf(w.id)]).toEqual([[], null, []]);
    expect((await db().from("prompts").select("id").eq("workspace_id", w.id)).data).toEqual([]);
  });
  it("left out by a program changes nothing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const made = await make(w, sara, {});
    expect([asked, await workflowOf(made.id)]).toEqual([[sara], null]);
  });
  it("previews the next request for a later period than the one asked with the save", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const got = (await rhythmPreview(w.actor(sara), NOW))!;
    expect(got.month).toMatchObject({ day: "2027-02-01", hour: 8, workflowId: null });
  });
});

describe("a spreadsheet connected after the Metric was made", () => {
  it("makes it fed, in the listing and when putting it on a rhythm", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Revenue" });
    const source = await db().from("spreadsheet_sources").insert({ workspace_id: w.id, person_id: sara, name: "x" }).select("id").single();
    expect(source.error).toBeNull();
    const placed = await db().from("spreadsheet_places").insert({ id: crypto.randomUUID(), source_id: source.data!.id, workspace_id: w.id, metric_id: m.id, shape: "single", detail: "{}" });
    expect(placed.error).toBeNull();
    expect((await rhythmChoices(w.actor(sara), NOW))!.rows[0].fed).toEqual({ kind: "spreadsheet", mine: false, own: true, reminds: false });
    await expect(putOnRhythm(w.actor(sara), m.id)).rejects.toThrow(/come in on their own/);
    expect(await flowsOf(w.id)).toEqual([]);
  });
});

describe("a spreadsheet of one of two Submitters", () => {
  it("silences that person alone, on the page and in a run, and the list names the other", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue" }); await w.token(m.id, sara); await w.token(m.id, ben);
    const source = await db().from("spreadsheet_sources").insert({ workspace_id: w.id, person_id: sara, name: "x" }).select("id").single();
    const placed = await db().from("spreadsheet_places").insert({ id: crypto.randomUUID(), source_id: source.data!.id, workspace_id: w.id, metric_id: m.id, shape: "single", detail: "{}" });
    expect(placed.error).toBeNull();
    expect((await rhythmChoices(w.actor(sara), NOW))!.rows[0]).toMatchObject({ fed: null, sends: [expect.any(String)] });
    expect(Object.keys(await nextPromptWays(w.actor(sara), m.id))).toEqual([ben]);
    expect((await askingStops(w.actor(sara), m.id)).mine).toEqual([]);
    expect([await isFedMetric(m.id), await isFedMetric(m.id, sara), await isFedMetric(m.id, ben)]).toEqual([false, true, false]);
    await putOnRhythm(w.actor(sara), m.id, NOW);
    await db().from("metrics").update({ created_at: "2020-01-06T10:00:00Z" }).eq("id", m.id);
    await runWorkflows(w.id, new Date().toISOString().slice(0, 10), sara);
    expect((await rowsOf("prompts", { metric_id: m.id })).length).toBeGreaterThan(0);
    const asked = (await rowsOf("prompts", { metric_id: m.id })).map((p) => p.submitter_id);
    expect(asked).toEqual([ben]);
  });
});

describe("the first request to a Submitter added to a Metric with a Workflow", () => {
  const setup = async (today: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${today}T12:00:00Z`));
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const config = { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "escalate", daysAfter: 0, to: "owner" }] };
    const flow = (await db().from("workflows").insert({ workspace_id: w.id, name: "Ask", owner_id: sara, config }).select("id").single()).data!.id as number;
    const m = await w.metric(sara, { workflow_id: flow }); await w.token(m.id, sara);
    await createAlert(w.actor(sara), { metricId: m.id, condition: { kind: "missing_after_due" } });
    await addSubmitters(w.actor(sara), m.id, [ben], metricEffects);
    const asked = async () => (await rowsOf("prompts", { metric_id: m.id })).map((p) => p.submitter_id).sort();
    expect(await asked()).toEqual([ben]);
    return { w, m, sara, ben, asked };
  };

  it("leaves the other Submitters to the next run, which does not ask the new one again", async () => {
    const t = await setup("2027-01-02");
    await runWorkflows(t.w.id, "2027-01-02", t.sara);
    expect(await t.asked()).toEqual([t.sara, t.ben].sort());
  });
  it("after the Due Date sends the request, and nothing reminds, escalates or alerts for that period", async () => {
    const t = await setup("2027-01-20");
    const before = (await rowsOf("deliveries", { workspace_id: t.w.id })).length;
    await runWorkflows(t.w.id, "2027-01-20", t.sara);
    expect(await t.asked()).toEqual([t.ben]);
    expect(await rowsOf("deliveries", { workspace_id: t.w.id })).toHaveLength(before);
  });
});

describe("\"Someone approves it first\" on the Settings tab", () => {
  it("moves only this Metric, and back again, reusing the owner's Workflows", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("admin");
    const a = await w.metric(sara, { name: "Sales" });
    const b = await w.metric(sara, { name: "Leads" });
    await putOnRhythm(w.actor(sara), a.id, NOW);
    await putOnRhythm(w.actor(sara), b.id, NOW);
    const plain = await workflowOf(a.id);
    expect(await askingFor(w.actor(sara), a.id, NOW)).toMatchObject({ hour: 8, day: expect.any(String) });
    expect(await askingFor(w.actor(ben, "admin"), a.id, NOW)).toBeNull();

    await setMetricApproval(w.actor(sara), a.id, ben);
    expect(await workflowOf(a.id)).not.toBe(plain);
    expect(await workflowOf(b.id)).toBe(plain);
    const approving = (await flowsOf(w.id)).find((f) => f.id !== plain)!;
    expect(approving.config).toMatchObject({ steps: [{ type: "approve", approvers: [ben] }, { type: "publish" }] });

    await setMetricApproval(w.actor(sara), a.id, null);
    expect(await workflowOf(a.id)).toBe(plain);
  });
  it("is refused to anyone but the owner, for a non-member, and leaves nothing behind", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("admin");
    const a = await w.metric(sara, { name: "Sales" });
    await expect(setMetricApproval(w.actor(ben, "admin"), a.id, ben)).rejects.toEqual(expect.any(Forbidden));
    await expect(setMetricApproval(w.actor(sara), a.id, "00000000-0000-0000-0000-000000000000")).rejects.toThrow();
    await expect(setMetricApproval(w.actor(sara), "1", ben)).rejects.toEqual(expect.any(Forbidden));
    await setMetricApproval(w.actor(sara), a.id, null);
    expect(await flowsOf(w.id)).toEqual([]);
    expect(await workflowOf(a.id)).toBeNull();
  });
});
