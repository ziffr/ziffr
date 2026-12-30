// Values sent to the bot without being asked (spec 0077, ticket #1550), against the database and a fake Bot API: who
// may send one, the answer with Undo and with buttons, that a choice records once, the limit, and the open request the
// value answers.
import { rememberedTurn } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { captureValue } from "./capture";
import { CAPTURE_TURNS_PER_MINUTE, takeCaptureTurn } from "./capture-limit";
import { db } from "./db";
import { keepChange, pendingChange } from "./chat-act-state";
import { claimKeptMessage, listKeptMessages } from "./kept-messages";
import { setTelegramEnabled, TELEGRAM_COMMANDS } from "./telegram-connection";
import { receiveTelegramUpdate } from "./telegram-inbound";
import { setQuickAdd } from "./workspace-settings";
import { workspaceToday } from "./workspace-clock";
import { fakeTelegram } from "./test/fake-telegram";
import { valuesOf, workspace } from "./test/db-fixtures";


// Open questions (spec 0119): the plan, the key and the Installation switch are mocked on; the loop is a fake that records its calls.
vi.mock("./feature-access", async (original) => ({ ...(await original<typeof import("./feature-access")>()), featureAccess: async (a: unknown, k: string) => k === "ask_with_own_key" ? { key: k, kind: "flag", value: true } : (await original<typeof import("./feature-access")>()).featureAccess(a as never, k as never) }));
vi.mock("./model-key", async (original) => ({ ...(await original<typeof import("./model-key")>()), modelKeyStatus: async () => ({ canManage: false, active: true }) }));
vi.mock("./ask-ziffr-switch", () => ({ askZiffrInstallationOn: async () => true }));
import { askAcknowledged } from "./ask-chat";
import { registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";
const OPEN_QUESTION = "What should we focus on next quarter given everything that happened lately";

let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => { tg = await fakeTelegram(); });
afterAll(async () => { await tg.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  unregisterAskOwnKey(); for (const c of cleanups.splice(0)) await c(); });

const effects = { submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) } };

let next = Date.now() * 100 + 80;
const id = () => ++next;

/** A workspace with Telegram on, and Ann connected to it, submitting to a daily "Calories". */
async function setup(connected?: number) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  await setTelegramEnabled(w.actor(sara), true);
  const ann = await w.person("member");
  const user = connected ?? id();
  const connect = async (person: string, account: number) => {
    const { error } = await db().from("telegram_links").insert({ workspace_id: w.id, person_id: person, telegram_user_id: account, chat_id: account });
    expect(error).toBeNull();
  };
  await connect(ann, user);
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "telegram"], submission_rule: "overwrite" });
  await w.token(m.id, ann);
  const actor = w.actor(ann, "member");
  return { w, sara, ann, actor, user, m, connect };
}

/** A text message from `user` in their private chat; `over` changes the message. */
const text = (user: number, body: string, over: Record<string, unknown> = {}) => ({
  update_id: id(),
  message: { message_id: id() % 1_000_000, from: { id: user, is_bot: false, first_name: "Ann" }, chat: { id: user, type: "private" }, date: 0, text: body, ...over },
});
/** A press of a button by `user`, in their private chat. */
const press = (user: number, data: string, type = "private") => ({
  update_id: id(),
  callback_query: { id: `cq${id()}`, from: { id: user, is_bot: false, first_name: "Ann" }, message: { message_id: 1000, chat: { id: user, type }, date: 0 }, chat_instance: "1", data },
});
/** Takes one update. Earlier answers are aged first, so that the bot's own limit on answering plays no part here. */
const send = async (update: unknown) => {
  await db().from("telegram_updates").update({ received_at: new Date(Date.now() - 120_000).toISOString() }).gt("received_at", new Date(Date.now() - 60_000).toISOString());
  return receiveTelegramUpdate(update, effects);
};
const said = (chatId: number) => tg.of("sendMessage").filter((c) => c.params.chat_id === chatId).map((c) => ({
  text: String(c.params.text),
  buttons: ((c.params.reply_markup as { inline_keyboard?: { text: string; callback_data: string }[][] } | undefined)?.inline_keyboard ?? []).flat(),
}));
const last = (chatId: number) => said(chatId).at(-1)!;
const noticed = () => String(tg.of("answerCallbackQuery").at(-1)!.params.text ?? "");
const count = async (metricId: number) => (await valuesOf(metricId)).length;

