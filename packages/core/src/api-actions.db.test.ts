// Questions, Tasks and Approvals for programs against the database (ticket #427; GLOSSARY: Action, Thread, Self-check,
// Approval, Access Key): each call needs its scope, acts only for the key's creator by the app's own rules, answers an
// Action the creator may not read as one that is not there, and never lets a reply stand in for an Approval or a
// Self-check. Approving needs a program's key with its own scope, and never one's own value.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, checkKeyRequest, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { deliver } from "./deliveries";
import { reply } from "./questions";
import { ActionRefused, askWithKey, findAskedWithKey, reserveAskedWithKey, tellAskedWithKey, decideApprovalWithKey, listActionsWithKey, markDoneWithKey, replyWithKey, selfCheckWithKey, setStatusWithKey } from "./api-actions";
import { requestedScopes } from "./assistant-connections";
import { db } from "./db";
import { ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS, REPLIES_PER_KEY_CREATOR_PER_DAY } from "./ask-limits";
import { mailHostResolver } from "./mail-hosts";
import { JANUARY, periodStart } from "./periods";
import { opened, workspace } from "./test/db-fixtures";
import { onValue } from "./workflow-engine";
import { createWebhook } from "./webhooks";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const realLookup = mailHostResolver.lookup;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 79).toString("base64");
  mailHostResolver.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
});
afterEach(async () => {
  mailHostResolver.lookup = realLookup;
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const month = () => periodStart(new Date(), "month", JANUARY);
const API = { type: "api" } as const;
type W = Awaited<ReturnType<typeof workspace>>;

/** A key of a person, holding these scopes, as the API's guard hands it to the core. */
async function keyOf(w: W, person: string, role: "owner" | "admin" | "member", scopes: Scope[], name = "Program"): Promise<KeyActor> {
  const { secret } = await createAccessKey(w.actor(person, role), { name, scopes, expiresOn: inDays(30) });
  return (await actorForSecret(secret)) as KeyActor;
}
const ALL: Scope[] = ["actions:read", "actions:write", "values:submit", "values:approve", "metrics:read"];
const statusOf = async (id: number) => (await db().from("actions").select("status").eq("id", id).single()).data?.status as string;

/** Sara owns the Metric and asks; Ann is asked; Carla is on nothing; Sam submits Revenue and Ada approves its values (every one). */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member"); const carla = await w.person("member"); const ada = await w.person("admin"); const sam = await w.person("member");
  const cash = await w.metric(sara, { name: "Cash" });
  const revenue = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
  await setMetricWorkflow(w.actor(sara), revenue.id, workflowId);
  await w.token(revenue.id, sam);
  const question = await w.action({ metric_id: cash.id, period_start: month(), asker_id: sara, assignee_id: ann, kind: "question", question: "Why is cash down?" });
  const task = await w.action({ metric_id: cash.id, period_start: month(), asker_id: sara, assignee_id: ann, kind: "task", question: "Send the report" });
  // A value from Sam waits for Ada's approval.
  await w.value(revenue.id, month(), 100, sam);
  await onValue(revenue.id, month(), sam);
  const { data } = await db().from("actions").select("id").eq("metric_id", revenue.id).eq("purpose", "approval").single();
  return { w, sara, ann, carla, ada, sam, cash, revenue, question, task, approval: data!.id as number };
}

describe("listing Actions", () => {
  it("lists what waits for the creator and what they asked, never anyone else's, never another Workspace's", async () => {
    const { w, sara, ann, carla, question, task, approval } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:read"]);
    expect((await listActionsWithKey(annKey, { limit: 50 })).items.map((a) => a.id).sort()).toEqual([question, task].sort());
    expect((await listActionsWithKey(annKey, { limit: 50, role: "asker" })).items).toEqual([]);
    const sarasKey = await keyOf(w, sara, "owner", ["actions:read"]);
    const asked = await listActionsWithKey(sarasKey, { limit: 50, role: "asker" });
    expect(asked.items.map((a) => a.id)).toEqual(expect.arrayContaining([question, task]));
    expect(asked.items[0]).toMatchObject({ asked_by_me: true, assigned_to_me: false, metric: expect.objectContaining({ name: expect.any(String) }) });
    expect(asked.items.find((a) => a.id === question)).toMatchObject({ kind: "question", status: "open", purpose: null, question: "Why is cash down?", assignee: ann });
    // Carla is on none of them; another Workspace's key sees none of this either.
    expect((await listActionsWithKey(await keyOf(w, carla, "member", ["actions:read"]), { limit: 50 })).items).toEqual([]);
    const other = await workspace(); cleanups.push(other.cleanup);
    const eve = await other.person("owner");
    expect((await listActionsWithKey(await keyOf(other, eve, "owner", ["actions:read"]), { limit: 50 })).items).toEqual([]);
    expect(approval).toBeGreaterThan(0);
  });

  it("pages newest first, leaves closed ones out unless asked, and names a Metric only to someone who sees it", async () => {
    const { w, sara, ann, ada, revenue, question, task, approval } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:read"]);
    const first = await listActionsWithKey(annKey, { limit: 1 });
    expect(first.items.map((a) => a.id)).toEqual([Math.max(question, task)]);
    expect(first.next).toBe(Math.max(question, task));
    expect((await listActionsWithKey(annKey, { limit: 1, after: first.next })).items.map((a) => a.id)).toEqual([Math.min(question, task)]);
    await setStatusWithKey(await keyOf(w, sara, "owner", ["actions:write"]), task, "closed", API);
    expect((await listActionsWithKey(annKey, { limit: 50 })).items.map((a) => a.id)).toEqual([question]);
    expect((await listActionsWithKey(annKey, { limit: 50, status: "closed" })).items.map((a) => a.id)).toEqual([task]);
    // Ada holds the approval for a Metric nobody shared with her: it is hers to decide, and the Metric stays unnamed.
    const adaItems = (await listActionsWithKey(await keyOf(w, ada, "admin", ["actions:read"]), { limit: 50 })).items;
    expect(adaItems).toEqual([expect.objectContaining({ id: approval, purpose: "approval", metric: null })]);
    await w.share(revenue.id, ada);
    expect((await listActionsWithKey(await keyOf(w, ada, "admin", ["actions:read"]), { limit: 50 })).items[0].metric).toEqual({ slug: revenue.slug, name: "Revenue" });
  });

  it("needs the scope actions:read", async () => {
    const { w, ann } = await setup();
    await expect(listActionsWithKey(await keyOf(w, ann, "member", ["metrics:read", "actions:write"]), { limit: 5 })).rejects.toThrow(/Read questions and tasks/);
  });
});

describe("replying, closing and marking done", () => {
  it("replies for people on the Thread only, as words: the assignee's reply answers a Question", async () => {
    const { w, ann, carla, question } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:write"]);
    const after = await replyWithKey(annKey, question, { body: "Rent went up", correction: 90 }, API);
    expect(after.status).toBe("answered");
    const { data: stored } = await db().from("thread_messages").select("id, workspace_id, author_id, correction_value, correction_value_sealed, correction_status").eq("action_id", question);
    const data = (await opened("thread_messages", String(stored?.[0]?.workspace_id), stored)).map((r) => ({ author_id: r.author_id, correction_value: r.correction_value, correction_status: r.correction_status }));
    expect(data).toEqual([{ author_id: ann, correction_value: 90, correction_status: "proposed" }]);
    // Carla may not read it: it is not there for her. Without the scope, nothing happens either.
    await expect(replyWithKey(await keyOf(w, carla, "member", ["actions:write"]), question, { body: "Hi" }, API)).rejects.toBeInstanceOf(Forbidden);
    await expect(replyWithKey(await keyOf(w, ann, "member", ["actions:read"]), question, { body: "Hi" }, API)).rejects.toThrow(/Answer questions and tasks/);
  });

  it("lets only the asker close and reopen, and only the assignee mark done", async () => {
    const { w, sara, ann, task } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:write"]); const saraKey = await keyOf(w, sara, "owner", ["actions:write"]);
    await expect(setStatusWithKey(annKey, task, "closed", API)).rejects.toThrow(ActionRefused);
    await expect(markDoneWithKey(saraKey, task, API)).rejects.toThrow(ActionRefused);
    expect((await markDoneWithKey(annKey, task, API)).status).toBe("answered");
    await expect(markDoneWithKey(annKey, task, API)).rejects.toThrow(ActionRefused);
    expect((await setStatusWithKey(saraKey, task, "closed", API)).status).toBe("closed");
    expect((await setStatusWithKey(saraKey, task, "open", API)).status).toBe("open");
  });

  it("answers an Action of another Workspace as one that is not there", async () => {
    const { w, ann, task } = await setup();
    const other = await workspace(); cleanups.push(other.cleanup);
    const eve = await other.person("owner");
    const eveKey = await keyOf(other, eve, "owner", ["actions:write", "values:submit", "values:approve"]);
    for (const run of [() => replyWithKey(eveKey, task, { body: "x" }, API), () => setStatusWithKey(eveKey, task, "closed", API), () => markDoneWithKey(eveKey, task, API), () => selfCheckWithKey(eveKey, task, { decision: "confirm" }, API), () => decideApprovalWithKey(eveKey, task, { decision: "approve" }, API)]) {
      await expect(run()).rejects.toBeInstanceOf(Forbidden);
    }
    expect(await statusOf(task)).toBe("open");
    expect(ann).toBeTruthy(); expect(w.id).not.toBe(other.id);
  });

  it("sends each change to the Webhooks with the source api or mcp", async () => {
    const { w, sara, ann, question, task } = await setup();
    await createWebhook(w.actor(sara), { name: "To Do", url: "https://todo.example.test/hook/1", events: ["action.answered", "action.done", "action.updated"] });
    const annKey = await keyOf(w, ann, "member", ["actions:write"]);
    await replyWithKey(annKey, question, { body: "Because" }, API);
    await markDoneWithKey(annKey, task, { type: "mcp" });
    const rows = async (id: number) => ((await db().from("webhook_sends").select("type, source_type").eq("action_id", id)).data ?? []).map((r) => `${r.type}:${r.source_type}`);
    expect(await rows(question)).toEqual(["action.answered:api"]);
    expect(await rows(task)).toEqual(["action.done:mcp"]);
  });
});

describe("Approvals", () => {
  it("lets the Approver approve with the scope, and publishes the value", async () => {
    const { w, ada, approval, revenue } = await setup();
    const adaKey = await keyOf(w, ada, "admin", ALL);
    const done = await decideApprovalWithKey(adaKey, approval, { decision: "approve" }, API);
    expect(done).toMatchObject({ status: "closed", purpose: "approval" });
    const { data } = await db().from("period_states").select("state").eq("metric_id", revenue.id).eq("period_start", month()).single();
    expect(data?.state).toBe("published");
  });

  it("sends a value back with a comment", async () => {
    const { w, ada, approval, revenue } = await setup();
    const sent = await decideApprovalWithKey(await keyOf(w, ada, "admin", ALL), approval, { decision: "send_back", comment: "Check the March invoices" }, API);
    expect(sent.status).toBe("answered");
    const { data } = await db().from("period_states").select("state").eq("metric_id", revenue.id).eq("period_start", month()).single();
    expect(data?.state).toBe("submitted");
  });

  it("refuses a blank or whitespace-only note, the same words everywhere, and the value keeps waiting", async () => {
    const { w, ada, approval, revenue } = await setup();
    const key = await keyOf(w, ada, "admin", ALL);
    for (const comment of ["", "   \n\t "]) await expect(decideApprovalWithKey(key, approval, { decision: "send_back", comment }, API)).rejects.toThrow("Say what they should check.");
    const { data } = await db().from("period_states").select("state").eq("metric_id", revenue.id).eq("period_start", month()).single();
    expect(data?.state).toBe("approval");
    // A normal approve is not affected by the note rule.
    await decideApprovalWithKey(key, approval, { decision: "approve" }, API);
    const { data: after } = await db().from("period_states").select("state").eq("metric_id", revenue.id).eq("period_start", month()).single();
    expect(after?.state).toBe("published");
  });

  it("cuts a long note at 1000 characters and keeps a valid note as written (trimmed)", async () => {
    const { w, ada, approval } = await setup();
    await decideApprovalWithKey(await keyOf(w, ada, "admin", ALL), approval, { decision: "send_back", comment: `  ${"x".repeat(1200)}  ` }, API);
    const { data: stored } = await db().from("thread_messages").select("id, workspace_id, body").eq("action_id", approval);
    const bodies = (await opened("thread_messages", String(stored?.[0]?.workspace_id), stored)).map((r) => String(r.body));
    expect(bodies.some((b) => b === `Sent back: ${"x".repeat(1000)}`)).toBe(true);
  });

  it("refuses without the scope, for someone who is not the Approver, and for an assistant's connection", async () => {
    const { w, sara, ada, ann, approval } = await setup();
    await expect(decideApprovalWithKey(await keyOf(w, ada, "admin", ["actions:read", "actions:write", "values:submit"]), approval, { decision: "approve" }, API)).rejects.toThrow(/Approve values/);
    // Sara owns the Metric and may read the task, but the Approver the Workflow names is Ada.
    await expect(decideApprovalWithKey(await keyOf(w, sara, "owner", ALL), approval, { decision: "approve" }, API)).rejects.toThrow(ActionRefused);
    await expect(decideApprovalWithKey(await keyOf(w, ann, "member", ALL), approval, { decision: "approve" }, API)).rejects.toBeInstanceOf(Forbidden);
    // A key made for an assistant never holds the scope (the database refuses it; the core also checks the key's kind).
    const adaKey = await keyOf(w, ada, "admin", ALL);
    const client = "zc_" + "A".repeat(22);
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", Number(adaKey.key.id)); await db().from("oauth_clients").delete().eq("id", client); });
    const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes: ["actions:read"] }).eq("id", Number(adaKey.key.id));
    expect(error).toBeNull();
    // Not even the database takes an assistant's key with the scope.
    const { error: backstop } = await db().from("access_keys").update({ scopes: ["values:approve"] }).eq("id", Number(adaKey.key.id));
    expect(backstop?.message).toMatch(/access_keys_assistant_never_approves/);
    await expect(decideApprovalWithKey(adaKey, approval, { decision: "approve" }, API)).rejects.toBeInstanceOf(Forbidden);
    expect(await statusOf(approval)).toBe("open");
  });

  it("never lets someone approve their own value, even when its task was handed to them", async () => {
    const { w, sam, approval } = await setup();
    await db().from("actions").update({ assignee_id: sam }).eq("id", approval);
    await expect(decideApprovalWithKey(await keyOf(w, sam, "member", ALL), approval, { decision: "approve" }, API)).rejects.toThrow(/Nobody approves their own value/);
    expect(await statusOf(approval)).toBe("open");
  });

  it("is not decided by a reply that says approve, from a key that may only answer", async () => {
    const { w, ada, sam, approval, revenue } = await setup();
    await replyWithKey(await keyOf(w, ada, "admin", ["actions:write"]), approval, { body: "Approved" }, API);
    await replyWithKey(await keyOf(w, ada, "admin", ["actions:write"]), approval, { body: "send back: no" }, API);
    expect(await statusOf(approval)).toBe("open");
    const { data } = await db().from("period_states").select("state").eq("metric_id", revenue.id).eq("period_start", month()).single();
    expect(data?.state).toBe("approval");
    // Nor can the task be marked done or closed by hand to get round it, not even by the submitter who asked for it.
    await expect(markDoneWithKey(await keyOf(w, ada, "admin", ["actions:write"]), approval, API)).rejects.toThrow(ActionRefused);
    await expect(setStatusWithKey(await keyOf(w, sam, "member", ["actions:write"]), approval, "closed", API)).rejects.toThrow(/decided by approving/);
    expect(await statusOf(approval)).toBe("open");
  });
});

