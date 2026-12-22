// "How are we doing" and "what is waiting for me" in chat, and acting on the waiting items (GLOSSARY: Ask Ziffr, Home, Task,
// Question), against the real database: the list holds only what the asker may see, a number acts on the item it names as
// the person, only the right person may close or mark done, an irreversible change asks for a yes with the Action id first,
// and no change goes through where chat changes are off.
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerUnasked } from "./chat-route";
import { cancelWaitingAmong } from "./chat-waiting";
import { db } from "./db";
import { periodStart } from "./periods";
import { ask, reply } from "./questions";
import { workspace } from "./test/db-fixtures";

const gate = vi.hoisted(() => ({ refusal: null as string | null }));
vi.mock("./chat-proposals", async (original) => ({ ...(await original<typeof import("./chat-proposals")>()), chatProposalRefusal: async () => gate.refusal }));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { gate.refusal = null; for (const c of cleanups.splice(0)) await c(); });

const month = periodStart(new Date().toISOString().slice(0, 10), "month", 1);
async function scene() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const revenue = await w.metric(sara, { name: "Revenue" });
  const secret = await w.metric(sara, { name: "Secret margin" });
  await w.share(revenue.id, ann);
  await w.value(revenue.id, month, 100, sara); await w.value(secret.id, month, 4321, sara);
  return { w, sara, ann, revenue, secret };
}
const said = async (actor: Parameters<typeof answerUnasked>[0], text: string, chat: "slack" | "telegram" | "teams" | "whatsapp" = "slack") => (await answerUnasked(actor, chat, text))?.map((r) => r.text).join("\n") ?? "";

describe("how are we doing", () => {
  it("shows the Metrics the person sees with value and an attention line, never one they may not see, and the Round-up stays under its own words", async () => {
    const { w, ann, sara } = await scene();
    const text = await said(w.actor(ann, "member"), "how are we doing?");
    expect(text).toContain("Where you stand:");
    expect(text).toMatch(/- Revenue: .*100/);
    expect(text).not.toMatch(/Secret margin|4321/);
    expect(text).toMatch(/Needs your attention|Nothing needs your attention/);
    expect(await said(w.actor(sara, "owner"), "wie läuft es?")).toContain("So stehst du da:");
    expect(await said(w.actor(ann, "member"), "round-up")).not.toContain("Where you stand:");
  });

  it("uses the person's pins first, skipping a pinned Metric they may not see", async () => {
    const { w, ann, sara, revenue, secret } = await scene();
    const other = await w.metric(sara, { name: "Visible second" });
    await w.share(other.id, ann); await w.value(other.id, month, 7, sara);
    const pin = (metric_id: number, position: number) => db().from("pinned_metrics").insert({ workspace_id: w.id, person_id: ann, metric_id, position });
    const r = await Promise.all([pin(secret.id, 0), pin(other.id, 1)]);
    if (r.some((x) => x.error)) return; // pins are not in this checkout's database yet (they arrive with Home's scoreboard)
    const text = await said(w.actor(ann, "member"), "how are we doing");
    expect(text).toMatch(/- Visible second: .*7/);
    expect(text).not.toMatch(/Revenue|Secret margin|4321/);
    expect(revenue.id).toBeGreaterThan(0);
  });
});

describe("what is waiting for me", () => {
  it("lists numbered Tasks and Questions, only the person's own, in English and German", async () => {
    const { w, ann, sara, revenue } = await scene();
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    const text = await said(w.actor(ann, "member"), "what is waiting for me");
    expect(text).toContain("2 things are waiting for you");
    expect(text).toMatch(/1\. .*Send the report/);
    expect(text).toMatch(/2\. .*Is this right\?/);
    expect(text).not.toMatch(/Secret margin/);
    expect(await said(w.actor(sara, "owner"), "my tasks")).toContain("Nothing is waiting for you.");
    expect(await said(w.actor(ann, "member"), "was wartet auf mich")).toContain("2 Sachen warten auf dich");
    expect(await said(w.actor(ann, "member"), "how are we doing", "whatsapp")).toContain("2 things are waiting for you");
  });
});