describe("a change waiting for a plain yes (spec 0119)", () => {
  it("lapses with any other message at the bot, also one a sibling branch answers, and survives a plain yes", async () => {
    const s = await setup();
    const keep = () => keepChange(s.actor, "telegram", { actionId: 1, verb: "approve", body: "", language: "en" }, "0".repeat(32));
    await keep();
    await send(text(s.user, "forget this"));
    expect(await pendingChange(s.actor, "telegram")).toBeNull();
    await keep();
    await send(text(s.user, "thanks a lot"));
    expect(await pendingChange(s.actor, "telegram")).toBeNull();
    await keep();
    await send(text(s.user, "yes"));
    expect(await pendingChange(s.actor, "telegram")).not.toBeNull();
  });
});

describe("a change waiting for a plain yes lapses on every inbound path, not only an unasked message", () => {
  it("lapses with a forwarded message, a reply to a message of the bot, a command and a button press", async () => {
    const s = await setup();
    const keep = () => keepChange(s.actor, "telegram", { actionId: 1, verb: "approve", body: "", language: "en" }, "0".repeat(32));
    const lapsed = async () => { expect(await pendingChange(s.actor, "telegram")).toBeNull(); await keep(); };
    await keep();
    await send(text(s.user, "Calories 5", { forward_origin: { type: "user" } })); await lapsed();
    await send(text(s.user, "thanks", { reply_to_message: { message_id: 4242 } })); await lapsed();
    await send(text(s.user, "/help")); await lapsed();
    await send(press(s.user, "a:999999")); await lapsed();
    await send(text(s.user, "yes", { reply_to_message: { message_id: 4242 } }));
    expect(await pendingChange(s.actor, "telegram")).not.toBeNull();
  });
});

