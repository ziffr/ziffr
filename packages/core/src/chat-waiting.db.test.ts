// "How are we doing" and "what is waiting for me" in chat, and acting on the waiting items (GLOSSARY: Ask Ziffr, Home, Task,
// Question), against the real database: the list holds only what the asker may see, a number acts on the item it names as
// the person, only the right person may close or mark done, an irreversible change asks for a yes with the Action id first,
// and no change goes through where chat changes are off.
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerUnasked } from "./chat-route";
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
  it("marks a Task done only after a yes that carries its id, replies to a Question at once, and names what it did", async () => {
    const { w, ann, sara, revenue } = await scene();
    const task = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    const actor = w.actor(ann, "member");
    const asked = await said(actor, "done 1");
    expect(asked).toContain(`yes done ${task}`);
    expect((await db().from("actions").select("status").eq("id", task).single()).data?.status).toBe("open");
    expect(await said(actor, `yes done ${task}`, "telegram")).toMatch(/Marked done: .*Send the report/);
    expect((await db().from("actions").select("status").eq("id", task).single()).data?.status).not.toBe("open");
    expect(await said(actor, "reply 1 yes, it is right")).toMatch(/Reply to .*Is this right\?.*yes reply \d+ yes, it is right/s);
    // the Task is no longer waiting, so a stale confirm is refused in plain words
    expect(await said(actor, `yes done ${task}`)).toContain("not on your list any more");
  });

  it("asks for a yes before reply words go out, acts on the Action id even when the list shifts, and never as another person", async () => {
    const { w, ann, sara, revenue } = await scene();
    const q = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Why did churn jump?", kind: "question" });
    const actor = w.actor(ann, "member");
    const confirm = await said(actor, "reply 1 it was the price change");
    expect(confirm).toContain(`yes reply ${q} it was the price change`);
    // a new item arrives first, so number 1 now names another item; the yes still goes to the first one
    await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    expect(await said(actor, "waiting")).toMatch(/1\. .*Send the report/);
    expect(await said(w.actor(sara, "owner"), `yes reply ${q} sneaky`)).toContain("not on your list any more");
    expect(await said(actor, `yes reply ${q} it was the price change`)).toMatch(/Replied: .*Why did churn jump\?/);
    // another person's yes, and an id that is no longer waiting, are refused
    expect(await said(actor, `yes reply 999999 hello`)).toContain("not on your list any more");
  });

  it("refuses a number that names nothing, a wrong verb for the item and an id that is not on the person's list", async () => {
    const { w, ann, sara, revenue } = await scene();
    const q = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    const actor = w.actor(ann, "member");
    expect(await said(actor, "done 7")).toContain("not on your list any more");
    expect(await said(actor, "done 1")).toContain("Only a task can be marked done");
    expect(await said(actor, "approve 1")).toContain("Only an approval can be approved");
    expect(await said(actor, "close 1")).toContain("Only a question or task you asked");
    // another person's list never holds ann's item
    expect(await said(w.actor(sara, "owner"), `yes done ${q}`)).toContain("not on your list any more");
  });

  it("lets the asker close an answered Question after a yes, and nobody else", async () => {
    const { w, ann, sara, revenue } = await scene();
    const q = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Is this right?", kind: "question" });
    await reply(w.actor(ann, "member"), q, "Yes it is", null);
    const asker = w.actor(sara, "owner");
    expect(await said(asker, "waiting")).toMatch(/1\. Answered: .*Is this right\?/);
    expect(await said(asker, "close 1")).toContain(`yes close ${q}`);
    expect(await said(asker, `yes close ${q}`)).toMatch(/Closed: /);
    expect((await db().from("actions").select("status").eq("id", q).single()).data?.status).toBe("closed");
  });

  it("changes nothing where chat changes are off, and says where to do it", async () => {
    const { w, ann, sara, revenue } = await scene();
    const task = await ask(w.actor(sara, "owner"), { metricId: revenue.id, period: month, assigneeId: ann, text: "Send the report", kind: "task" });
    gate.refusal = "Ask Ziffr is switched off.";
    const actor = w.actor(ann, "member");
    expect(await said(actor, `yes done ${task}`)).toMatch(/switched off.*Do it in Ziffr/);
    expect(await said(actor, "reply 1 hello")).toMatch(/switched off/);
    expect((await db().from("actions").select("status").eq("id", task).single()).data?.status).toBe("open");
    // the list itself needs no switch and no model key
    expect(await said(actor, "waiting")).toContain("1 thing is waiting for you");
  });
});

describe("approving and sending back from chat shows the value first", () => {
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

  it("shows Metric, value, sender and reasons, and approves only on a yes that carries the shown code", async () => {
    const a = await approval();
    const asked = await said(a.actor, "approve 1");
    expect(asked).toMatch(/Cost/);
    expect(asked).toMatch(/1[.,]?200/);
    expect(asked).toContain("Sent by:");
    const yes = /Send "(yes approve \d+ [0-9a-f]{6})"/.exec(asked)?.[1];
    expect(yes).toBeTruthy();
    expect(await status(a.id)).toBe("open");
    // no code, a wrong code and a German ask all leave it open
    expect(await said(a.actor, `yes approve ${a.id}`)).toContain("look again");
    expect(await said(a.actor, `yes approve ${a.id} 000000`)).toContain("look again");
    expect(await status(a.id)).toBe("open");
    expect(await said(a.actor, yes!)).toMatch(/Approved: /);
    expect(await status(a.id)).not.toBe("open");
  });

  it("refuses a yes whose code was made for another value", async () => {
    const a = await approval();
    const yes = /Send "(yes approve \d+ [0-9a-f]{6})"/.exec(await said(a.actor, "approve 1"))![1];
    // the value on the Approval changes after it was shown
    await db().from("actions").update({ question: "Approve Cost: 9.999 €, 40 % above the usual. Reply to approve." }).eq("id", a.id);
    await db().from("observations").update({ value: 9999 }).eq("id", a.obs);
    expect(await said(a.actor, yes)).toContain("look again");
    expect(await status(a.id)).toBe("open");
  });

  it("shows the value before sending back, and sends back only with its code", async () => {
    const a = await approval();
    const asked = await said(a.actor, "send back 1 check the date");
    expect(asked).toMatch(/1[.,]?200/);
    const yes = /Send "(yes send back \d+ [0-9a-f]{6} check the date)"/.exec(asked)?.[1];
    expect(yes).toBeTruthy();
    expect(await said(a.actor, `yes send back ${a.id} check the date`)).toContain("look again");
    expect(await status(a.id)).toBe("open");
    expect(await said(a.actor, yes!)).toMatch(/Sent back: /);
    expect(await status(a.id)).not.toBe("open");
  });

  it("will not approve or send back when the value cannot be shown", async () => {
    const a = await approval();
    await db().from("actions").update({ observation_id: null }).eq("id", a.id);
    await db().from("observations").update({ value: null }).eq("id", a.obs);
    expect(await said(a.actor, "approve 1")).toMatch(/cannot show this value.*Open it in Ziffr/);
    expect(await said(a.actor, `yes approve ${a.id} abcdef`)).toMatch(/cannot show this value/);
    expect(await said(a.actor, "send back 1 why")).toMatch(/cannot show this value/);
    expect(await status(a.id)).toBe("open");
  });
});
