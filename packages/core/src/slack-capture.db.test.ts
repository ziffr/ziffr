// Values sent to the Slack app without being asked (spec 0077, ticket #1552), against the database and a fake Slack Web
// API: who may send one, the answer with Undo and with buttons, that a choice records once, what is never taken, the
// limit, and the open request the value answers.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { CAPTURE_OFF } from "./capture-chat";
import { CAPTURE_TURNS_PER_MINUTE, takeCaptureTurn } from "./capture-limit";
import { db } from "./db";
import { keepChange, pendingChange } from "./chat-act-state";
import { claimKeptMessage, listKeptMessages } from "./kept-messages";
import { NO_LONGER_OFFERED } from "./metric-offer";
import { finishSlackInstall, slackBot, startSlackInstall, type SlackBot } from "./slack-connection";
import { receiveSlackEvent, receiveSlackInteraction } from "./slack-inbound";
import { slackUserFor } from "./slack-people";
import { setQuickAdd } from "./workspace-settings";
import { getMetrics } from "./workspace-data";
import { workspaceToday } from "./workspace-clock";
import { fakeSlack } from "./test/fake-slack";
import { organisationIdOf, valuesOf, workspace } from "./test/db-fixtures";


// Open questions (spec 0119): the plan, the key and the Installation switch are mocked on; the loop is a fake that records its calls.
vi.mock("./feature-access", async (original) => ({ ...(await original<typeof import("./feature-access")>()), featureAccess: async (a: unknown, k: string) => k === "ask_with_own_key" ? { key: k, kind: "flag", value: true } : (await original<typeof import("./feature-access")>()).featureAccess(a as never, k as never) }));
vi.mock("./model-key", async (original) => ({ ...(await original<typeof import("./model-key")>()), modelKeyStatus: async () => ({ canManage: false, active: true }) }));
vi.mock("./ask-ziffr-switch", () => ({ askZiffrInstallationOn: async () => true }));
import { askAcknowledged } from "./ask-chat";
import { registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";
const OPEN_QUESTION = "What should we focus on next quarter given everything that happened lately";

let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  unregisterAskOwnKey(); for (const c of cleanups.splice(0)) await c(); });

const effects = { submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) } };
const mail = (who: string) => `${who}-${randomBytes(5).toString("hex")}@example.test`;
const eventId = () => `Ev${randomBytes(6).toString("hex").toUpperCase()}`;

async function connect(actor: Actor) {
  slack.newTeam();
  const state = new URL(await startSlackInstall(actor)).searchParams.get("state")!;
  expect(await finishSlackInstall(actor, { code: "code-1234567890", state })).toBe("connected");
  return (await slackBot(actor.workspaceId))!;
}

/** A workspace with Slack connected, Ann matched to a Slack user, submitting to a daily "Calories". */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner", { email: mail("sara") });
  const bot = await connect(w.actor(sara));
  /** A member matched to a Slack user of their own, by address. */
  const member = async (who: string) => {
    const email = mail(who);
    const person = await w.person("member", { email });
    const user = slack.user(email);
    expect(await slackUserFor(bot, person)).toMatchObject({ userId: user });
    return { person, user, channel: `D${user.slice(1)}` };
  };
  const ann = await member("ann");
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "slack"], submission_rule: "overwrite" });
  await w.token(m.id, ann.person);
  return { w, sara, bot, ann, member, m, actor: w.actor(ann.person, "member") };
}
type Who = { user: string; channel: string };

/** A message event in a direct message, outside a thread; `over` changes the message. */
const message = (bot: SlackBot, who: Who, text: string, over: Record<string, unknown> = {}) => ({
  type: "event_callback", team_id: bot.teamId, api_app_id: bot.appId, event_id: eventId(), event_time: Math.floor(Date.now() / 1000),
  event: { type: "message", channel_type: "im", channel: who.channel, user: who.user, text, ts: `${Math.floor(Date.now() / 1000)}.000200`, ...over },
});
const send = async (bot: SlackBot, who: Who, text: string, over: Record<string, unknown> = {}) => (await receiveSlackEvent(message(bot, who, text, over), effects)).outcome;