describe("a value sent to the bot without being asked", () => {
  it("is recorded, answered with the total and Undo, and taken back by it once", async () => {
    const s = await setup();
    expect(await send(text(s.user, "Calories 900"))).toBe("captured");
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[900, "telegram", s.ann]]);
    const answer = last(s.user);
    expect(answer.text).toContain("Total now: ");
    expect(answer.buttons.map((b) => b.text)).toEqual(["Undo"]);
    const undo = answer.buttons[0].callback_data;
    expect(Buffer.byteLength(undo)).toBeLessThanOrEqual(64);
    // Someone else's account takes nothing back, not even a connected colleague's.
    const ben = await s.w.person("member");
    const benUser = id();
    await s.connect(ben, benUser);
    expect(await send(press(id(), undo))).toBe("wrong_user");
    expect(await send(press(benUser, undo))).toBe("refused");
    expect(await send(press(s.user, undo, "group"))).toBe("ignored");
    expect(await send(press(s.user, undo))).toBe("undone");
    expect(last(s.user).text).toMatch(/^Undone: Calories, .+ has no value again\.$/);
    expect(await send(press(s.user, undo))).toBe("refused");
  });

  it("asks with buttons when unsure, and records the choice once however often it is pressed", async () => {
    const s = await setup();
    expect(await send(text(s.user, "900"))).toBe("asked");
    expect(await count(s.m.id)).toBe(0);
    const asked = last(s.user);
    expect(asked.text).toContain("Which Metric is");
    expect(asked.buttons.map((b) => b.text)).toEqual(["Calories"]);
    const choice = asked.buttons[0].callback_data;
    expect(Buffer.byteLength(choice)).toBeLessThanOrEqual(64);
    // Another person's account finds no such message of theirs.
    const ben = await s.w.person("member");
    const benUser = id();
    await s.connect(ben, benUser);
    expect(await send(press(benUser, choice))).toBe("refused");
    expect(noticed()).toBe("That message is no longer kept.");
    // A check of the words that does not fit is refused.
    expect(await send(press(s.user, choice.replace(/[0-9a-f]{8}$/, "00000000")))).toBe("refused");
    const both = await Promise.all([send(press(s.user, choice)), send(press(s.user, choice))]);
    expect(both.sort()).toEqual(["captured", "refused"]);
    expect(await send(press(s.user, choice))).toBe("refused");
    expect(await count(s.m.id)).toBe(1);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("offers no choice for a value of a message that was partly recorded, as it is not kept", async () => {
    const s = await setup();
    const weight = await s.w.metric(s.sara, { name: "Weight", unit: "kg", period: "day", sources: ["web_form", "telegram"] });
    await s.w.token(weight.id, s.ann);
    // The unit sets the second value apart: a bare number there might correct the first, and neither would be recorded.
    expect(await send(text(s.user, "Calories 900; 81 kg"))).toBe("captured");
    const unsure = said(s.user).find((a) => a.text.includes("Which Metric is"))!;
    expect(unsure.buttons).toEqual([]);
    expect(unsure.text).toContain("send this value again on its own");
    expect([await count(s.m.id), await count(weight.id)]).toEqual([1, 0]);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("holds the kept message for a pick that reaches the capture operation directly", async () => {
    const s = await setup();
    await send(text(s.user, "900"));
    const [kept] = await listKeptMessages(s.actor);
    expect(await claimKeptMessage(s.actor, kept.id)).toMatchObject({ id: kept.id });
    await expect(captureValue(s.actor, { message: "900", source: "telegram", pick: { metric: s.m.slug } }, effects.submission)).rejects.toThrow("being sent");
    expect(await count(s.m.id)).toBe(0);
  });

  it("answers the sender's own open request for that period, and closes the others' too: the number is in", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    await s.w.token(s.m.id, ben);
    const today = await workspaceToday(s.w.id);
    for (const person of [s.ann, ben]) {
      const { error } = await db().from("prompts").insert({ workspace_id: s.w.id, metric_id: s.m.id, submitter_id: person, source: "web_form", text: "Calories?", period_start: today });
      expect(error).toBeNull();
    }
    expect(await send(text(s.user, "Calories 900"))).toBe("captured");
    const { data } = await db().from("prompts").select("submitter_id, answered_at").eq("metric_id", s.m.id);
    expect(data!.filter((p) => p.answered_at !== null).map((p) => p.submitter_id).sort()).toEqual([s.ann, ben].sort());
  });

  it("is never taken from a group, a forwarded message, a command or an account nobody connected", async () => {
    const s = await setup();
    expect(await send(text(s.user, "Calories 900", { chat: { id: -100123, type: "group" } }))).toBe("ignored");
    expect(await send(text(s.user, "Calories 900", { chat: { id: -100123, type: "channel" } }))).toBe("ignored");
    expect(await send(text(s.user, "Calories 900", { forward_origin: { type: "user" } }))).toBe("hint");
    expect(await send(text(s.user, "Calories 900", { via_bot: { id: 1 } }))).toBe("hint");
    expect(await send(text(s.user, "/calories 900"))).toBe("hint");
    expect(await send(text(id(), "Calories 900"))).toBe("hint");
    expect(last(s.user).text).toMatch(/^To answer, reply to the message/);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ann);
    expect(await send(text(s.user, "Calories 900"))).toBe("hint");
    expect(await count(s.m.id)).toBe(0);
  });

  it("answers /ziffr through the router with the Round-up, never with a Metric the person may not see, and ignores a group", async () => {
    const s = await setup();
    const secret = await s.w.metric(s.sara, { name: "Secret margin" });
    await s.w.value(secret.id, "2020-01-01", 4321, s.sara);
    expect(TELEGRAM_COMMANDS.map((c) => c.command)).toContain("ziffr");
    for (const ask of ["/ziffr", "/ziffr week", "/ziffr my week", "/ziffr@ziffr_bot month"]) {
      expect(await send(text(s.user, ask))).toBe("asked");
      const said = last(s.user).text;
      expect(said).not.toMatch(/Secret margin|4321|find no number|reply to the message/);
    }
    expect(last(s.user).text).toMatch(/Round-up|Your week|Nothing/);
    expect(await count(s.m.id)).toBe(0);
    const before = tg.of("sendMessage").length;
    expect(await send(text(s.user, "/ziffr", { chat: { id: -100123, type: "group" } }))).toBe("ignored");
    expect(tg.of("sendMessage")).toHaveLength(before);
  });

  it("tells an account nobody linked only to link first, naming no Workspace or Metric", async () => {
    await setup();
    const stranger = id();
    expect(await send(text(stranger, "/ziffr"))).toBe("hint");
    const said = last(stranger).text;
    expect(said).toMatch(/^I do not know you yet\. Link your account first/);
    expect(said).not.toContain("Calories");
  });

  it("is answered with the hint where Quick add or Telegram is off", async () => {
    const s = await setup();
    await setQuickAdd(s.w.actor(s.sara), false);
    expect(await send(text(s.user, "Calories 900"))).toBe("hint");
    await setQuickAdd(s.w.actor(s.sara), true);
    await setTelegramEnabled(s.w.actor(s.sara), false);
    expect(await send(text(s.user, "Calories 900"))).toBe("hint");
    expect(await count(s.m.id)).toBe(0);
  });

  it("records nothing for an account connected in two workspaces that could take it", async () => {
    const s = await setup();
    const other = await setup(s.user);
    expect(await send(text(s.user, "Calories 900"))).toBe("hint");
    expect(last(s.user).text).toContain("more than one Workspace");
    expect((await count(s.m.id)) + (await count(other.m.id))).toBe(0);
  });

  it("stops at the limit for the person and way", async () => {
    const s = await setup();
    const rows = Array.from({ length: CAPTURE_TURNS_PER_MINUTE }, () => ({ workspace_id: s.w.id, person_id: s.ann, way: "telegram" }));
    expect((await db().from("capture_turns").insert(rows)).error).toBeNull();
    expect(await send(text(s.user, "Calories 900"))).toBe("limited");
    expect(await count(s.m.id)).toBe(0);
    // Each way is counted by itself.
    expect(await takeCaptureTurn(s.actor, "slack")).toBe(true);
    expect(await takeCaptureTurn(s.actor, "telegram")).toBe(false);
  });
});