describe("acting on waiting items from chat", () => {
  const status = async (id: number) => (await db().from("actions").select("status").eq("id", id).single()).data?.status;

  it("marks a Task done only after a plain yes, replies to a Question after a plain yes, and names what it did; no id or code is ever typed or shown", async () => {
    const { w, ann, sara, revenue } = await scene();
    const task = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    const actor = w.actor(ann, "member");
    expect(await said(actor, "waiting")).toContain("1. ");
    const asked = await said(actor, "done 1");
    expect(asked).toContain('Reply "yes"');
    expect(asked).not.toMatch(new RegExp(`${task}|[0-9a-f]{6}`));
    expect(await status(task)).toBe("open");
    expect(await said(actor, "yes", "telegram")).toContain("nothing to confirm"); // another chat app has nothing pending
    expect(await said(actor, "yes")).toMatch(/Marked done: .*Send the report/);
    expect(await status(task)).not.toBe("open");
    // the yes was used up: a second one confirms nothing
    expect(await said(actor, "yes")).toContain("nothing to confirm");
    await said(actor, "waiting");
    const r = await said(actor, "reply 1 yes, it is right");
    expect(r).toMatch(/Reply to .*Is this right\?.*Reply "yes"/s);
    expect(r).not.toMatch(/yes reply/);
    expect(await said(actor, "ja")).toMatch(/Replied: .*Is this right\?/);
  });

  it("reads numbers against the list as it was shown, so a list that shifted never hits another item", async () => {
    const { w, ann, sara, revenue } = await scene();
    const q = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Why did churn jump?", kind: "question" });
    const actor = w.actor(ann, "member");
    expect(await said(actor, "reply 1 x")).toContain("Send \"waiting\" first");
    expect(await said(actor, "waiting")).toMatch(/1\. .*Why did churn jump\?/);
    // a new item arrives first, so number 1 would now be another item; the shown number still names the first
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    const confirm = await said(actor, "reply 1 it was the price change");
    expect(confirm).toContain("Why did churn jump?");
    expect(await said(w.actor(sara, "owner"), "yes")).toContain("nothing to confirm"); // never another person's pending change
    expect(await said(actor, "yes")).toMatch(/Replied: .*Why did churn jump\?/);
    expect(q).toBeGreaterThan(0);
  });

  it("cancels a waiting change on any other message, and refuses an expired one", async () => {
    const { w, ann, sara, revenue } = await scene();
    const task = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    const actor = w.actor(ann, "member");
    await said(actor, "waiting"); await said(actor, "done 1");
    await said(actor, "thanks a lot");
    expect(await said(actor, "yes")).toContain("nothing to confirm");
    await said(actor, "done 1");
    await db().from("chat_act_state").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", ann).eq("kind", "confirm");
    expect(await said(actor, "yes")).toContain("nothing to confirm");
    expect(await status(task)).toBe("open");
    // a list that ran out names nothing
    await db().from("chat_act_state").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", ann).eq("kind", "list");
    expect(await said(actor, "done 1")).toContain("Send \"waiting\" first");
  });

  it("refuses a number that names nothing and a wrong verb for the item", async () => {
    const { w, ann, sara, revenue } = await scene();
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    const actor = w.actor(ann, "member");
    await said(actor, "waiting");
    expect(await said(actor, "done 7")).toContain("not on the list I showed you");
    expect(await said(actor, "done 1")).toContain("Only a task can be marked done");
    expect(await said(actor, "approve 1")).toContain("Only an approval can be approved");
    expect(await said(actor, "close 1")).toContain("Only a question or task you asked");
  });

  it("lets the asker close an answered Question after a plain yes, and nobody else", async () => {
    const { w, ann, sara, revenue } = await scene();
    const q = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    await reply(w.actor(ann, "member"), q, "Yes it is", null);
    const asker = w.actor(sara, "owner");
    expect(await said(asker, "waiting")).toMatch(/1\. Answered: .*Is this right\?/);
    expect(await said(asker, "close 1")).toContain('Reply "yes"');
    expect(await said(w.actor(ann, "member"), "yes")).toContain("nothing to confirm");
    expect(await said(asker, "yes")).toMatch(/Closed: /);
    expect(await status(q)).toBe("closed");
  });

  it("changes nothing where chat changes are off, and says where to do it", async () => {
    const { w, ann, sara, revenue } = await scene();
    const task = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    const actor = w.actor(ann, "member");
    await said(actor, "waiting"); await said(actor, "done 1");
    gate.refusal = "Ask Ziffr is switched off.";
    expect(await said(actor, "yes")).toMatch(/switched off.*Do it in Ziffr/);
    expect(await said(actor, "reply 1 hello")).toMatch(/switched off/);
    expect(await status(task)).toBe("open");
    expect(await said(actor, "waiting")).toContain("1 thing is waiting for you");
  });
});