type Button = { action_id: string; value: string; text: { text: string } };
type Block = { type: string; text?: { type: string; text: string }; elements?: Button[] };
/** What the app said in a direct message, oldest first. */
const said = (channel: string) => slack.of("chat.postMessage").filter((c) => c.params.channel === channel).map((c) => {
  const blocks = (c.params.blocks ? JSON.parse(c.params.blocks) : []) as Block[];
  return { text: String(c.params.text), thread: c.params.thread_ts, ts: String(c.answer!.ts), blocks, buttons: blocks.flatMap((b) => b.elements ?? []) };
});
const last = (channel: string) => said(channel).at(-1)!;
/** A press of a button under one of the app's messages, by `who`, as Slack sends it. */
const press = (bot: SlackBot, who: Who, on: ReturnType<typeof last>, button: Button, over: { channel?: string; value?: string } = {}) => ({
  type: "block_actions", team: { id: bot.teamId }, api_app_id: bot.appId, user: { id: who.user }, trigger_id: `${Date.now()}.${randomBytes(6).toString("hex")}`,
  container: { type: "message", channel_id: over.channel ?? who.channel, message_ts: on.ts }, message: { blocks: on.blocks },
  actions: [{ action_id: button.action_id, value: over.value ?? button.value }],
});
const count = async (metricId: number) => (await valuesOf(metricId)).length;
const named = async (workspaceId: string, name: string) => (await getMetrics(workspaceId)).filter((m) => m.name === name);

describe("a change waiting for a plain yes lapses on every inbound path, not only an unasked message", () => {
  it("lapses with a thread reply, a forwarded message and a button press", async () => {
    const s = await setup();
    const keep = () => keepChange(s.actor, "slack", { actionId: 1, verb: "approve", body: "", language: "en" }, "0".repeat(32));
    const lapsed = async () => { expect(await pendingChange(s.actor, "slack")).toBeNull(); await keep(); };
    await keep();
    await send(s.bot, s.ann, "thanks", { thread_ts: "1700000000.000100" }); await lapsed();
    await send(s.bot, s.ann, "Calories 5", { attachments: [{ text: "forwarded" }] }); await lapsed();
    const note = { ts: "1700000000.000100", blocks: [], buttons: [] };
    await receiveSlackInteraction(press(s.bot, s.ann, note as never, { action_id: "unknown_button", value: "v", text: { text: "x" } }), effects); await lapsed();
    await send(s.bot, s.ann, "yes", { thread_ts: "1700000000.000100" });
    expect(await pendingChange(s.actor, "slack")).not.toBeNull();
  });
});

describe("a change waiting for a plain yes (spec 0119)", () => {
  it("lapses with any other message to the app, also one a sibling branch answers, and survives a plain yes", async () => {
    const s = await setup();
    const keep = () => keepChange(s.actor, "slack", { actionId: 1, verb: "approve", body: "", language: "en" }, "0".repeat(32));
    await keep();
    await send(s.bot, s.ann, "forget this");
    expect(await pendingChange(s.actor, "slack")).toBeNull();
    await keep();
    await send(s.bot, s.ann, "thanks a lot");
    expect(await pendingChange(s.actor, "slack")).toBeNull();
    await keep();
    await send(s.bot, s.ann, "yes");
    expect(await pendingChange(s.actor, "slack")).not.toBeNull();
  });
});

