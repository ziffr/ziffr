// Trying the chat apps alone, against the database and the fake Telegram (spec 0063; GLOSSARY: Practice Workspace,
// Prompt, Round-up, Alert): the copy of the demo gives the person work of their own, and each sample message goes to
// their own linked account and to nobody else. Refused anywhere else and before a way is switched on.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { PracticeRefused } from "./practice";
import { sendPracticeSample } from "./practice-samples";
import { switchPracticeWay } from "./practice-ways";
import { openRows } from "./sealed-columns";
import { makePracticeWorkspace } from "./practice-workspace";
import { setTelegramEnabled } from "./telegram-connection";
import { linkTelegramByCode, startTelegramLink } from "./telegram-people";
import { fakeTelegram } from "./test/fake-telegram";
import { workspace } from "./test/db-fixtures";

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

describe("sample messages", () => {
  it("has work of the person's own, and sends each sample to their own account alone", async () => {
    const p = await practice();
    const { data: tokens } = await db().from("tokens").select("metric_id").eq("workspace_id", p.id).eq("submitter_id", p.me).is("stands_in_for", null);
    expect(tokens!.length).toBeGreaterThanOrEqual(4);
    const { data: prompts } = await db().from("prompts").select("metric_id").eq("workspace_id", p.id).eq("submitter_id", p.me);
    expect(new Set(prompts!.map((r) => r.metric_id)).size).toBeGreaterThanOrEqual(4);
    const { data: actions } = await db().from("actions").select("kind, asker_id").eq("workspace_id", p.id).eq("assignee_id", p.me);
    expect(actions!.map((a) => a.kind)).toEqual(expect.arrayContaining(["question", "task"]));
    const { data: asked } = await db().from("actions").select("*").eq("workspace_id", p.id).eq("assignee_id", p.me).eq("kind", "question");
    const [question] = await openRows("actions", p.id, asked!);
    const { data: about } = await db().from("metrics").select("period").eq("id", asked![0]!.metric_id as number).single();
    expect(question!.question).toContain(`this ${about!.period as string}’s figure`);

    await expect(sendPracticeSample(p.actor, "prompt")).rejects.toThrow("Switch on a chat way to yourself first");
    await switchPracticeWay(p.actor, "telegram", true);
    await setTelegramEnabled(p.actor, true);
    const chat = Date.now() * 100 + 11;
    const start = new URL((await startTelegramLink(p.actor)).url).searchParams.get("start")!;
    expect(await linkTelegramByCode({ code: start, userId: chat, chatId: chat, chatType: "private" })).toMatchObject({ linked: true });
    const before = tg.calls.length;
    const sent = () => tg.calls.slice(before).filter((c) => c.method === "sendMessage");

    for (const [i, kind] of (["prompt", "roundup", "alert"] as const).entries()) {
      // Telegram takes one message a second to a chat: the earlier ones are set back so this one leaves at once.
      await db().from("telegram_sends").update({ sent_at: new Date(Date.now() - 5000).toISOString() }).eq("workspace_id", p.id).throwOnError();
      expect(await sendPracticeSample(p.actor, kind)).toMatchObject({ way: "telegram", state: "sent" });
      expect(sent()).toHaveLength(i + 1);
    }
    expect(sent().every((c) => Number(c.params.chat_id) === chat)).toBe(true);
    expect(String(sent().at(-1)!.params.text)).not.toMatch(/w1\./);
    const { data: out } = await db().from("deliveries").select("recipient_id, kind, answer_source, prompt_id").eq("workspace_id", p.id).eq("mail_state", "sent");
    expect(out!.every((d) => d.recipient_id === p.me)).toBe(true);
    expect(out!.find((d) => d.kind === "prompt")).toMatchObject({ answer_source: "telegram" });

    // A press that finds nothing to ask for, or comes from someone no longer an Installation Admin, uses no claim.
    const claims = async () => (await db().from("test_message_sends").select("*", { count: "exact", head: true }).eq("person_id", p.me)).count;
    const used = await claims();
    const { data: theirs } = await db().from("tokens").delete().eq("workspace_id", p.id).eq("submitter_id", p.me).select();
    await expect(sendPracticeSample(p.actor, "prompt")).rejects.toThrow("nothing to ask for");
    await db().from("tokens").insert(theirs!).throwOnError();
    await db().from("installation_admins").delete().eq("person_id", p.me).throwOnError();
    await expect(sendPracticeSample(p.actor, "roundup")).rejects.toThrow("while you are an Installation Admin");
    await db().from("installation_admins").insert({ person_id: p.me }).throwOnError();
    expect(await claims()).toBe(used);

    // The limit of every message to oneself: three by one way, and nothing more leaves.
    expect(await sendPracticeSample(p.actor, "roundup")).toMatchObject({ state: "limited" });
    expect(sent()).toHaveLength(3);
    await expect(sendPracticeSample(p.actor, "email")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(sendPracticeSample({ ...p.actor, key: { id: 1 } as never }, "roundup")).rejects.toBeInstanceOf(PracticeRefused);
    // The same person in an ordinary Workspace.
    await expect(sendPracticeSample({ ...p.actor, workspaceId: p.home.id }, "roundup")).rejects.toThrow(/Practice Workspace/);
  });
});
