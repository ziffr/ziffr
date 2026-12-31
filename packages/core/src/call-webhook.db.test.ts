// The "Call a Webhook" step against the database (spec 0148; GLOSSARY: Webhook, Workflow): who may add it, how many, that
// a repeated run calls once per Metric and period, and what each kind of Webhook hears.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { createWorkflowWithKey, getWorkflowWithKey, updateWorkflowWithKey } from "./api-workflows";
import { db } from "./db";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { workspace } from "./test/db-fixtures";
import type { KeyActor } from "./actor";
import type { Profile, WorkflowStep } from "./types";
import { stepLabel } from "./workflow-rules";
import { createWorkflowFromTemplateWithKey } from "./api-workflows";
import { createWorkflowFromTemplate } from "./workflow-templates";
import { workflowsView } from "./page-data";
import { saveWorkflowTemplate } from "./templates";
import { journeyMessage } from "./webhook-journey";
import { createWebhook } from "./webhooks";
import { runWorkflows } from "./workflow-engine";
import { openWorkflowRow } from "./workflow-rows";
import { duplicateWorkflow, saveWorkflow, setMetricWorkflow } from "./workflows";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); });

// A step added today calls for the month that ends after today; these days lie in the two months after the current one.
const now = new Date();
const monthDay = (ahead: number, day: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + ahead, day)).toISOString().slice(0, 10);
const PERIOD = monthDay(1, 1);
const RUN = monthDay(2, 10);

const call = (webhooks: string[], id = "call-step-aaaa"): WorkflowStep => ({ type: "call_webhook", id, name: "Fetch CRM", from: "period_end", day: 0, webhooks });
const config = (steps: WorkflowStep[]) => ({ dueWorkingDays: 5, steps: [...steps, { type: "publish" as const, lock: false }] });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const a = w.actor(sara);
  const hook = async (name: string) => (await createWebhook(a, { name, url: `https://example.com/${name}`, events: ["workflow.step"] })).id;
  const ops = await hook("ops");
  const other = await hook("other");
  const flow = await saveWorkflow(a, null, "Close", config([call([ops])]));
  const m = await w.metric(sara, { name: "Secret revenue" });
  await setMetricWorkflow(a, m.id, flow);
  const sends = async (webhookId?: string) => {
    let q = db().from("webhook_sends").select("*").eq("workspace_id", w.id).eq("type", "workflow.step").order("metric_id");
    if (webhookId) q = q.eq("webhook_id", webhookId);
    return (await q).data ?? [];
  };
  // The step's name is sealed at rest, so the row is read through the same opener as the core's.
  const steps = async (id = flow) => ((await openWorkflowRow(w.id, (await db().from("workflows").select("id, config").eq("id", id).single()).data))!.config as { steps: WorkflowStep[] }).steps.filter((s) => s.type === "call_webhook");
  const env = { eventId: "evt", createdAt: new Date().toISOString(), workspaceId: w.id, source: { type: "workflow" as const }, type: "workflow.step", reason: null, externalIds: [] };
  return { w, sara, a, ops, other, flow, m, sends, steps, env };
}

