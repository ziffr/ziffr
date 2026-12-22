// Made-up people who answer, and "Show me" (owner decision 2026-12-21), against the database and the fake Telegram. Before: trying the chat apps alone, against the database and the fake Telegram (spec 0063; GLOSSARY: Practice Workspace,
// Prompt, Round-up, Alert): the copy of the demo gives the person work of their own, and each sample message goes to
// their own linked account and to nobody else. Refused anywhere else and before a way is switched on.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { PracticeRefused } from "./practice";
import { runPracticeAnswers, scheduleMadeUpAnswer, cannedAnswer } from "./practice-responsive";
import { showPracticeMe, showPracticeMeInOwn } from "./practice-show";
import { ask, reply } from "./questions";
import { saveWorkflow } from "./workflows";
import { deliverNotice } from "./deliveries";
import { switchPracticeWay } from "./practice-ways";
import { makePracticeWorkspace } from "./practice-workspace";
import { setTelegramEnabled } from "./telegram-connection";
import { linkTelegramByCode, startTelegramLink } from "./telegram-people";
import { fakeTelegram } from "./test/fake-telegram";
import { workspace } from "./test/db-fixtures";

// A lookup that fails at one chosen call, to see that asking never depends on the made-up answer.
const lookup = vi.hoisted(() => ({ calls: 0, failAt: 0 }));
vi.mock("./practice", async (orig) => {
  const real = await orig<typeof import("./practice")>();
  return { ...real, isPracticeWorkspace: async (ws: string) => { lookup.calls += 1; if (lookup.calls === lookup.failAt) throw new Error("lookup failed"); return real.isPracticeWorkspace(ws); } };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const ENV = { ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: randomBytes(32).toString("base64") };
const saved: Record<string, string | undefined> = {};
let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) { saved[k] = process.env[k]; process.env[k] ??= v; }
  tg = await fakeTelegram();
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_showcase", "prototype_seed_goals"]) {
    expect((await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {})).error, fn).toBeNull();
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
});
afterAll(async () => {
  await tg.stop();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

/** A person who is an Installation Admin with a verified address, and their own Practice Workspace copied from the demo. */
async function practice() {
  const home = await workspace("Home"); cleanups.push(home.cleanup);
  const mail = `admin-${randomUUID().slice(0, 8)}@example.test`;
  const me = await home.person("owner", { email: mail, signIn: true });
  const { data: profile } = await db().from("profiles").select("auth_user_id").eq("id", me).single();
  await db().auth.admin.updateUserById(profile!.auth_user_id as string, { email: mail, email_confirm: true });
  await db().from("installation_admins").insert({ person_id: me }).throwOnError();
  cleanups.push(async () => void (await db().from("installation_admins").delete().eq("person_id", me)));
  const id = await makePracticeWorkspace({ personId: me });
  cleanups.push(async () => void (await db().rpc("delete_practice_workspace", { p_workspace: id, p_person: me })));
  return { id, me, home, actor: { personId: me, workspaceId: id, role: "owner" as const } };
}


/** Turns Telegram on for the person's Practice Workspace and links their own chat. */
async function withTelegram(p: Awaited<ReturnType<typeof practice>>) {
  await switchPracticeWay(p.actor, "telegram", true);
  await setTelegramEnabled(p.actor, true);
  const chat = Date.now() * 100 + 12;
  const start = new URL((await startTelegramLink(p.actor)).url).searchParams.get("start")!;
  expect(await linkTelegramByCode({ code: start, userId: chat, chatId: chat, chatType: "private" })).toMatchObject({ linked: true });
  return chat;
}

/** A Metric the person sees, held by a made-up person. */
async function madeUpHolder(p: Awaited<ReturnType<typeof practice>>) {
  const { data } = await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", p.id).neq("submitter_id", p.me).is("stands_in_for", null).limit(1);
  return { metricId: data![0]!.metric_id as number, madeUp: data![0]!.submitter_id as string };
}

describe("made-up people respond", () => {
  it("answers a Question and finishes a Task after its moment, and only for the person's own asking", async () => {
    const p = await practice();
    const h = await madeUpHolder(p);
    const period = new Date().toISOString().slice(0, 10);
    const q = await ask(p.actor, { metricId: h.metricId, assigneeId: h.madeUp, period, text: "Why is this low?", kind: "question" });
    const t = await ask(p.actor, { metricId: h.metricId, assigneeId: h.madeUp, period, text: "Please add a note.", kind: "task", due: period });
    const { data: waiting } = await db().from("practice_replies").select("action_id, claimed_at").in("action_id", [q, t]);
    expect(waiting).toHaveLength(2);
    // Not yet due: nothing happens. Later: both are answered, once.
    expect(await runPracticeAnswers(new Date(Date.now() - 60_000))).toBe(0);
    expect(await runPracticeAnswers(new Date(Date.now() + 60_000))).toBe(2);
    expect(await runPracticeAnswers(new Date(Date.now() + 120_000))).toBe(0);
    const { data: after } = await db().from("actions").select("id, status").in("id", [q, t]);
    expect(after!.every((a) => a.status === "answered")).toBe(true);
    // A made-up person asking someone is not answered for, and nor is a real Workspace.
    expect(await scheduleMadeUpAnswer(p.id, q, h.madeUp, p.me)).toBe(false);
    expect(await scheduleMadeUpAnswer(p.home.id, q, p.me, h.madeUp)).toBe(false);
  });

  it("has a handful of varied canned answers", () => {
    expect(new Set([0, 1, 2, 3, 4, 5].map((i) => cannedAnswer("question", i))).size).toBeGreaterThanOrEqual(4);
    expect(new Set([0, 1, 2, 3].map((i) => cannedAnswer("task", i))).size).toBeGreaterThanOrEqual(3);
  });
});

describe("Show me", () => {
  it("is refused without a way, outside the person's own Practice Workspace and for another kind", async () => {
    const p = await practice();
    await expect(showPracticeMe(p.actor, "task")).rejects.toThrow("Switch on a chat way to yourself first");
    await expect(showPracticeMe({ ...p.actor, workspaceId: p.home.id }, "task")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(showPracticeMe({ ...p.actor, key: { id: 1 } as never }, "task")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(showPracticeMe(p.actor, "everything")).rejects.toBeInstanceOf(PracticeRefused);
  });

  it("makes a made-up person send the person a Task, a Question and a notice, on their own chat only", async () => {
    const p = await practice();
    const chat = await withTelegram(p);
    const before = tg.calls.length;
    for (const kind of ["task", "question"] as const) {
      await db().from("telegram_sends").update({ sent_at: new Date(Date.now() - 5000).toISOString() }).eq("workspace_id", p.id).throwOnError();
      expect(await showPracticeMe(p.actor, kind)).toMatchObject({ way: "telegram", state: "sent" });
    }
    const sent = tg.calls.slice(before).filter((c) => c.method === "sendMessage");
    expect(sent).toHaveLength(2);
    expect(sent.every((c) => Number(c.params.chat_id) === chat)).toBe(true);
    const { data: made } = await db().from("actions").select("kind, asker_id, assignee_id").eq("workspace_id", p.id).eq("assignee_id", p.me).neq("asker_id", p.me).order("id", { ascending: false }).limit(2);
    expect(made!.map((a) => a.kind).sort()).toEqual(["question", "task"]);
  });

  it("sends the value to approve by the chosen chat way, and works from the person's other Workspace, for their own only", async () => {
    const p = await practice();
    const chat = await withTelegram(p);
    const home = { personId: p.me, workspaceId: p.home.id, role: "owner" as const };
    // The made-up person's Metric is approved by the person (the demo's own Workflows name somebody else).
    const { metricId } = await madeUpHolder(p);
    const wf = await saveWorkflow(p.actor, null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [p.me], values: "every" }, { type: "publish", lock: false }] });
    await db().from("metrics").update({ workflow_id: null }).eq("workspace_id", p.id).neq("id", metricId).throwOnError();
    await db().from("metrics").update({ workflow_id: wf, sources: ["web_form"] }).eq("id", metricId).throwOnError();
    await db().from("telegram_sends").update({ sent_at: new Date(Date.now() - 5000).toISOString() }).eq("workspace_id", p.id).throwOnError();
    const before = tg.calls.length;
    const done = await showPracticeMeInOwn(home, p.id, "approval");
    expect(done).toMatchObject({ way: "telegram", state: "sent" });
    const sent = tg.calls.slice(before).filter((c) => c.method === "sendMessage");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((c) => Number(c.params.chat_id) === chat)).toBe(true);
    const { data: appr } = await db().from("deliveries").select("connector, recipient_id").eq("workspace_id", p.id).eq("kind", "task").order("id", { ascending: false }).limit(1);
    expect(appr![0]).toMatchObject({ connector: "telegram", recipient_id: p.me });
    // Another person's Practice Workspace, a key and a Workspace that is no Practice Workspace are refused.
    const other = await practice();
    await expect(showPracticeMeInOwn(home, other.id, "task")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(showPracticeMeInOwn(home, p.home.id, "task")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(showPracticeMeInOwn({ ...home, viaKey: true }, p.id, "task")).rejects.toBeInstanceOf(PracticeRefused);
  });

  it("asking neither fails nor repeats when the made-up lookup fails; the question is saved and sent once", async () => {
    const p = await practice();
    const { metricId, madeUp } = await madeUpHolder(p);
    const count = async () => (await db().from("actions").select("*", { count: "exact", head: true }).eq("workspace_id", p.id).eq("asker_id", p.me).eq("assignee_id", madeUp)).count;
    const input = { metricId, assigneeId: madeUp, period: "2026-01-01", text: "Hello?", kind: "question" as const };
    lookup.calls = 0; lookup.failAt = 0;
    await ask(p.actor, input);
    const n = lookup.calls;
    expect(n).toBeGreaterThan(0);
    const before = await count();
    lookup.calls = 0; lookup.failAt = n;
    await expect(ask(p.actor, input)).resolves.toEqual(expect.any(Number));
    lookup.failAt = 0;
    expect(await count()).toBe(before! + 1);
  });

  it("tells an own question to oneself only in a Practice Workspace, within the limit, and no other message to oneself", async () => {
    const p = await practice();
    const chat = await withTelegram(p);
    const { metricId } = await madeUpHolder(p);
    const before = tg.calls.length;
    const id = await ask(p.actor, { metricId, assigneeId: p.me, period: "2026-01-01", text: "Note to self", kind: "question", via: "telegram" });
    const sent = () => tg.calls.slice(before).filter((c) => c.method === "sendMessage");
    expect(sent().map((c) => Number(c.params.chat_id))).toEqual([chat]);
    // A reply in its Thread is not sent to oneself, and a notice of one's own doing is not either.
    await reply(p.actor, id, "A reply to myself", null);
    await deliverNotice(p.id, { recipientId: p.me, senderId: p.me, subject: "Webhook made", text: "You made a Webhook.", link: null });
    expect(sent()).toHaveLength(1);
    // The slot of the limit was taken: three more press-free asks reach the limit of three per window.
    for (let i = 0; i < 4; i++) await ask(p.actor, { metricId, assigneeId: p.me, period: "2026-01-01", text: `Again ${i}`, kind: "question", via: "telegram" });
    expect(sent().length).toBeLessThanOrEqual(3);
  });

  it("takes the slot of the limit before it looks for anything to show", async () => {
    const p = await practice();
    await withTelegram(p);
    await db().from("tokens").delete().eq("workspace_id", p.id).neq("submitter_id", p.me).throwOnError(); // nothing left that a made-up person could do
    const used = async () => (await db().from("test_message_sends").select("*", { count: "exact", head: true }).eq("workspace_id", p.id).eq("person_id", p.me)).count;
    const before = await used();
    await expect(showPracticeMe(p.actor, "task")).rejects.toBeInstanceOf(PracticeRefused);
    expect(await used()).toBe((before ?? 0) + 1);
  });

  it("sends a notice to oneself in a Practice Workspace and still not in an ordinary one", async () => {
    const p = await practice();
    await withTelegram(p);
    const count = async (ws: string) => (await db().from("deliveries").select("*", { count: "exact", head: true }).eq("workspace_id", ws).eq("recipient_id", p.me).eq("kind", "notice").eq("sender_id", p.me)).count;
    // Only Show me's own notice (it took its slot of the limit first) goes to oneself; any other notice to oneself does not.
    await deliverNotice(p.id, { recipientId: p.me, senderId: p.me, subject: "Webhook made", text: "You made a Webhook.", link: null });
    expect(await count(p.id)).toBe(0);
    await deliverNotice(p.id, { recipientId: p.me, senderId: p.me, subject: "To myself", text: "Asked myself.", link: null, shownInPractice: true });
    await deliverNotice(p.home.id, { recipientId: p.me, senderId: p.me, subject: "To myself", text: "Asked myself.", link: null, shownInPractice: true });
    expect(await count(p.id)).toBe(1);
    expect(await count(p.home.id)).toBe(0);
  });
});