describe("thanks and greetings (ticket #3259)", () => {
  it("get their fixed answer, also with several Workspaces and none chosen, while a number still gets the hint", async () => {
    const a = await setup();
    const b = await setup(a.user);
    expect(await send(text(a.user, "thanks"))).toBe("hint");
    expect(last(a.user).text).toBe("You are welcome.");
    expect(await send(text(a.user, "Hallo"))).toBe("hint");
    expect(last(a.user).text).not.toContain("Send the value in Ziffr");
    expect(last(a.user).text).toContain("What you can send me:");
    expect(await send(text(a.user, "Calories 900"))).toBe("hint");
    expect(last(a.user).text).toContain("Send the value in Ziffr");
    expect([await count(a.m.id), await count(b.m.id)]).toEqual([0, 0]);
  });

  it("take no capture turn", async () => {
    const s = await setup();
    for (let i = 0; i < CAPTURE_TURNS_PER_MINUTE; i++) await takeCaptureTurn(s.actor, "telegram");
    expect(await send(text(s.user, "thanks"))).toBe("hint");
    expect(last(s.user).text).toBe("You are welcome.");
  });

  it.each([1, 2])("fall silent beyond the quiet limit, with %i Workspaces", async (count) => {
    const s = await setup();
    if (count === 2) await setup(s.user);
    for (let i = 0; i < 14; i++) {
      // Only the limit a minute is under test: earlier updates are moved out of the limit a second.
      await db().from("telegram_updates").update({ received_at: new Date(Date.now() - 5_000).toISOString() }).eq("telegram_user_id", s.user);
      await receiveTelegramUpdate(text(s.user, "thanks"), effects);
    }
    expect(said(s.user).length).toBe(10);
  });
});