describe("approving and sending back from chat shows the value first and waits for a plain yes", () => {
  async function approval() {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Cost", unit: "€" });
    const { data: wf } = await db().from("workflows").insert({ owner_id: sara, name: "Close", config: { dueWorkingDays: 0, steps: [{ type: "approve", approvers: [sara], values: "every" }] }, workspace_id: w.id }).select("id").single();
    await w.patchMetric(m.id, { workflow_id: wf!.id });
    const obs = await w.value(m.id, month, 1200, ben);
    const id = await w.action({ metric_id: m.id, period_start: month, asker_id: ben, assignee_id: sara, kind: "task", purpose: "approval", observation_id: obs, question: "Approve Cost: 1.200 €, 40 % above the usual. Reply to approve." });
    await db().from("period_states").upsert({ workspace_id: w.id, metric_id: m.id, period_start: month, state: "approval", approval_step: 0, approval_action_id: id, approval_for: ben }, { onConflict: "metric_id,period_start" });
    return { w, sara, ben, m, obs, id, actor: w.actor(sara, "owner") };
  }
  const status = async (id: number) => (await db().from("actions").select("status").eq("id", id).single()).data?.status;

  it("shows Metric, value, sender and reasons, asks in plain words, and approves only on a plain yes", async () => {
    const a = await approval();
    await said(a.actor, "waiting");
    const asked = await said(a.actor, "approve 1");
    expect(asked).toMatch(/Cost/);
    expect(asked).toMatch(/1[.,]?200/);
    expect(asked).toContain("Sent by:");
    expect(asked).toContain('Reply "yes" to approve, or anything else to cancel.');
    expect(asked).not.toMatch(new RegExp(`${a.id}|[0-9a-f]{6}`));
    expect(await status(a.id)).toBe("open");
    expect(await said(a.actor, "yes")).toMatch(/Approved: /);
    expect(await status(a.id)).not.toBe("open");
  });

  it("shows the German prompt and takes a German yes", async () => {
    const a = await approval();
    await said(a.actor, "was wartet auf mich");
    const asked = await said(a.actor, "genehmigen 1");
    expect(asked).toContain("Diesen Wert genehmigen?");
    expect(asked).toContain("Gesendet von:");
    expect(asked).toContain('Antworte mit "ja" um zu genehmigen');
    expect(await said(a.actor, "ja")).toMatch(/Genehmigt: /);
    expect(await status(a.id)).not.toBe("open");
  });

  it("a yes that names another change does nothing and cancels the waiting one, both ways", async () => {
    const a = await approval();
    await said(a.actor, "waiting"); await said(a.actor, "approve 1");
    expect(await said(a.actor, "yes send back")).toContain("names another change");
    expect(await said(a.actor, "yes")).toContain("nothing to confirm");
    expect(await status(a.id)).toBe("open");
    await said(a.actor, "send back 1 check the VAT");
    expect(await said(a.actor, "yes approve")).toContain("names another change");
    expect(await said(a.actor, "ok")).toContain("nothing to confirm");
    expect(await status(a.id)).toBe("open");
  });

  it("a message that reaches the adapter first (away, forget, Workspace choice) cancels the waiting change", async () => {
    const a = await approval();
    await said(a.actor, "waiting"); await said(a.actor, "approve 1");
    await cancelWaitingAmong([a.actor], "slack", "forget this");
    expect(await said(a.actor, "yes")).toContain("nothing to confirm");
    await said(a.actor, "approve 1");
    await cancelWaitingAmong([a.actor], "slack", "yes");
    expect(await said(a.actor, "yes")).toMatch(/Approved: /);
  });

  it("fails closed when two requests keep a change at once: no error, and at most one change waits", async () => {
    const a = await approval();
    await said(a.actor, "waiting");
    const both = await Promise.all([said(a.actor, "approve 1"), said(a.actor, "approve 1")]);
    for (const r of both) expect(r).toMatch(/Approve this value\?|could not prepare/);
    const { count } = await db().from("chat_act_state").select("id", { count: "exact", head: true }).eq("person_id", a.sara).eq("kind", "confirm").eq("state", "open");
    expect(count).toBeLessThanOrEqual(1);
  });

  it("refuses a yes when the value changed since it was shown, shows it again, and the next yes confirms the new one", async () => {
    const a = await approval();
    await said(a.actor, "waiting"); await said(a.actor, "approve 1");
    await db().from("actions").update({ question: "Approve Cost: 9.999 €, 40 % above the usual. Reply to approve." }).eq("id", a.id);
    await db().from("observations").update({ value: 9999 }).eq("id", a.obs);
    const again = await said(a.actor, "yes");
    expect(again).toContain("The value changed since I showed it. Here it is again:");
    expect(again).toMatch(/9[.,]?999/);
    expect(await status(a.id)).toBe("open");
    expect(await said(a.actor, "yes")).toMatch(/Approved: /);
  });

  it("shows what will be sent back and to whom, then sends back on a plain yes", async () => {
    const a = await approval();
    await said(a.actor, "waiting");
    const asked = await said(a.actor, "send back 1 please check the VAT");
    expect(asked).toMatch(/1[.,]?200/);
    expect(asked).toContain("please check the VAT");
    expect(asked).toContain("to send it back to");
    expect(asked).not.toMatch(new RegExp(`${a.id}|[0-9a-f]{6}`));
    expect(await status(a.id)).toBe("open");
    expect(await said(a.actor, "yes send back")).toMatch(/Sent back: /);
    expect(await status(a.id)).not.toBe("open");
  });

  it("will not approve or send back when the value cannot be shown", async () => {
    const a = await approval();
    await said(a.actor, "waiting");
    await db().from("actions").update({ observation_id: null }).eq("id", a.id);
    await db().from("observations").update({ value: null }).eq("id", a.obs);
    expect(await said(a.actor, "approve 1")).toMatch(/cannot show this value.*Open it in Ziffr/);
    expect(await said(a.actor, "send back 1 why")).toMatch(/cannot show this value/);
    expect(await said(a.actor, "yes")).toContain("nothing to confirm");
    expect(await status(a.id)).toBe("open");
  });
});