describe("thanks repeated without end (ticket #3259)", () => {
  it.each([1, 2])("fall silent beyond the quiet limit, with %i Workspaces", async (workspaces) => {
    const s = await setup();
    if (workspaces === 2) {
      const b = randomUUID();
      await db().from("workspaces").insert({ id: b, name: "Beta", organisation_id: await organisationIdOf(s.w.id), slack_used_at: new Date().toISOString() }).throwOnError();
      cleanups.push(async () => { await db().from("workspaces").delete().eq("id", b); });
      await db().from("memberships").insert({ workspace_id: b, user_id: s.ann.person, role: "member" }).throwOnError();
      await db().from("slack_links").insert({ workspace_id: b, person_id: s.ann.person, team_id: s.bot.teamId, slack_user_id: s.ann.user, matched_by: "code" }).throwOnError();
    }
    for (let i = 0; i < 14; i++) expect(["hint", "limited"]).toContain(await send(s.bot, s.ann, "thanks"));
    expect(said(s.ann.channel).map((m) => m.text)).toEqual(Array(10).fill("You are welcome."));
  });
});

describe("a value sent to the Slack app without being asked", () => {
  it("says the exact message to send where it could not take the words, naming only a Metric the person sends to", async () => {
    const s = await setup();
    await s.w.metric(s.sara, { name: "Payroll", period: "day", sources: ["web_form", "slack"] });
    await send(s.bot, s.ann, "today i had 1900 calories");
    expect(last(s.ann.channel).text).toMatch(/\nSend: Calories 1900$/);
    expect(await count(s.m.id)).toBe(0);
    // A Metric of someone else is never named, even where the words name it.
    await send(s.bot, s.ann, "the payroll was 5 today i think");
    expect(last(s.ann.channel).text).not.toContain("Payroll 5");
    await send(s.bot, s.ann, "undo please, that was wrong");
    expect(last(s.ann.channel).text).toBe("I have not changed anything.\nTo take back the last value you sent from this chat, send: undo");
    // The suggested words work.
    await send(s.bot, s.ann, "Calories 1900");
    expect(await count(s.m.id)).toBe(1);
    await send(s.bot, s.ann, "correct Calories to 1700 please");
    expect(last(s.ann.channel).text).toContain("To replace the value, send: Calories 1700");
    expect((await valuesOf(s.m.id)).map((o) => o.value)).toEqual([1900]);
    await send(s.bot, s.ann, "undo please");
    expect(last(s.ann.channel).text).toMatch(/^Undone: Calories/);
  });

  it("is recorded once per event, answered with the total and Undo, and taken back by its sender once", async () => {
    const s = await setup();
    const event = message(s.bot, s.ann, "Calories 900");
    expect(await receiveSlackEvent(event, effects)).toEqual({ outcome: "captured" });
    expect(await receiveSlackEvent(event, effects)).toEqual({ outcome: "duplicate" });
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[900, "slack", s.ann.person]]);
    const answer = last(s.ann.channel);
    expect(answer.text).toContain("Total now: ");
    expect(answer.thread).toBeUndefined();
    expect(answer.buttons.map((b) => b.text.text)).toEqual(["Undo"]);
    const [undo] = answer.buttons;
    // The press proves its presser again: nobody else takes it back, and nothing is done outside a direct message.
    const ben = await s.member("ben");
    const stranger = { user: slack.user(mail("stranger")), channel: s.ann.channel };
    expect(await receiveSlackInteraction(press(s.bot, stranger, answer, undo), effects)).toBe("wrong_user");
    expect(await receiveSlackInteraction(press(s.bot, ben, answer, undo), effects)).toBe("refused");
    expect(await receiveSlackInteraction(press(s.bot, s.ann, answer, undo, { channel: "C0123456789" }), effects)).toBe("ignored");
    expect(await receiveSlackInteraction(press(s.bot, s.ann, answer, undo, { value: "u:1:nonsense" }), effects)).toBe("ignored");
    expect(await count(s.m.id)).toBe(1);
    const pressed = press(s.bot, s.ann, answer, undo);
    expect(await receiveSlackInteraction(pressed, effects)).toBe("undone");
    expect(await receiveSlackInteraction(pressed, effects)).toBe("duplicate");
    expect(last(s.ann.channel).text).toMatch(/^Undone: Calories, .+ has no value again\.$/);
    // The button is gone, and the answer's own words stay.
    const updated = slack.of("chat.update").at(-1)!.params;
    expect(updated).toMatchObject({ channel: s.ann.channel, ts: answer.ts });
    expect(updated.blocks).not.toContain("button");
    expect(updated.text).toContain("Total now: ");
    expect(await receiveSlackInteraction(press(s.bot, s.ann, answer, undo), effects)).toBe("refused");
  });

  it("asks with buttons when unsure, and records the choice once however often it is pressed", async () => {
    const s = await setup();
    expect(await send(s.bot, s.ann, "900")).toBe("asked");
    expect(await count(s.m.id)).toBe(0);
    const asked = last(s.ann.channel);
    expect(asked.text).toContain("Which Metric is");
    expect(asked.buttons.map((b) => b.text.text)).toEqual(["Calories"]);
    const [choice] = asked.buttons;
    // Another person finds no such message of theirs.
    const ben = await s.member("ben");
    expect(await receiveSlackInteraction(press(s.bot, ben, asked, choice, { channel: ben.channel }), effects)).toBe("refused");
    expect(last(ben.channel).text).toBe("That message is no longer kept.");
    // A check of the words that does not fit is refused.
    expect(await receiveSlackInteraction(press(s.bot, s.ann, asked, choice, { value: choice.value.replace(/[0-9a-f]{8}$/, "00000000") }), effects)).toBe("refused");
    const both = await Promise.all([1, 2].map(() => receiveSlackInteraction(press(s.bot, s.ann, asked, choice), effects)));
    expect(both.sort()).toEqual(["captured", "refused"]);
    expect(await receiveSlackInteraction(press(s.bot, s.ann, asked, choice), effects)).toBe("refused");
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source])).toEqual([[900, "slack"]]);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("takes no pick while the kept message is being sent", async () => {
    const s = await setup();
    await send(s.bot, s.ann, "900");
    const asked = last(s.ann.channel);
    const [kept] = await listKeptMessages(s.actor);
    expect(await claimKeptMessage(s.actor, kept.id)).toMatchObject({ id: kept.id });
    expect(await receiveSlackInteraction(press(s.bot, s.ann, asked, asked.buttons[0]), effects)).toBe("refused");
    expect(last(s.ann.channel).text).toContain("being sent");
    expect(await count(s.m.id)).toBe(0);
  });

  it("answers the sender's own open request for that period, and closes the others' too: the number is in", async () => {
    const s = await setup();
    const ben = await s.member("ben");
    await s.w.token(s.m.id, ben.person);
    const today = await workspaceToday(s.w.id);
    for (const person of [s.ann.person, ben.person]) {
      const { error } = await db().from("prompts").insert({ workspace_id: s.w.id, metric_id: s.m.id, submitter_id: person, source: "web_form", text: "Calories?", period_start: today });
      expect(error).toBeNull();
    }
    expect(await send(s.bot, s.ann, "Calories 900")).toBe("captured");
    const { data } = await db().from("prompts").select("submitter_id, answered_at").eq("metric_id", s.m.id);
    expect(data!.filter((p) => p.answered_at !== null).map((p) => p.submitter_id).sort()).toEqual([s.ann.person, ben.person].sort());
  });

  it("is never taken from a channel, a group, an app, an edit, a thread or anything forwarded, shared or attached", async () => {
    const s = await setup();
    for (const over of [
      { channel_type: "channel" }, { channel_type: "group" }, { channel_type: "mpim" }, { bot_id: "B0123456789" }, { subtype: "message_changed" }, { subtype: "file_share" }, { user: s.bot.botUserId },
    ]) expect(await send(s.bot, s.ann, "Calories 900", over)).toBe("ignored");
    for (const over of [
      { attachments: [{ is_share: true, text: "Calories 900" }] }, { files: [{ id: "F1" }] }, { edited: { user: s.ann.user, ts: "1.1" } }, { app_id: "A0123456789" }, { bot_profile: {} },
    ]) expect(await send(s.bot, s.ann, "Calories 900", over)).toBe("hint");
    expect(await send(s.bot, s.ann, "/calories 900")).toBe("hint");
    expect(await send(s.bot, s.ann, "Calories 900", { thread_ts: "1700000000.000001" })).toBe("unknown_thread");
    expect(await count(s.m.id)).toBe(0);
  });

  it("is taken only from a Slack user whose match to a person still holds", async () => {
    const s = await setup();
    expect(await send(s.bot, { user: slack.user(mail("stranger")), channel: "D0STRANGER" }, "Calories 900")).toBe("hint");
    // The address the match was made by is no longer theirs here.
    await db().from("slack_links").update({ email: mail("old") }).eq("workspace_id", s.w.id).eq("person_id", s.ann.person);
    expect(await send(s.bot, s.ann, "Calories 900")).toBe("hint");
    // A link they made with a code holds while they are a member, and no longer.
    await db().from("slack_links").update({ matched_by: "code", email: null }).eq("workspace_id", s.w.id).eq("person_id", s.ann.person);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ann.person);
    expect(await send(s.bot, s.ann, "Calories 900")).toBe("hint");
    expect(last(s.ann.channel).text).toMatch(/^To answer, reply in the thread/);
    expect(await count(s.m.id)).toBe(0);
  });

  it("is answered with the hint where Quick add is off, and a button then records and creates nothing", async () => {
    const s = await setup();
    await send(s.bot, s.ann, "900");
    const asked = last(s.ann.channel);
    await send(s.bot, s.ann, "Weight 75");
    const offered = last(s.ann.channel);
    await setQuickAdd(s.w.actor(s.sara), false);
    expect(await send(s.bot, s.ann, "Calories 900")).toBe("hint");
    for (const on of [asked, offered]) {
      expect(await receiveSlackInteraction(press(s.bot, s.ann, on, on.buttons[0]), effects)).toBe("refused");
      expect(last(s.ann.channel).text).toBe(CAPTURE_OFF);
    }
    expect(await count(s.m.id)).toBe(0);
    expect(await named(s.w.id, "Weight")).toEqual([]);
    // Nothing was claimed or spent: with the switch on again the same buttons work.
    await setQuickAdd(s.w.actor(s.sara), true);
    expect(await receiveSlackInteraction(press(s.bot, s.ann, offered, offered.buttons[0]), effects)).toBe("captured");
    expect(await named(s.w.id, "Weight")).toHaveLength(1);
  });

  it("offers a new Metric, made only by its sender's Yes, and once", async () => {
    const s = await setup();
    expect(await send(s.bot, s.ann, "Weight 75")).toBe("asked");
    const offered = last(s.ann.channel);
    expect(offered.text).toContain("Create a new Metric “Weight”?");
    expect(offered.buttons.map((b) => b.text.text)).toEqual(["Yes, create it"]);
    const [yes] = offered.buttons;
    // Another person, another account, another place and altered words make nothing.
    const ben = await s.member("ben");
    const stranger = { user: slack.user(mail("stranger")), channel: s.ann.channel };
    expect(await receiveSlackInteraction(press(s.bot, stranger, offered, yes), effects)).toBe("wrong_user");
    expect(await receiveSlackInteraction(press(s.bot, ben, offered, yes, { channel: ben.channel }), effects)).toBe("refused");
    expect(await receiveSlackInteraction(press(s.bot, s.ann, offered, yes, { channel: "C0123456789" }), effects)).toBe("ignored");
    for (const value of [`${yes.value}x`, ` ${yes.value}`, yes.value.replace(/:0:/, ":100:"), yes.value.replace(/:[0-9a-f]{8}$/, ":zzzzzzzz")]) {
      expect(await receiveSlackInteraction(press(s.bot, s.ann, offered, yes, { value }), effects), value).toBe("ignored");
    }
    expect(await receiveSlackInteraction(press(s.bot, s.ann, offered, yes, { value: yes.value.replace(/[0-9a-f]{8}$/, "00000000") }), effects)).toBe("refused");
    expect(last(s.ann.channel).text).toBe(NO_LONGER_OFFERED);
    expect(await named(s.w.id, "Weight")).toEqual([]);

    const both = await Promise.all([1, 2].map(() => receiveSlackInteraction(press(s.bot, s.ann, offered, yes), effects)));
    expect(both.sort()).toEqual(["captured", "refused"]);
    expect(await receiveSlackInteraction(press(s.bot, s.ann, offered, yes), effects)).toBe("refused");
    const made = await named(s.w.id, "Weight");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ owner_id: s.ann.person });
    expect((await valuesOf(made[0].id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[75, "slack", s.ann.person]]);
    expect(said(s.ann.channel).map((m) => m.text)).toContain("Created the Metric “Weight”.");
    // Presses that came late were told no after the answer, so the answer is not the last message.
    expect(said(s.ann.channel).flatMap((m) => m.buttons.map((b) => b.text.text))).toEqual(["Yes, create it", "Undo"]);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("stops at the limit for the person and way", async () => {
    const s = await setup();
    await send(s.bot, s.ann, "900");
    const asked = last(s.ann.channel);
    const rows = Array.from({ length: CAPTURE_TURNS_PER_MINUTE }, () => ({ workspace_id: s.w.id, person_id: s.ann.person, way: "slack" }));
    expect((await db().from("capture_turns").insert(rows)).error).toBeNull();
    expect(await send(s.bot, s.ann, "Calories 900")).toBe("limited");
    expect(last(s.ann.channel).text).toContain("a lot at once");
    expect(await receiveSlackInteraction(press(s.bot, s.ann, asked, asked.buttons[0]), effects)).toBe("limited");
    expect(await count(s.m.id)).toBe(0);
    // Each way is counted by itself.
    expect(await takeCaptureTurn(s.actor, "telegram")).toBe(true);
  });
});