describe("\"Did you mean to record ...?\" (ticket #3259)", () => {
  const ask = async () => {
    const s = await setup();
    expect(await send(text(s.user, "Calories 900?"))).toBe("asked");
    expect(await count(s.m.id)).toBe(0);
    const asked = last(s.user);
    expect(asked.text).toBe("Did you mean to record 900 for Calories?");
    const [yes, no] = asked.buttons;
    expect([yes.text, no.text]).toEqual(["Yes, record it", "No, do not record it"]);
    return { s, yes: yes.callback_data, no: no.callback_data };
  };

  it("records the number on Yes, once", async () => {
    const { s, yes } = await ask();
    expect(await send(press(s.user, yes))).toBe("captured");
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[900, "telegram", s.ann]]);
    await send(press(s.user, yes));
    expect(await count(s.m.id)).toBe(1);
  });

  it("records nothing on No, also when Yes is pressed afterwards", async () => {
    const { s, yes, no } = await ask();
    await send(press(s.user, no));
    await send(press(s.user, yes));
    expect(await count(s.m.id)).toBe(0);
  });
});

describe("an open question to the Telegram bot", () => {
  it("is acknowledged and answered in the private chat, and never runs the model in a group", async () => {
    const s = await setup();
    const hook = vi.fn(async (input: unknown) => { void input; return { kind: "answered" as const, text: "Because of the seasons." }; });
    registerAskOwnKey(hook);
    expect(await send(text(s.user, OPEN_QUESTION))).toBe("asked");
    expect(said(s.user).map((m) => m.text)).toEqual([askAcknowledged("en"), "Because of the seasons."]);
    expect(hook).toHaveBeenCalledTimes(1);
    await send(text(s.user, OPEN_QUESTION, { chat: { id: -1001234567, type: "group" } }));
    expect(hook).toHaveBeenCalledTimes(1);
    expect(said(-1001234567)).toEqual([]);
  });
});

describe("\"forget this\" from an account in several Workspaces, none chosen (spec 0128)", () => {
  it.each([false, true])("erases in every one, and says nothing where one holds the person back (held: %s)", async (held) => {
    const a = await setup();
    const b = await setup(a.user);
    for (const s of [a, b]) await rememberedTurn(s.actor, "telegram");
    if (held) cleanups.push(await blockInOrganisationOf(b.w.id, b.ann));
    const before = said(a.user).length;
    await send(text(a.user, "forget this"));
    for (const s of [a, b]) expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
    expect(said(a.user)).toHaveLength(before + (held ? 0 : 1));
  });
});

describe("a plain message right after a Channel Test (spec 0129)", () => {
  const waiting = async (s: Awaited<ReturnType<typeof setup>>) => {
    await db().from("channel_tests").insert({ workspace_id: s.w.id, person_id: s.ann, channel: "telegram", state: "waiting", expires_at: new Date(Date.now() + 3_600_000).toISOString() }).throwOnError();
    return async () => (await db().from("channel_tests").select("state").eq("workspace_id", s.w.id).single()).data!.state;
  };

  it("\"forget this\" erases and is not taken as the test's reply", async () => {
    const s = await setup();
    await rememberedTurn(s.actor, "telegram");
    const state = await waiting(s);
    await send(text(s.user, "forget this"));
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
    expect(await state()).toBe("waiting");
  });

  it("is not taken or thanked for a sender who is held back", async () => {
    const s = await setup();
    const state = await waiting(s);
    cleanups.push(await blockInOrganisationOf(s.w.id, s.ann));
    expect(await send(text(s.user, "hello"))).not.toBe("replied");
    expect(await state()).toBe("waiting");
  });
});
