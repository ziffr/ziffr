// One's own Away dates (GLOSSARY: Away) against the database: the core operations for a person and an Access Key, and
// the chat words through the Telegram bot with a fake Bot API, including Undo and what is left alone.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import type { KeyActor } from "./actor";
import { AwayRefused, clearMyAway, myAway, restoreMyAway, setMyAway } from "./away";
import { pressAmong } from "./capture-chat";
import { db } from "./db";
import { setTelegramEnabled } from "./telegram-connection";
import { receiveTelegramUpdate } from "./telegram-inbound";
import { workspaceToday } from "./workspace-clock";
import { fakeTelegram } from "./test/fake-telegram";
import { valuesOf, workspace } from "./test/db-fixtures";

let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => { tg = await fakeTelegram(); });
afterAll(async () => { await tg.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const effects = { submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) } };
let next = Date.now() * 100 + 17;
const id = () => ++next;
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  await setTelegramEnabled(w.actor(sara), true);
  const ann = await w.person("member");
  const user = id();
  const { error } = await db().from("telegram_links").insert({ workspace_id: w.id, person_id: ann, telegram_user_id: user, chat_id: user });
  expect(error).toBeNull();
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "telegram"], submission_rule: "overwrite" });
  await w.token(m.id, ann);
  const today = await workspaceToday(w.id);
  return { w, sara, ann, user, m, today, actor: w.actor(ann, "member") };
}

const message = (user: number, body: string, over: Record<string, unknown> = {}) => ({
  update_id: id(),
  message: { message_id: id() % 1_000_000, from: { id: user, is_bot: false, first_name: "Ann" }, chat: { id: user, type: "private" }, date: 0, text: body, ...over },
});
const press = (user: number, data: string) => ({
  update_id: id(),
  callback_query: { id: `cq${id()}`, from: { id: user, is_bot: false, first_name: "Ann" }, message: { message_id: 1000, chat: { id: user, type: "private" }, date: 0 }, chat_instance: "1", data },
});
/** Takes one update. Earlier answers are aged first, so that the bot's own limit on answering plays no part here. */
const send = async (update: unknown) => {
  await db().from("telegram_updates").update({ received_at: new Date(Date.now() - 120_000).toISOString() }).gt("received_at", new Date(Date.now() - 60_000).toISOString());
  return receiveTelegramUpdate(update, effects);
};
const last = (chatId: number) => {
  const c = tg.of("sendMessage").filter((s) => s.params.chat_id === chatId).at(-1)!;
  return { text: String(c.params.text), buttons: ((c.params.reply_markup as { inline_keyboard?: { text: string; callback_data: string }[][] } | undefined)?.inline_keyboard ?? []).flat() };
};