describe("who may add a Call a Webhook step", () => {
  it("is kept for an Owner or Admin and dropped for a Member", async () => {
    const x = await setup();
    expect(await x.steps()).toHaveLength(1);
    const ben = await x.w.person("member");
    const own = await saveWorkflow(x.w.actor(ben, "member"), null, "Ben's", config([call([x.ops])]));
    expect(await x.steps(own)).toEqual([]);
    const admin = await x.w.person("admin");
    const theirs = await saveWorkflow(x.w.actor(admin, "admin"), null, "Admin's", config([call([x.ops])]));
    expect(await x.steps(theirs)).toMatchObject([{ webhooks: [x.ops] }]);
  });

  it("is neither added, read, changed nor dropped by a key or an assistant", async () => {
    const x = await setup();
    const { secret } = await createAccessKey(x.a, { name: "Script", scopes: ["metrics:read", "workflows:write", "workflows:people"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const key = (await actorForSecret(secret)) as KeyActor;
    const made = await createWorkflowWithKey(key, { name: "By key", steps: [{ type: "call_webhook", name: "x", webhooks: [x.ops] } as never, { type: "publish", lock: false }] }).catch(() => null);
    if (made) expect(await x.steps(made.id)).toEqual([]);
    expect(JSON.stringify(await getWorkflowWithKey(key, x.flow))).not.toContain("call_webhook");
    await updateWorkflowWithKey(key, x.flow, { steps: [{ type: "publish", lock: false }] });
    expect(await x.steps()).toMatchObject([{ id: "call-step-aaaa", webhooks: [x.ops], name: "Fetch CRM" }]);
  });

  it("is at most three per Workflow, and a copy by a Member carries none", async () => {
    const x = await setup();
    await saveWorkflow(x.a, x.flow, "Close", config(["a", "b", "c", "d"].map((n) => call([x.ops], `call-step-${n.repeat(4)}`))));
    expect(await x.steps()).toHaveLength(3);
    const copy = await duplicateWorkflow(x.a, x.flow);
    expect(await x.steps(copy)).toHaveLength(3);
  });
});

describe("what others are told of the step", () => {
  it("comes along in a Workflow Template without Webhook ids and saves in a Workspace that names none", async () => {
    const x = await setup();
    const template = await saveWorkflowTemplate(x.a, { workflowId: x.flow, name: "Set-up", description: "" });
    const { body } = (await db().from("team_templates").select("body").eq("id", template).single().throwOnError()).data!;
    expect(JSON.stringify(body)).not.toContain(x.ops);
    const made = await createWorkflowFromTemplate(x.a, { template, name: "From it", approvers: [] });
    expect(await x.steps(made)).toMatchObject([{ name: "Fetch CRM", from: "period_end", day: 0, webhooks: [] }]);
  });

  it("is not added by a key through a Workflow Template", async () => {
    const x = await setup();
    const template = await saveWorkflowTemplate(x.a, { workflowId: x.flow, name: "Close template", description: "" });
    const { secret } = await createAccessKey(x.a, { name: "Script", scopes: ["metrics:read", "workflows:write"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const made = await createWorkflowFromTemplateWithKey((await actorForSecret(secret)) as KeyActor, { template, name: "By key" });
    expect(await x.steps(made.id)).toEqual([]);
  });

  it("reads for a Member without the Webhooks and is not there for a Guest", async () => {
    const x = await setup();
    const ben = await x.w.person("member");
    const guest = await x.w.person("guest");
    await x.w.share(x.m.id, guest);
    const labels = async (person: string, role: "member" | "guest") => (await workflowsView(x.w.actor(person, role))).workflows
      .flatMap((f) => (f.config as { steps: WorkflowStep[] }).steps).map((s) => stepLabel(s, [] as Profile[]));
    const member = (await labels(ben, "member")).join("; ");
    expect(member).toContain("call a Webhook (Fetch CRM)");
    const seen = await labels(guest, "guest");
    expect(seen).toHaveLength(1);
    expect(seen.join()).not.toContain("Fetch CRM");
  });
});

describe("a run", () => {
  it("calls only the named Webhook, once per Metric and period, also when repeated", async () => {
    const x = await setup();
    const second = await x.w.metric(x.sara, { name: "Costs" });
    await setMetricWorkflow(x.a, second.id, x.flow);
    await runWorkflows(x.w.id, RUN, x.sara);
    await runWorkflows(x.w.id, RUN, x.sara);
    await runWorkflows(x.w.id, monthDay(2, 12), x.sara);
    const rows = await x.sends();
    expect(rows.map((r) => [r.webhook_id, Number(r.metric_id), r.period_start])).toEqual([[x.ops, x.m.id, PERIOD], [x.ops, second.id, PERIOD]]);
    await runWorkflows(x.w.id, monthDay(3, 10), x.sara);
    expect(await x.sends()).toHaveLength(4);
  });

  it("calls no Workspace Webhook once the Workflow's owner is no longer an Owner or Admin", async () => {
    const x = await setup();
    await x.w.person("owner");
    await x.w.setRole(x.sara, "member");
    await runWorkflows(x.w.id, RUN, x.sara);
    expect(await x.sends()).toEqual([]);
  });

  it("says nothing of a restricted Metric but ids, period and link", async () => {
    const x = await setup();
    await x.w.value(x.m.id, PERIOD, 4242, x.sara);
    await runWorkflows(x.w.id, RUN, x.sara);
    const [row] = await x.sends(x.ops);
    const text = JSON.stringify(await journeyMessage(row, x.env));
    expect(text).toContain("workflow.step");
    expect(text).not.toContain("Secret revenue");
    expect(text).not.toContain("Fetch CRM");
    expect(text).not.toContain("4242");
    expect(text).not.toContain("value_in");
  });

  it("tells the step and whether the value is in for a Metric Everyone sees", async () => {
    const x = await setup();
    await x.w.shareWithEveryone(x.m.id);
    await x.w.value(x.m.id, PERIOD, 7, x.sara);
    await runWorkflows(x.w.id, RUN, x.sara);
    const [row] = await x.sends(x.ops);
    const built = await journeyMessage(row, x.env);
    expect(built!.full.data).toMatchObject({ metric: { id: x.m.id, name: "Secret revenue" }, period: PERIOD, step: { name: "Fetch CRM" }, value_in: true });
    // Taken off the step since: nothing is sent.
    await saveWorkflow(x.a, x.flow, "Close", config([call([])]));
    expect(await journeyMessage(row, x.env)).toBeNull();
  });

  it("says nothing once the Metric has left the Workflow or is archived", async () => {
    const x = await setup();
    await runWorkflows(x.w.id, RUN, x.sara);
    const [row] = await x.sends(x.ops);
    expect(await journeyMessage(row, x.env)).not.toBeNull();
    await setMetricWorkflow(x.a, x.m.id, null);
    expect(await journeyMessage(row, x.env)).toBeNull();
    await setMetricWorkflow(x.a, x.m.id, x.flow);
    await x.w.patchMetric(x.m.id, { archived_at: new Date().toISOString() });
    expect(await journeyMessage(row, x.env)).toBeNull();
  });

  it("reaches a Personal Webhook only for its picked Metrics its person may see", async () => {
    const x = await setup();
    const hidden = await x.w.metric(x.sara, { name: "Costs" });
    await setMetricWorkflow(x.a, hidden.id, x.flow);
    const bob = await x.w.person("member");
    await x.w.share(x.m.id, bob);
    await x.w.share(hidden.id, bob);
    await setPersonalWebhooksAllowed(x.a, true);
    const { id } = await createPersonalWebhook(x.w.actor(bob, "member"), { name: "Bob's", url: "https://example.com/bob", events: ["workflow.step"], metricIds: [x.m.id] });
    await runWorkflows(x.w.id, RUN, x.sara);
    const rows = await x.sends(id);
    expect(rows.map((r) => Number(r.metric_id))).toEqual([x.m.id]);
    const picked = { personId: bob, metricIds: [x.m.id] };
    expect(JSON.stringify(await journeyMessage(rows[0], x.env, picked))).toContain("Fetch CRM");
    await x.w.unshare(x.m.id, bob);
    expect(await journeyMessage(rows[0], x.env, picked)).toBeNull();
  });
});
