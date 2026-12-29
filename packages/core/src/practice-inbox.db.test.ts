// The Inbox of a Practice Workspace (spec 0129; GLOSSARY: Inbox, Practice Workspace), against the database: what Ziffr would
// send is kept and read there as an email or a chat, an answer is read as a real reply is and goes nowhere, and only the
// person it was made for may use it.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorOfKey, assertKeysAllowed, keysAllowed } from "./access-keys";
import { PracticeRefused } from "./practice";
import { db } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { hasInbox, listInbox, markInboxRead, replyInInbox, sendInboxChat } from "./practice-inbox";
import { sendPracticeSample } from "./practice-samples";
import { showPracticeMe } from "./practice-show";
import { makePracticeWorkspace } from "./practice-workspace";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const ENV = { ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: randomBytes(32).toString("base64") };
const saved: Record<string, string | undefined> = {};
beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) { saved[k] = process.env[k]; process.env[k] ??= v; }
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_showcase", "prototype_seed_goals"]) {
    expect((await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {})).error, fn).toBeNull();
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

/** A person with their own Practice Workspace copied from the demo, and another Workspace of theirs. */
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



describe("the Inbox", () => {
  it("keeps what Show me and a sample make, as email and as chat, and sends nothing", async () => {
    const p = await practice();
    const shown = await showPracticeMe(p.actor, "question");
    expect(shown.state).toBe("inbox");
    expect((await sendPracticeSample(p.actor, "roundup")).state).toBe("inbox");
    const mail = await listInbox(p.actor, "email");
    expect(mail.items.length).toBeGreaterThanOrEqual(2);
    expect(mail.items.every((i) => i.direction === "in" && i.channel === "email")).toBe(true);
    expect(mail.unread.email).toBe(mail.items.length);
    // Every message of the Workspace stayed in the Outbox: none was sent.
    const { data: sent } = await db().from("deliveries").select("mail_state").eq("workspace_id", p.id).in("mail_state", ["sending", "sent"]);
    expect(sent).toEqual([]);
    await markInboxRead(p.actor, mail.items[0]!.threadKey);
    expect((await listInbox(p.actor, "email")).unread.email).toBe(mail.items.length - 1);
    // Listing again copies nothing twice.
    expect((await listInbox(p.actor, "email")).items).toHaveLength(mail.items.length);
  });

  it("answers in the chat from Ziffr, and keeps both sides", async () => {
    const p = await practice();
    await sendInboxChat(p.actor, "help");
    const chat = (await listInbox(p.actor, "chat")).items;
    expect(chat[0]).toMatchObject({ direction: "out", body: "help" });
    expect(chat.some((i) => i.direction === "in")).toBe(true);
    await expect(sendInboxChat(p.actor, "   ")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(sendInboxChat(p.actor, "x".repeat(2001))).rejects.toBeInstanceOf(PracticeRefused);
  });

  it("takes a reply to a message, as an email reply is read, and nobody else's", async () => {
    const p = await practice();
    await sendPracticeSample(p.actor, "prompt").catch(() => {});
    const { data: d } = await db().from("deliveries").select("id").eq("workspace_id", p.id).eq("recipient_id", p.me).limit(1);
    if (!d?.length) return;
    const id = d[0]!.id as number;
    await listInbox(p.actor, "email");
    const done = await replyInInbox(p.actor, id, "12");
    expect(typeof done.outcome).toBe("string");
    const items = (await listInbox(p.actor, "email")).items.filter((i) => i.threadKey === String(id));
    expect(items.some((i) => i.direction === "out" && i.body === "12")).toBe(true);
    // A reply to a message of another person or Workspace is refused; so is a bad id.
    await expect(replyInInbox(p.actor, 0, "1")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(replyInInbox(p.actor, "x", "1")).rejects.toBeInstanceOf(PracticeRefused);
    const { data: claimed } = await db().from("inbound_emails").select("message_id").eq("delivery_id", id);
    expect(claimed!.every((c) => String(c.message_id).startsWith("practice-inbox:"))).toBe(true);
  });

  it("is only for the person the Workspace was made for", async () => {
    const p = await practice();
    expect(await hasInbox(p.actor)).toBe(true);
    expect(await hasInbox({ ...p.actor, workspaceId: p.home.id })).toBe(false);
    await expect(listInbox({ ...p.actor, key: { id: 1 } } as never, "email")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(listInbox({ ...p.actor, viaKey: true }, "email")).rejects.toBeInstanceOf(PracticeRefused);
    const other = await p.home.person("member");
    await expect(listInbox({ personId: other, workspaceId: p.id, role: "member" }, "email")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(sendInboxChat({ personId: other, workspaceId: p.id, role: "member" }, "help")).rejects.toBeInstanceOf(PracticeRefused);
    await expect(replyInInbox({ personId: other, workspaceId: p.id, role: "member" }, 1, "1")).rejects.toBeInstanceOf(PracticeRefused);
  });

  it("refuses sending and connecting from a Practice Workspace at the database too", async () => {
    const p = await practice();
    const { error } = await db().from("deliveries").insert({ workspace_id: p.id, recipient_id: p.me, kind: "test", connector: "slack", mail_state: "queued", subject: "x", body: "y" });
    // A queued message is turned into a kept one, or refused: never left to be sent.
    if (!error) {
      const { data } = await db().from("deliveries").select("mail_state").eq("workspace_id", p.id).eq("subject", "x");
      expect(data!.every((r) => r.mail_state === "outbox")).toBe(true);
    }
    const hook = await db().from("webhooks").insert({ workspace_id: p.id, url: "https://example.test/hook", created_by: p.me });
    expect(hook.error).not.toBeNull();
  });

  it("has no Access Keys, assistants or Feed Keys, and a key made there before does nothing", async () => {
    const p = await practice();
    await expect(assertKeysAllowed(p.id)).rejects.toBeInstanceOf(PracticeRefused);
    // What the screens that offer a Workspace for keys filter by: the same rule as the refusal.
    expect(await keysAllowed(p.id)).toBe(false);
    expect(await keysAllowed(p.home.id)).toBe(true);
    const { data: key } = await db().from("access_keys").insert({ workspace_id: p.id, created_by: p.me, name: "old", prefix: "zk_test", secret_hash: randomBytes(16).toString("hex"), scopes: ["metrics:read"], expires_on: "2099-01-01" }).select("id, workspace_id, created_by, scopes, expires_on, revoked_at, feed_id").maybeSingle();
    if (key) expect(await actorOfKey(key as Parameters<typeof actorOfKey>[0])).toBeNull();
  });
});
