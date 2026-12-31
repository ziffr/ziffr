// Starting a Workflow by a Webhook call (spec 0149), against the database: who may switch it on, that it is off until
// then, the one refusal, the once-a-day claim shared with Run now and the daily run, and the Audit Log entry.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { runDueWorkspaces } from "./scheduled-runs";
import { setWorkflowStartWebhooks, startWorkflowByWebhook, workflowStartChoices } from "./workflow-webhook-start";
import { runTodayNow, saveWorkflow } from "./workflows";
import { createWebhook } from "./webhooks";
import type { WebhookActor } from "./actor";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = "localhost";
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

const steps = { dueWorkingDays: 3, steps: [{ type: "publish" as const, lock: true }] };
const daily = { ...steps, asking: { hour: null, days: { kind: "every_day" as const } } };

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: `o-${Math.random().toString(36).slice(2, 8)}@example.test` });
  const member = await w.person("member", { email: `m-${Math.random().toString(36).slice(2, 8)}@example.test` });
  const a = w.actor(owner);
  const hook = await createWebhook(a, { name: "Scheduler", url: "https://localhost:9/x", events: ["action.created"] });
  const other = await createWebhook(a, { name: "Other", url: "https://localhost:9/y", events: ["action.created"] });
  const wf = await saveWorkflow(a, null, "Today's numbers", steps);
  const caller = (webhookId: string): WebhookActor => ({ webhook: true, webhookId, workspaceId: w.id, name: "Scheduler" });
  const audits = async (kind: string) => (await db().from("audit_events").select("actor_name, details").eq("workspace_id", w.id).eq("kind", kind)).data ?? [];
  const runs = async (id: number) => (await db().from("workflow_asking_runs").select("trigger, state").eq("workflow_id", id)).data ?? [];
  return { w, owner, member, a, hook, other, wf, caller, audits, runs };
}

describe("the switch", () => {
  it("is off until an Owner or Admin picks a Workspace Webhook; a member, a key and a foreign id are refused", async () => {
    const c = await setup();
    expect(await workflowStartChoices(c.a, c.wf)).toMatchObject({ picked: [] });
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), c.wf)).toBeNull();
    expect(await workflowStartChoices(c.w.actor(c.member, "member"), c.wf)).toBeNull();
    await expect(setWorkflowStartWebhooks(c.w.actor(c.member, "member"), c.wf, [c.hook.id])).rejects.toThrow();
    await expect(setWorkflowStartWebhooks({ ...c.a, key: { id: "k", scope: "write" } as never }, c.wf, [c.hook.id])).rejects.toThrow();
    await expect(setWorkflowStartWebhooks(c.a, c.wf, ["00000000-0000-4000-8000-000000000000"])).rejects.toThrow("Pick Webhooks");
    await expect(setWorkflowStartWebhooks(c.a, c.wf, "all")).rejects.toThrow();
    expect(await c.runs(c.wf)).toEqual([]);
  });

  it("is audited, and saving the Workflow neither sets nor clears it", async () => {
    const c = await setup();
    await setWorkflowStartWebhooks(c.a, c.wf, [c.hook.id]);
    await saveWorkflow(c.a, c.wf, "Renamed", { ...steps, webhookStart: [c.other.id] } as never);
    expect((await workflowStartChoices(c.a, c.wf))!.picked).toEqual([c.hook.id]);
    await setWorkflowStartWebhooks(c.a, c.wf, []);
    expect((await workflowStartChoices(c.a, c.wf))!.picked).toEqual([]);
    expect(await c.audits("workflow.webhook_start_set")).toHaveLength(2);
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), c.wf)).toBeNull();
  });
});

describe("a start", () => {
  it("runs once a day, only for the picked Webhook, and is audited with the Webhook as origin", async () => {
    const c = await setup();
    await setWorkflowStartWebhooks(c.a, c.wf, [c.hook.id]);
    expect(await startWorkflowByWebhook(c.caller(c.other.id), c.wf)).toBeNull();
    expect(await startWorkflowByWebhook({ ...c.caller(c.hook.id), owner: c.owner } as never, c.wf)).toBeNull();
    for (const bad of [c.wf + 100_000, String(c.wf), -1, 1.5, null]) expect(await startWorkflowByWebhook(c.caller(c.hook.id), bad)).toBeNull();
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), c.wf)).toEqual({ ran: true });
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), c.wf)).toEqual({ ran: false });
    expect(await c.runs(c.wf)).toEqual([{ trigger: "manual", state: "done" }]);
    expect(await c.audits("workflow.started_by_webhook")).toEqual([expect.objectContaining({ actor_name: "Webhook Scheduler" })]);
  });

  it("shares the claim with Run now", async () => {
    const c = await setup();
    const id = await saveWorkflow(c.a, null, "Daily", daily);
    await setWorkflowStartWebhooks(c.a, id, [c.hook.id]);
    await runTodayNow(c.a, id);
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), id)).toEqual({ ran: false });
  });

  it("does not run a Workflow without an Asking Schedule again after the Workspace's run of the day, and is left out by that run when it came first", async () => {
    const c = await setup();
    await setWorkflowStartWebhooks(c.a, c.wf, [c.hook.id]);
    await runTodayNow(c.a);
    expect(await startWorkflowByWebhook(c.caller(c.hook.id), c.wf)).toEqual({ ran: false });

    const d = await setup();
    await setWorkflowStartWebhooks(d.a, d.wf, [d.hook.id]);
    expect(await startWorkflowByWebhook(d.caller(d.hook.id), d.wf)).toEqual({ ran: true });
    const { data } = await db().rpc("workflows_claimed_on", { p_workspace: d.w.id, p_day: new Date().toISOString().slice(0, 10) });
    expect(data).toEqual([d.wf]);
    await db().from("workspaces").update({ time_zone: "UTC", run_hour: 0 }).eq("id", d.w.id);
    expect(await runDueWorkspaces(new Date(), [d.w.id])).toMatchObject({ ran: 1, failed: 0 });
  });
});