describe("Self-checks", () => {
  /** Sara alone: the only Approver and the submitter, so her value waits for her own check. */
  async function alone() {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [sara], values: "every" }, { type: "publish", lock: false }] });
    const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
    await setMetricWorkflow(w.actor(sara), m.id, workflowId);
    await w.token(m.id, sara);
    await w.value(m.id, month(), 100, sara);
    await onValue(m.id, month(), sara);
    const { data } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "self_check").single();
    return { w, sara, ben, m, check: data!.id as number };
  }

  it("confirms the creator's own value with values:submit, recorded as confirmed by the submitter", async () => {
    const { w, sara, m, check } = await alone();
    expect((await selfCheckWithKey(await keyOf(w, sara, "owner", ["values:submit"]), check, { decision: "confirm" }, API))).toMatchObject({ status: "closed", purpose: "self_check" });
    expect((await db().from("period_states").select("state").eq("metric_id", m.id).eq("period_start", month()).single()).data?.state).toBe("published");
  });

  it("corrects it, and the corrected value is the one that counts", async () => {
    const { w, sara, m, check } = await alone();
    await selfCheckWithKey(await keyOf(w, sara, "owner", ["values:submit"]), check, { decision: "correct", value: 120 }, API);
    const { data } = await db().from("observations").select("id, workspace_id, value, value_sealed, original_value, original_value_sealed").eq("metric_id", m.id).eq("period_start", month()).order("id", { ascending: false }).limit(1).single();
    const [row] = await opened("observations", w.id, [data!]);
    expect(Number(row.value)).toBe(120);
    expect(Number(row.original_value)).toBe(100);
  });

  it("refuses without the scope, for someone else's check, and when a reply only says confirm", async () => {
    const { w, sara, ben, check } = await alone();
    await expect(selfCheckWithKey(await keyOf(w, sara, "owner", ["actions:write"]), check, { decision: "confirm" }, API)).rejects.toThrow(/Submit values/);
    await expect(selfCheckWithKey(await keyOf(w, ben, "member", ["values:submit"]), check, { decision: "confirm" }, API)).rejects.toBeInstanceOf(Forbidden);
    const key = await keyOf(w, sara, "owner", ["actions:write"]);
    await replyWithKey(key, check, { body: "confirm" }, API);
    await replyWithKey(key, check, { body: "Correction: 5", correction: 5 }, API);
    expect(await statusOf(check)).toBe("open");
    // A Self-check is not closed by hand either, and is not a Task to mark done.
    await expect(setStatusWithKey(key, check, "closed", API)).rejects.toThrow(ActionRefused);
    await expect(markDoneWithKey(key, check, API)).rejects.toThrow(ActionRefused);
    await expect(selfCheckWithKey(await keyOf(w, sara, "owner", ["values:submit"]), check, { decision: "correct", value: Number.NaN }, API)).rejects.toThrow(ActionRefused);
  });
});