describe("my own Away dates", () => {
  it("are set, read and cleared for the actor alone, and refuse dates that cannot be", async () => {
    const s = await setup();
    const [from, to] = [plus(s.today, 1), plus(s.today, 5)];
    const set = await setMyAway(s.actor, from, to);
    expect(set).toMatchObject({ away: { starts: from, ends: to }, previous: null, covered: 0, uncovered: ["Calories"] });
    expect(await myAway(s.actor)).toEqual({ starts: from, ends: to });
    expect(await myAway(s.w.actor(s.sara))).toBeNull();
    for (const [a, b] of [["2027-02-30", "2027-03-02"], [to, from], [plus(s.today, -3), plus(s.today, -1)], [from, plus(s.today, 500)]]) {
      await expect(setMyAway(s.actor, a, b)).rejects.toThrow(AwayRefused);
    }
    expect(await myAway(s.actor)).toEqual({ starts: from, ends: to });
    expect((await clearMyAway(s.actor)).previous).toEqual({ starts: from, ends: to });
    expect((await clearMyAway(s.actor)).previous).toBeNull();
  });

  it("need their own scope to change for an Access Key, and name Metrics only to a key that may read them", async () => {
    const s = await setup();
    const key = (...scopes: string[]) => ({ ...s.actor, key: { id: "00000000-0000-0000-0000-000000000000", scopes } }) as unknown as KeyActor;
    await expect(myAway(key("metrics:read"))).rejects.toThrow();
    await expect(setMyAway(key("actions:read"), s.today, s.today)).rejects.toThrow();
    await expect(clearMyAway(key("actions:read"))).rejects.toThrow();
    // Keys and connections made before away:write hold actions:write and gain nothing.
    await expect(setMyAway(key("actions:write"), s.today, s.today)).rejects.toThrow(/Set and clear my Away dates/);
    await expect(clearMyAway(key("actions:write"))).rejects.toThrow(/Set and clear my Away dates/);
    expect((await setMyAway(key("away:write"), s.today, s.today)).uncovered).toEqual([]);
    expect(await myAway(key("actions:read"))).toEqual({ starts: s.today, ends: s.today });
  });

  it("name the Access Key in the Audit Log when one sets or clears them", async () => {
    const s = await setup();
    const made = await createAccessKey(s.actor, { name: "Program", scopes: ["actions:read", "away:write"], expiresOn: plus(s.today, 30) });
    const key = (await actorForSecret(made.secret)) as KeyActor;
    await setMyAway(key, s.today, s.today);
    await clearMyAway(key);
    const { data } = await db().from("audit_events").select("kind, access_key_id").eq("workspace_id", s.w.id).like("kind", "away.%").order("id");
    expect(data).toEqual([{ kind: "away.set", access_key_id: Number(key.key.id) }, { kind: "away.cleared", access_key_id: Number(key.key.id) }]);
  });

  it("are put back only as dates that could be set, and only for an account that is one person", async () => {
    const s = await setup();
    const now = { starts: plus(s.today, 1), ends: plus(s.today, 2) };
    await setMyAway(s.actor, now.starts, now.ends);
    for (const bad of [{ starts: s.today, ends: plus(s.today, 500) }, { starts: now.ends, ends: now.starts }]) {
      expect(await restoreMyAway(s.actor, now, bad)).toBeNull();
    }
    const two = await pressAmong([s.actor, s.w.actor(s.sara)], { kind: "away", now, before: null, language: "en" }, { chat: "telegram", destination: String(s.user), sender: `telegram:${s.user}` }, effects.submission);
    expect(two).toEqual({ outcome: "ignored" });
    expect(await myAway(s.actor)).toEqual(now);
    // Dates that are over are never written again: putting them back leaves none.
    expect(await restoreMyAway(s.actor, now, { starts: plus(s.today, -3), ends: plus(s.today, -1) })).toMatchObject({ away: null });
    expect(await myAway(s.actor)).toBeNull();
  });

  it("are set, shown, cleared and undone from the bot, without recording a value", async () => {
    const s = await setup();
    const tomorrow = plus(s.today, 1);
    expect(await send(message(s.user, "/away tomorrow"))).toBe("asked");
    expect(await myAway(s.actor)).toEqual({ starts: tomorrow, ends: tomorrow });
    expect(last(s.user).text).toContain("No Stand-in, so you are still asked: Calories.");
    expect(last(s.user).buttons.map((b) => b.text)).toEqual(["Undo"]);
    expect(Buffer.byteLength(last(s.user).buttons[0].callback_data)).toBeLessThanOrEqual(64);

    expect(await send(message(s.user, "/away"))).toBe("asked");
    expect(last(s.user).text).toContain("You are away on ");

    expect(await send(message(s.user, "I’m back!"))).toBe("asked");
    expect(await myAway(s.actor)).toBeNull();
    const undo = last(s.user).buttons[0].callback_data;
    // An account nobody linked puts nothing back.
    expect(await send(press(id(), undo))).toBe("wrong_user");
    expect(await send(press(s.user, undo))).toBe("undone");
    expect(await myAway(s.actor)).toEqual({ starts: tomorrow, ends: tomorrow });
    // Once the dates are no longer what the change made, the button does nothing.
    expect(await send(press(s.user, undo))).toBe("refused");
    expect(await valuesOf(s.m.id)).toEqual([]);
  });

  it("leaves replies and messages that only contain the words alone", async () => {
    const s = await setup();
    await send(message(s.user, "I'm back", { reply_to_message: { message_id: 5 } }));
    await send(message(s.user, "/away tomorrow", { reply_to_message: { message_id: 5 } }));
    await send(message(s.user, "/away tomorrow", { forward_date: 1 }));
    await send(message(s.user, "I'm back to 500"));
    expect(await myAway(s.actor)).toBeNull();
  });
});
