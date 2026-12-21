// The same Telegram or Slack account linked in a real Workspace and then in the person's Practice Workspace (spec 0063,
// #1271; GLOSSARY: Practice Workspace, Chat Connection, Current Workspace). Proves what happens to the real Workspace's
// messages: links are per Workspace, so linking in the Practice Workspace adds a link and moves or cuts nothing.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { chatWorkspacesOf } from "./chat-current-workspace";
import { chosenChatWorkspace } from "./chat-workspace-command";
import { db } from "./db";
import { sealSecret, slackBotContext } from "./secrets";
import { switchPracticeWay } from "./practice-ways";
import { setTelegramEnabled } from "./telegram-connection";
import { receiveTelegramUpdate } from "./telegram-inbound";
import { linkTelegramByCode, startTelegramLink } from "./telegram-people";
import { sendTelegramDelivery } from "./telegram-send";
import { fakeTelegram } from "./test/fake-telegram";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000 });
const MAIL = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => {
  for (const [k, v] of Object.entries(MAIL)) { saved[k] = process.env[k]; process.env[k] = v; }
  tg = await fakeTelegram();
});
afterAll(async () => {
  await tg.stop();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

let chats = Date.now() * 100 + 31;

/** One person with a real Workspace (Telegram on, the account linked) and a Practice Workspace (the way switched on). */
async function both() {
  const practice = await workspace("Practice", { practice: true }); cleanups.push(practice.cleanup);
  const mail = `me-${randomUUID().slice(0, 8)}@example.test`;
  const me = await practice.person("owner", { id: practice.practiceFor!, email: mail });
  const { data } = await db().auth.admin.createUser({ email: mail, email_confirm: true });
  cleanups.push(async () => void (await db().auth.admin.deleteUser(data.user!.id)));
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", me).throwOnError();
  await db().from("installation_admins").insert({ person_id: me }).throwOnError();
  cleanups.push(async () => void (await db().from("installation_admins").delete().eq("person_id", me)));
  const real = await workspace("Real"); cleanups.push(real.cleanup);
  await db().from("memberships").insert({ workspace_id: real.id, user_id: me, role: "owner" }).throwOnError();
  const inReal = real.actor(me); const inPractice = practice.actor(me);
  await setTelegramEnabled(inReal, true);
  const link = async (actor: Actor, id: number) => {
    const start = new URL((await startTelegramLink(actor)).url).searchParams.get("start")!;
    return linkTelegramByCode({ code: start, userId: id, chatId: id, chatType: "private" });
  };
  return { practice, real, me, inReal, inPractice, link };
}
const queue = async (workspaceId: string, recipient: string) => {
  const { data } = await db().from("deliveries").insert({ workspace_id: workspaceId, connector: "telegram", recipient_id: recipient, kind: "notice", subject: "Hello", body: "Hello", mail_state: "queued" }).select("id, mail_state").single();
  return data as { id: number; mail_state: string };
};
const messagesTo = (chat: number) => tg.calls.filter((c) => c.method === "sendMessage" && Number(c.params.chat_id) === chat);
const linksOf = async (chat: number) => ((await db().from("telegram_links").select("workspace_id, person_id").eq("telegram_user_id", chat)).data ?? []);

describe("the same Telegram account in a real Workspace and in the Practice Workspace", () => {
  it("is linked in both, and the real Workspace keeps its link and its messages", async () => {
    const t = await both();
    const chat = ++chats;
    expect(await t.link(t.inReal, chat)).toMatchObject({ linked: true });
    await switchPracticeWay(t.inPractice, "telegram", true);
    await setTelegramEnabled(t.inPractice, true);
    expect(await t.link(t.inPractice, chat)).toMatchObject({ linked: true });
    // Two links, one per Workspace: nothing was moved, dropped or taken over.
    expect((await linksOf(chat)).map((l) => l.workspace_id).sort()).toEqual([t.practice.id, t.real.id].sort());
    // The real Workspace still reaches the chat, and the Practice Workspace does too (its own, recorded account).
    const mineReal = await queue(t.real.id, t.me);
    expect(await sendTelegramDelivery(mineReal.id)).toBe("sent");
    // The bot paces its sends per second.
    await new Promise((r) => setTimeout(r, 1300));
    const minePractice = await queue(t.practice.id, t.me);
    expect(await sendTelegramDelivery(minePractice.id)).toBe("sent");
    expect(messagesTo(chat)).toHaveLength(2);
  });

  it("switching the Practice way off ends only the Practice link", async () => {
    const t = await both();
    const chat = ++chats;
    await t.link(t.inReal, chat);
    await switchPracticeWay(t.inPractice, "telegram", true);
    await setTelegramEnabled(t.inPractice, true);
    await t.link(t.inPractice, chat);
    await switchPracticeWay(t.inPractice, "telegram", false);
    expect((await linksOf(chat)).map((l) => l.workspace_id)).toEqual([t.real.id]);
    expect(await sendTelegramDelivery((await queue(t.real.id, t.me)).id)).toBe("sent");
  });

  it("records nothing for a value sent unasked until the person chooses with /workspace", async () => {
    const t = await both();
    const chat = ++chats;
    await t.link(t.inReal, chat);
    await switchPracticeWay(t.inPractice, "telegram", true);
    await setTelegramEnabled(t.inPractice, true);
    await t.link(t.inPractice, chat);
    const place = { app: "telegram" as const, within: [t.real.id, t.practice.id] };
    expect((await chatWorkspacesOf(t.inReal, place)).map((w) => w.id).sort()).toEqual([t.practice.id, t.real.id].sort());
    // The real inbound path, not the Current Workspace shown by /workspace: with none chosen, none is guessed.
    const outcome = await receiveTelegramUpdate({
      update_id: chats * 10,
      message: { message_id: 7, from: { id: chat, is_bot: false, first_name: "Me" }, chat: { id: chat, type: "private" }, date: 0, text: "900" },
    });
    expect(outcome).toBe("hint");
    expect(String(messagesTo(chat).at(-1)!.params.text)).toContain("Nothing was recorded");
    expect(await chosenChatWorkspace(t.inReal, place)).toBeNull();
  });
});

describe("Slack on a self-hosted Installation", () => {
  it("lets one Slack team answer to one Workspace only, so the Practice Workspace cannot take the real one's team", async () => {
    const a = await workspace("A"); const b = await workspace("B", { practice: true }); cleanups.push(a.cleanup, b.cleanup);
    const team = `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    const row = (workspace_id: string) => ({ workspace_id, team_id: team, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(workspace_id)), scopes: "chat:write" });
    // The Slack way is switched on in the Practice Workspace, so the database lets it hold an install at all.
    await db().from("practice_ways").insert({ workspace_id: b.id, way: "slack", switched_at: new Date().toISOString() }).throwOnError();
    expect((await db().from("slack_installations").insert(row(a.id))).error).toBeNull();
    expect((await db().from("slack_installations").insert(row(b.id))).error?.code).toBe("23505");
  });
});