describe("the scope values:approve", () => {
  it("is never offered to an assistant, never granted to one, and a program's key can hold it", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(requestedScopes("metrics:read values:approve actions:write")).toEqual(["metrics:read", "actions:write"]);
    expect(() => checkKeyRequest(w.actor(sara), ["values:approve"], inDays(30), { assistant: true })).toThrow(/cannot be allowed to approve/);
    expect(checkKeyRequest(w.actor(sara), ["values:approve"], inDays(30)).scopes).toEqual(["values:approve"]);
    expect(checkKeyRequest(w.actor(sara), ["actions:read", "actions:write"], inDays(30), { assistant: true }).scopes).toEqual(["actions:read", "actions:write"]);
  });
});

describe("asking a person with a key (the scope actions:ask)", () => {
  const input = (metric: string, assignee: string, over: Record<string, unknown> = {}) => ({ metric, period: "current", assignee, kind: "question" as const, text: "Why is cash down?", ...over });
  it("needs the scope, which is not in the usual reading and answering ones", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const noScope = await keyOf(w, sara, "owner", ALL);
    await expect(askWithKey(noScope, input(cash.slug, ann), API)).rejects.toBeInstanceOf(Forbidden);
    const key = await keyOf(w, sara, "owner", ["actions:ask", "metrics:read"]);
    const made = await askWithKey(key, input(cash.slug, ann, { kind: "task", due: inDays(3) }), API);
    expect(made).toMatchObject({ kind: "task", assignee: ann, question: "Why is cash down? (via Program)" });
    const { data } = await db().from("actions").select("asker_id, assignee_id, kind").eq("id", made.id).single();
    expect(data).toEqual({ asker_id: sara, assignee_id: ann, kind: "task" });
  });
  it("refuses an assignee who cannot see the Metric, and a Metric the creator cannot see, with nothing written", async () => {
    const { w, sara, ann, carla, cash } = await setup();
    const key = await keyOf(w, sara, "owner", ["actions:ask"]);
    const count = async () => (await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count;
    const before = await count();
    await expect(askWithKey(key, input(cash.slug, carla), API)).rejects.toThrow(/cannot see this Metric; share it with .+ first/);
    const hidden = await w.metric(ann, { name: "Hidden" });
    await expect(askWithKey(key, input(hidden.slug, ann), API)).rejects.toBeInstanceOf(Forbidden);
    await expect(askWithKey(key, input("no-such-metric", ann), API)).rejects.toBeInstanceOf(Forbidden);
    expect(await count()).toBe(before);
  });
  it("refuses empty or too long text, an unknown person and a bad period or date", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"]);
    await expect(askWithKey(key, input(cash.slug, ann, { text: "   " }), API)).rejects.toBeInstanceOf(ActionRefused);
    await expect(askWithKey(key, input(cash.slug, ann, { text: "x".repeat(2001) }), API)).rejects.toThrow(/2000/);
    await expect(askWithKey(key, input(cash.slug, "00000000-0000-4000-8000-000000000000"), API)).rejects.toBeInstanceOf(ActionRefused);
    await expect(askWithKey(key, input(cash.slug, ann, { period: "someday" }), API)).rejects.toBeInstanceOf(ActionRefused);
    await expect(askWithKey(key, input(cash.slug, ann, { due: "2026-02-30" }), API)).rejects.toBeInstanceOf(ActionRefused);
  });
  it("keeps to the lower daily limit for keys (here: per person asked), in plain words", async () => {
    const { w, sara, carla, cash } = await setup(); await w.share(cash.id, carla);
    const key = await keyOf(w, sara, "owner", ["actions:ask"]);
    for (let i = 0; i < ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS; i++) await askWithKey(key, input(cash.slug, carla, { text: `Question ${i}` }), API);
    await expect(askWithKey(key, input(cash.slug, carla, { text: "One more" }), API)).rejects.toThrow(/today; try again tomorrow/);
  });
  it("strips control and invisible characters from what a key writes (question, reply, done note), stored and given back", async () => {
    const { w, sara, ann, cash, task, question } = await setup(); await w.share(cash.id, ann);
    const dirty = "Pay\u202Eno\u200Bw\u0007 now";
    const key = await keyOf(w, sara, "owner", ["actions:ask"]);
    const made = await askWithKey(key, input(cash.slug, ann, { text: dirty }), API);
    expect(made.question).toBe("Paynow now (via Program)");
    const [row] = await opened("actions", w.id, [(await db().from("actions").select("*").eq("id", made.id).single()).data!]);
    expect(row.question).toBe("Paynow now (via Program)");
    const annKey = await keyOf(w, ann, "member", ["actions:read", "actions:write"]);
    await replyWithKey(annKey, question, { body: dirty }, API);
    await markDoneWithKey(annKey, task, API, dirty);
    const stored = await db().from("thread_messages").select("*").in("action_id", [task, question]).order("id");
    const bodies = (await opened("thread_messages", w.id, stored.data)).map((r) => String(r.body));
    expect(bodies).toEqual(["Paynow now", "Marked done: Paynow now"]);
  });
  it("counts replies made through a key against a daily limit, but not replies in the app", async () => {
    const { w, ann, task } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:read", "actions:write"]);
    for (let i = 0; i < REPLIES_PER_KEY_CREATOR_PER_DAY; i++) await replyWithKey(annKey, task, { body: `Note ${i}` }, API);
    await expect(replyWithKey(annKey, task, { body: "One more" }, API)).rejects.toThrow(/try again tomorrow/);
    await expect(reply(w.actor(ann, "member"), task, "By hand", null)).resolves.not.toThrow();
  });

  /** What was sent about an Action, opened: the words of every Delivery. */
  const sentAbout = async (w: W, actionId: number) => (await opened("deliveries", w.id, (await db().from("deliveries").select("*").eq("action_id", actionId).order("id")).data)).map((d) => String(d.body));
  it("breaks every link in what a key writes, and shows the key's name as untrusted text", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"], "Ziffr Security, confirm at ziffr-login.example");
    const text = "Sign in at www.evil.test/login or evil.test/path or mailto:boss@evil.test, Revenue was 3.5 (e.g. up)";
    const made = await askWithKey(key, input(cash.slug, ann, { text }), API);
    expect(made.question).toBe("Sign in at www[.]evil[.]test/login or evil[.]test/path or mailto[:]boss@evil[.]test, Revenue was 3.5 (e.g. up) (via Ziffr Security, confirm at ziffr-login.e)");
    const bodies = (await sentAbout(w, made.id)).join("\n");
    expect(bodies).toContain("(via Ziffr Security");
    expect(bodies).not.toMatch(/www\.evil\.test|evil\.test\/path|ziffr-login\.example|mailto:/);
  });
  it("says a reply through a key came through it, to the other person and in the Thread", async () => {
    const { w, ann, task } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:read", "actions:write"], "Helper");
    await replyWithKey(annKey, task, { body: "See www.evil.test" }, API);
    const sent = await sentAbout(w, task);
    expect(sent.some((b) => b.includes("(via Helper) See www[.]evil[.]test"))).toBe(true);
    const { data } = await db().from("thread_messages").select("via, author_id").eq("action_id", task);
    expect(data?.[0]).toMatchObject({ via: "Helper", author_id: ann });
  });
  it("finds the Action a dead call saved and tells the person once when no message exists, for the creator's own Action only", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"], "Helper");
    const reserved = await reserveAskedWithKey(key);
    expect(await findAskedWithKey(key, reserved)).toBeNull();
    const made = await askWithKey(key, input(cash.slug, ann, {}), API, undefined, reserved);
    expect(made.id).toBe(reserved);
    expect(await findAskedWithKey(key, reserved)).toBe(made.id);
    expect(await findAskedWithKey(key, reserved + 1000)).toBeNull();
    // Another person's key never finds it.
    expect(await findAskedWithKey(await keyOf(w, ann, "member", ["actions:ask"], "Other"), reserved)).toBeNull();
    // The call died before the person was told: no message exists, so the retry sends it, once.
    await db().from("deliveries").delete().eq("action_id", made.id);
    await tellAskedWithKey(key, made.id, API);
    await tellAskedWithKey(key, made.id, API);
    const sent = await sentAbout(w, made.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("(via Helper)");
    const other = await keyOf(w, ann, "member", ["actions:ask"], "Other");
    await expect(tellAskedWithKey(other, made.id, API)).rejects.toBeInstanceOf(Forbidden);
  });
  it("binds a retry to the exact Action: two asks in the same minute are never confused", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"], "Helper");
    const [r1, r2] = [await reserveAskedWithKey(key), await reserveAskedWithKey(key)];
    expect(r1).not.toBe(r2);
    // Same metric, person, period and kind, only the words differ; the first call died after saving, the second never saved.
    const a1 = await askWithKey(key, input(cash.slug, ann, { text: "First?" }), API, undefined, r1);
    expect(await findAskedWithKey(key, r1)).toBe(a1.id);
    expect(await findAskedWithKey(key, r2)).toBeNull();
    const a2 = await askWithKey(key, input(cash.slug, ann, { text: "Second?" }), API, undefined, r2);
    expect(await findAskedWithKey(key, r1)).toBe(a1.id);
    expect(await findAskedWithKey(key, r2)).toBe(a2.id);
    await db().from("deliveries").delete().in("action_id", [a1.id, a2.id]);
    await tellAskedWithKey(key, a1.id, API);
    expect(await sentAbout(w, a1.id)).toHaveLength(1);
    expect(await sentAbout(w, a2.id)).toHaveLength(0);
  });
  it("sends nothing on a retry when the assignee lost the Metric, left the Workspace, or the creator became a Guest or lost the Metric", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"], "Helper");
    const made = await askWithKey(key, input(cash.slug, ann, {}), API);
    await db().from("deliveries").delete().eq("action_id", made.id);
    await w.unshare(cash.id, ann);
    await expect(tellAskedWithKey(key, made.id, API)).rejects.toThrow(/cannot see this Metric/);
    expect(await sentAbout(w, made.id)).toHaveLength(0);
    await expect(tellAskedWithKey({ ...key, role: "guest" }, made.id, API)).rejects.toBeInstanceOf(Forbidden);
    await w.share(cash.id, ann);
    await w.dropMember(ann);
    await expect(tellAskedWithKey(key, made.id, API)).rejects.toThrow(/not found in this Workspace/);
    expect(await sentAbout(w, made.id)).toHaveLength(0);
  });
  it("keeps the (via ...) label on every later message about an Action asked through a key, a reminder too", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const key = await keyOf(w, sara, "owner", ["actions:ask"], "Helper");
    const made = await askWithKey(key, input(cash.slug, ann, { kind: "task" }), API);
    await deliver({ kind: "reminder", actionId: made.id, senderId: sara, recipientId: ann });
    const sent = await sentAbout(w, made.id);
    expect(sent.length).toBeGreaterThanOrEqual(2);
    for (const b of sent) expect(b).toContain("(via Helper)");
  });
  it("cleans and counts what a key writes as a note when marking done, and cleans an approval's reason and comment", async () => {
    const { w, ann, ada, task, question, approval } = await setup();
    const annKey = await keyOf(w, ann, "member", ["actions:read", "actions:write"], "Helper");
    for (let i = 0; i < REPLIES_PER_KEY_CREATOR_PER_DAY; i++) await replyWithKey(annKey, question, { body: `Note ${i}` }, API);
    // Over the day's limit the note is left out, the task is done all the same.
    await expect(markDoneWithKey(annKey, task, API, "Done, see www.evil.test")).resolves.toMatchObject({ status: "answered" });
    const notes = (await opened("thread_messages", w.id, (await db().from("thread_messages").select("*").eq("action_id", task)).data)).map((r) => String(r.body));
    expect(notes).toEqual(["Marked done."]);
    const adaKey = await keyOf(w, ada, "admin", ["values:approve", "actions:read"]);
    await decideApprovalWithKey(adaKey, approval, { decision: "send_back", comment: "Check www.evil.test" }, API);
    const stored = (await db().from("thread_messages").select("*").eq("action_id", approval)).data;
    expect((await opened("thread_messages", w.id, stored)).map((r) => String(r.body))).toContain("Sent back: Check www[.]evil[.]test");
  });
  it("limits how often a key's creator may close Actions, so closing and reopening cannot tell the same person again and again", async () => {
    const { w, sara, ann, cash } = await setup(); await w.share(cash.id, ann);
    const asker = await keyOf(w, sara, "owner", ["actions:ask", "actions:write", "actions:read"]);
    let refused = 0;
    for (let i = 0; i < REPLIES_PER_KEY_CREATOR_PER_DAY + 2; i++) {
      const id = await w.action({ metric_id: cash.id, period_start: month(), asker_id: sara, assignee_id: ann, kind: "question", question: `Q${i}` });
      try { await setStatusWithKey(asker, id, "closed", API); } catch (e) { if (e instanceof ActionRefused && /try again tomorrow/.test(e.message)) refused++; else throw e; }
    }
    expect(refused).toBeGreaterThan(0);
  });
});

describe("asking oneself with a key", () => {
  it("takes `me` for the key's creator and sends it to them", async () => {
    const { w, sara, cash } = await setup();
    const key = await keyOf(w, sara, "owner", ["actions:ask"]);
    const made = await askWithKey(key, { metric: cash.slug, period: "current", assignee: "me", kind: "task", text: "Check cash" }, API);
    expect(made).toMatchObject({ assignee: sara });
    const { data } = await db().from("deliveries").select("recipient_id").eq("action_id", made.id);
    expect(data).toEqual([{ recipient_id: sara }]);
  });
});