describe("a question to the Slack app", () => {
  it("is acknowledged at once, answered once as a message, and a Slack retry changes nothing", async () => {
    const s = await setup();
    const event = message(s.bot, s.ann, "how are we doing");
    const work: (() => Promise<void>)[] = [];
    const later = (w: () => Promise<void>) => { work.push(w); };
    expect(await receiveSlackEvent(event, { ...effects, later })).toEqual({ outcome: "taken" });
    expect(said(s.ann.channel)).toHaveLength(0);
    // Slack retries while the work is still running: the event is already claimed.
    expect(await receiveSlackEvent(event, { ...effects, later })).toEqual({ outcome: "duplicate" });
    for (const w of work) await w();
    expect(await receiveSlackEvent(event, { ...effects, later })).toEqual({ outcome: "duplicate" });
    expect(said(s.ann.channel)).toHaveLength(1);
    expect(last(s.ann.channel).text).toMatch(/Where you stand/);
  });
});

describe("an open question to the Slack app", () => {
  it("is acknowledged and answered in a direct message, and never runs the model for a channel message", async () => {
    const s = await setup();
    const hook = vi.fn(async (input: unknown) => { void input; return { kind: "answered" as const, text: "Because of the seasons." }; });
    registerAskOwnKey(hook);
    expect(await send(s.bot, s.ann, OPEN_QUESTION)).toBe("asked");
    expect(said(s.ann.channel).map((m) => m.text)).toEqual([askAcknowledged("en"), "Because of the seasons."]);
    expect(hook).toHaveBeenCalledTimes(1);
    await send(s.bot, { user: s.ann.user, channel: "C0123456789" }, OPEN_QUESTION, { channel_type: "channel", channel: "C0123456789" });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(said("C0123456789")).toEqual([]);
  });
});
