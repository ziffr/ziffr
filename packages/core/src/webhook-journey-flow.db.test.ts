// Each event of a Metric's journey, set off by the real core operation that causes it (spec 0148; GLOSSARY: Webhook):
// the Workflow run, a submission, the Approval, the Self-check, a Correction, a Lock. Nothing here calls the announcer.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAlert } from "./alerts";
import { submitObservation } from "./api-submissions";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { sendSnapshotNow } from "./snapshot-status";
import { workspace } from "./test/db-fixtures";
import { postReply } from "./threads";
import type { WorkflowStep } from "./types";
import { WEBHOOK_EVENT_LIST } from "./webhook-event-list";
import { journeyMessage } from "./webhook-journey";
import { createWebhook } from "./webhooks";
import { runWorkflows } from "./workflow-engine";
import { approveValue, closeWorkflowPeriod, correctOwnValue, lockPeriod, saveWorkflow, sendValueBack } from "./workflows";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); });

const now = new Date();
const monthDay = (ahead: number, day: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + ahead, day)).toISOString().slice(0, 10);
const PERIOD = monthDay(-1, 1);

async function setup(steps: (p: { sara: string; ada: string; bob: string; dash: number }) => WorkflowStep[], alone = false) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"), ada = await w.person("member"), bob = await w.person("member");
  const a = w.actor(sara);
  const m = await w.metric(sara, { name: "Secret revenue" });
  await w.share(m.id, ada); await w.share(m.id, bob);
  // Followed long enough that last month is still asked for.
  await w.patchMetric(m.id, { created_at: "2025-01-01T00:00:00Z" });
  await w.token(m.id, bob);
  const dash = await createDashboard(a, "Board");
  await placeWidget(a, dash, { type: "metric", id: m.id });
  const { id: hook } = await createWebhook(a, { name: "Ops", url: "https://example.com/hook", events: WEBHOOK_EVENT_LIST.map((e) => e.type) });
  const flow = await saveWorkflow(a, null, "Close", { dueWorkingDays: 3, steps: steps({ sara, ada, bob, dash }) });
  // Set on the row, not with setMetricWorkflow: that keeps today in the Audit Log as the day it began to follow, and last
  // month's period would then never be asked for.
  await w.patchMetric(m.id, { workflow_id: flow });
  // Nobody but its submitter may approve it: the only Owner enters the value themselves.
  if (alone) await w.token(m.id, sara);
  await setPersonalWebhooksAllowed(a, true);
  // An Alert calls only its person's own Personal Webhook.
  const mine = await createPersonalWebhook(a, { name: "Mine", url: "https://example.com/mine", events: ["alert.fired"] });
  const rows = async () => (await db().from("webhook_sends").select("*").in("webhook_id", [hook, mine.id]).order("created_at")).data ?? [];
  const types = async () => new Set((await rows()).map((r) => r.type as string));
  const run = async (day: number) => runWorkflows(w.id, monthDay(0, day), sara);
  const submit = (value: number) => submitObservation(w.actor(bob, "member"), m.slug, { value, period: PERIOD });
  const task = async (purpose: string) => (await db().from("actions").select("id").eq("workspace_id", w.id).eq("purpose", purpose).eq("status", "open").single()).data!.id as number;
  return { mine: mine.id, w, a, sara, ada, bob, m, flow, rows, types, run, submit, task };
}

describe("the journey's events, from the real operations", () => {
  it("are queued from the asking to the closed period, and say nothing of a restricted Metric", async () => {
    const x = await setup(({ ada, dash }) => [
      { type: "remind", daysBefore: 1 },
      { type: "approve", approvers: [ada], values: "every" },
      { type: "send_snapshot", id: "send-step-aaaa", dashboardId: dash, people: [ada], groups: [] } as WorkflowStep,
      { type: "publish", lock: true },
    ]);
    await createAlert(x.a, { metricId: x.m.id, condition: { kind: "at_or_above", value: "1" }, webhookIds: [x.mine] });
    for (let day = 1; day <= 12; day++) await x.run(day);
    expect([...await x.types()]).toEqual(expect.arrayContaining(["value.asked", "value.reminded", "value.missing"]));

    await x.submit(4242);
    expect([...await x.types()]).toEqual(expect.arrayContaining(["value.submitted", "value.approval_requested"]));
    expect([...await x.types()]).not.toContain("value.recorded");
    await postReply(x.w.id, await x.task("approval"), x.ada, "Should it be 4243?", 4243);
    await sendValueBack(x.w.actor(x.ada, "member"), await x.task("approval"), "Check it");
    await x.submit(4244);
    await approveValue(x.w.actor(x.ada, "member"), await x.task("approval"));
    await lockPeriod(x.a, x.m.id, PERIOD, true);
    await lockPeriod(x.a, x.m.id, PERIOD, false, "A late invoice");
    await closeWorkflowPeriod(x.a, x.flow, monthDay(0, 12));
    await x.run(13);

    // The step was added today, so last month's Snapshot goes on the owner's word only.
    await sendSnapshotNow(x.a, x.flow, PERIOD);
    const got = await x.types();
    const wanted = ["value.asked", "value.reminded", "value.missing", "value.submitted", "value.recorded", "value.approval_requested", "value.approved", "value.sent_back", "value.locked", "value.unlocked", "correction.proposed", "period.finished", "snapshot.sent", "alert.fired", "action.created", "action.updated", "action.done"];
    expect(wanted.filter((t) => !got.has(t))).toEqual([]);
    const rows = await x.rows();
    for (const t of ["value.asked", "value.missing", "value.approval_requested"]) expect(rows.filter((r) => r.type === t).length, t).toBeGreaterThanOrEqual(1);
    expect(rows.filter((r) => r.type === "value.missing")).toHaveLength(1);
    for (const row of rows.filter((r) => String(r.type).startsWith("value.") || r.type === "correction.proposed")) {
      const text = JSON.stringify(await journeyMessage(row, { eventId: "evt", createdAt: new Date().toISOString(), workspaceId: x.w.id, source: { type: "app" }, type: row.type } as never));
      expect(text).not.toContain("Secret revenue");
      expect(text).not.toMatch(/424\d/);
    }
  });

  it("tell an unusual value and a correction made in a Self-check", async () => {
    const x = await setup(({ sara }) => [
      { type: "check", changePct: 10, outsideTarget: false },
      { type: "approve", approvers: [sara] },
      { type: "publish", lock: false },
    ], true);
    await x.w.value(x.m.id, monthDay(-2, 1), 100, x.sara);
    await x.run(1);
    await submitObservation(x.w.actor(x.sara), x.m.slug, { value: 500, period: PERIOD });
    await correctOwnValue(x.w.actor(x.sara), await x.task("self_check"), 105);
    const got = await x.types();
    expect(["value.unusual", "value.approval_requested", "value.corrected", "value.published"].filter((t) => !got.has(t))).toEqual([]);
  });
});
