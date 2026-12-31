// The events of a Metric's journey against the database (spec 0148; GLOSSARY: Webhook): what is queued and for whom,
// what the message of a Metric Everyone does not see leaves out, and that the value guard and the filter hold at the
// moment of sending.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setPersonalWebhooksAllowed } from "./personal-webhooks";
import { workspace } from "./test/db-fixtures";
import { announceJourney, announceMissing } from "./webhook-announce";
import { journeyMessage, unlessNewerValue } from "./webhook-journey";
import { sendWaitingWebhooks } from "./webhook-send";
import { setLock } from "./workflow-engine";
import { createWebhook, updateWebhook } from "./webhooks";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); });

const PERIOD = "2026-10-01";
async function setup(events: string[]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const m = await w.metric(sara, { name: "Secret revenue" });
  const a = w.actor(sara);
  const { id } = await createWebhook(a, { name: "Ops", url: "https://example.com/hook", events });
  const rows = async () => (await db().from("webhook_sends").select("*").eq("webhook_id", id).order("created_at")).data ?? [];
  const env = { id: "evt", createdAt: new Date().toISOString(), workspaceId: w.id, source: { type: "app" as const } };
  return { w, sara, m, a, id, rows, env };
}

describe("the events of a Metric's journey", () => {
  it("queues only what the Webhook asked for, and a Webhook from before gets nothing new", async () => {
    const x = await setup(["action.done"]);
    await x.w.value(x.m.id, PERIOD, 7);
    await announceJourney("value.submitted", x.m.id, PERIOD);
    await announceMissing(x.m.id, PERIOD);
    expect(await x.rows()).toEqual([]);
  });

  it("queues each event, and says nothing of a restricted Metric but ids, period and link", async () => {
    const events = ["value.asked", "value.reminded", "value.submitted", "value.recorded", "value.approval_requested", "value.approved", "value.sent_back", "value.corrected", "value.published", "value.locked", "value.unlocked", "value.missing", "correction.proposed"];
    const x = await setup(events);
    await x.w.value(x.m.id, PERIOD, 4242, x.sara);
    for (const type of events.filter((t) => t !== "value.missing")) await announceJourney(type as never, x.m.id, PERIOD, { personId: x.sara });
    await announceMissing(x.m.id, PERIOD);
    await announceMissing(x.m.id, PERIOD);
    const rows = await x.rows();
    expect(rows.map((r) => r.type).sort()).toEqual([...events].sort());
    for (const row of rows) {
      const built = await journeyMessage(row, { ...x.env, type: row.type } as never);
      const text = JSON.stringify(built);
      expect(text).not.toContain("Secret revenue");
      expect(text).not.toContain("4242");
    }
  });

  it("gives a Workspace Webhook an email address only of the person asked or reminded", async () => {
    const x = await setup(["value.asked", "value.reminded", "value.submitted"]);
    await x.w.shareWithEveryone(x.m.id);
    const address = `asked-${x.sara}@example.test`;
    await db().from("profiles").update({ email: address }).eq("id", x.sara).throwOnError();
    for (const type of ["value.asked", "value.reminded", "value.submitted"] as const) await announceJourney(type, x.m.id, PERIOD, { personId: x.sara });
    const rows = await x.rows();
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const built = await journeyMessage(row, { ...x.env, type: row.type } as never);
      expect(JSON.stringify(built).includes(address)).toBe(row.type !== "value.submitted");
    }
  });

  it("tells a lock made in the app once", async () => {
    const x = await setup(["value.locked", "value.unlocked"]);
    await x.w.value(x.m.id, "2026-08-01", 3);
    await setLock(x.w.id, x.m.id, "2026-08-01", true, x.sara);
    await setLock(x.w.id, x.m.id, "2026-08-01", false, x.sara, "A late invoice");
    expect((await x.rows()).map((r) => r.type)).toEqual(["value.locked", "value.unlocked"]);
  });
});

describe("a Correction proposed in a Thread limited to a Group", () => {
  it("goes to a Workspace Webhook as ids only, and to no person outside the Thread", async () => {
    const x = await setup(["correction.proposed"]);
    const ann = await x.w.person("member");
    const bob = await x.w.person("member");
    await x.w.shareWithEveryone(x.m.id);
    await setPersonalWebhooksAllowed(x.a, true);
    const group = (await db().from("groups").insert({ workspace_id: x.w.id, name: "Board" }).select("id").single()).data!.id as number;
    await db().from("group_members").insert({ workspace_id: x.w.id, group_id: group, user_id: ann });
    const action = (await db().from("actions").insert({ workspace_id: x.w.id, metric_id: x.m.id, period_start: PERIOD, asker_id: x.sara, assignee_id: x.sara, kind: "question", question: "Why?", read_group_id: group }).select("id").single()).data!.id as number;
    const message = (await db().from("thread_messages").insert({ workspace_id: x.w.id, action_id: action, author_id: x.sara, body: "Should be 5." }).select("id").single()).data!.id as number;
    await announceJourney("correction.proposed", x.m.id, PERIOD, { personId: x.sara, threadMessageId: message });
    const [row] = await x.rows();
    const env = { ...x.env, type: row.type } as never;
    const workspaceWide = JSON.stringify(await journeyMessage(row, env));
    expect(workspaceWide).toContain("correction.proposed");
    expect(workspaceWide).not.toContain("Secret revenue");
    expect(workspaceWide).not.toContain(x.sara);
    expect(await journeyMessage(row, env, { personId: bob, metricIds: [x.m.id] })).toBeNull();
    expect(await journeyMessage(row, env, { personId: ann, metricIds: [x.m.id] })).not.toBeNull();
  });
});

describe("a value that arrives while a message is built", () => {
  it("leaves the number out", async () => {
    const x = await setup([]);
    await x.w.value(x.m.id, PERIOD, 1);
    expect(await unlessNewerValue(x.m.id, PERIOD, async () => "1")).toBe("1");
    expect(await unlessNewerValue(x.m.id, PERIOD, async () => { await x.w.value(x.m.id, PERIOD, 2); return "2"; })).toBeNull();
  });
});

describe("a Workspace Webhook's filter", () => {
  it("is saved with the Webhook", async () => {
    const x = await setup(["value.recorded"]);
    const { id } = await createWebhook(x.a, { name: "Two", url: "https://example.com/two", events: ["value.recorded"], onlyMetricIds: [x.m.id] });
    const { data } = await db().from("webhooks").select("only_metric_ids, only_workflow_ids").eq("id", id).single();
    expect([data?.only_metric_ids?.map(Number), data?.only_workflow_ids]).toEqual([[x.m.id], []]);
  });

  it("is asked again when sending: one narrowed since the event was queued drops it", async () => {
    const x = await setup(["value.recorded"]);
    const other = await x.w.metric(x.sara, { name: "Costs" });
    await x.w.value(x.m.id, PERIOD, 7);
    await announceJourney("value.recorded", x.m.id, PERIOD);
    expect(await x.rows()).toMatchObject([{ state: "queued" }]);
    await updateWebhook(x.a, x.id, { onlyMetricIds: [other.id] });
    await sendWaitingWebhooks(10, x.w.id);
    expect(await x.rows()).toMatchObject([{ state: "dropped" }]);
  });
});
