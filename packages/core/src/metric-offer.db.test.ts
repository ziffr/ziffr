// A new Metric offered for a Quick add that matches none (spec 0077, ticket #1551), against the database and a fake Bot
// API: the offer and its yes, that a yes makes one private Metric once, who is offered nothing, and that the offer is
// checked again when the yes arrives.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { visibleMetricIds } from "./access";
import { captureValue } from "./capture";
import { CAPTURE_OFF } from "./capture-chat";
import { db } from "./db";
import { listKeptMessages } from "./kept-messages";
import { acceptMetricOffer, metricOffer, NO_LONGER_OFFERED } from "./metric-offer";
import { setTelegramEnabled } from "./telegram-connection";
import { receiveTelegramUpdate } from "./telegram-inbound";
import { getMetrics } from "./workspace-data";
import { setQuickAdd } from "./workspace-settings";
import { fakeTelegram } from "./test/fake-telegram";
import { valuesOf, workspace } from "./test/db-fixtures";

let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => { tg = await fakeTelegram(); });
afterAll(async () => { await tg.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const effects = { submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) } };

let next = Date.now() * 100 + 40;
const id = () => ++next;

/** A workspace with Telegram on, and Ann, a Member connected to it, submitting to a daily "Calories". */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  await setTelegramEnabled(w.actor(sara), true);
  const connect = async (person: string) => {
    const account = id();
    const { error } = await db().from("telegram_links").insert({ workspace_id: w.id, person_id: person, telegram_user_id: account, chat_id: account });
    expect(error).toBeNull();
    return account;
  };
  const ann = await w.person("member");
  const user = await connect(ann);
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "telegram"] });
  await w.token(m.id, ann);
  return { w, sara, ann, actor: w.actor(ann, "member"), user, m, connect };
}

const text = (user: number, body: string) => ({
  update_id: id(),
  message: { message_id: id() % 1_000_000, from: { id: user, is_bot: false, first_name: "Ann" }, chat: { id: user, type: "private" }, date: 0, text: body },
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
const last = (chatId: number) => tg.of("sendMessage").filter((c) => c.params.chat_id === chatId).map((c) => ({
  text: String(c.params.text),
  buttons: ((c.params.reply_markup as { inline_keyboard?: { text: string; callback_data: string }[][] } | undefined)?.inline_keyboard ?? []).flat(),
})).at(-1)!;
const noticed = () => String(tg.of("answerCallbackQuery").at(-1)!.params.text ?? "");
const metricsNamed = async (ws: string, name: string) => (await getMetrics(ws)).filter((m) => m.name === name);

describe("a new Metric offered for a value that matches none", () => {
  it("is made only by its sender's yes, private to them, once, and then holds the value", async () => {
    const s = await setup();
    expect(await send(text(s.user, "weight 75"))).toBe("asked");
    const offer = last(s.user);
    expect(offer.text).toContain("Create a new Metric “Weight”?");
    expect(offer.text).toContain("shared with nobody");
    expect(offer.buttons.map((b) => b.text)).toEqual(["Yes, create it"]);
    const yes = offer.buttons[0].callback_data;
    expect(Buffer.byteLength(yes)).toBeLessThanOrEqual(64);
    expect(await metricsNamed(s.w.id, "Weight")).toEqual([]);
    // Another person's account finds no such message of theirs, and altered words are refused.
    const ben = await s.w.person("member");
    const benUser = await s.connect(ben);
    expect(await send(press(benUser, yes))).toBe("refused");
    expect(await send(press(s.user, yes.replace(/[0-9a-f]{8}$/, "00000000")))).toBe("refused");
    expect(noticed()).toBe(NO_LONGER_OFFERED);
    expect(await metricsNamed(s.w.id, "Weight")).toEqual([]);

    const both = await Promise.all([send(press(s.user, yes)), send(press(s.user, yes))]);
    expect(both.sort()).toEqual(["captured", "refused"]);
    expect(await send(press(s.user, yes))).toBe("refused");
    const made = await metricsNamed(s.w.id, "Weight");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ owner_id: s.ann, period: "day", format: "number", unit: "", submission_rule: "overwrite" });
    expect((await valuesOf(made[0].id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[75, "telegram", s.ann]]);
    expect(last(s.user).text).toContain("Weight");
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", made[0].id);
    expect(tokens).toEqual([{ submitter_id: s.ann }]);
    expect((await db().from("prompts").select("id").eq("metric_id", made[0].id).throwOnError()).data).toEqual([]);
    expect((await db().from("shares").select("id").eq("workspace_id", s.w.id).eq("object_type", "metric").eq("object_id", made[0].id).throwOnError()).data).toEqual([]);
    // A Workspace Role grants no Metric: neither the Owner nor a colleague sees it.
    const all = await getMetrics(s.w.id);
    expect((await visibleMetricIds(s.w.id, s.sara, all)).has(made[0].id)).toBe(false);
    expect((await visibleMetricIds(s.w.id, ben, all)).has(made[0].id)).toBe(false);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("is offered to a Member who sends to no Metric yet, keeping the value's decimals", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const actor = s.w.actor(ben, "member");
    await captureValue(actor, { message: "Resting pulse: 61.5", source: "web_form" }, effects.submission);
    const [kept] = await listKeptMessages(actor);
    const offer = (await metricOffer(actor, kept.id, 0))!;
    expect(offer).toMatchObject({ name: "Resting pulse", value: 61.5, words: "Resting pulse: 61.5" });
    // Nobody else is offered anything for it, and a key is offered nothing.
    expect(await metricOffer(s.actor, kept.id, 0)).toBeNull();
    expect(await metricOffer({ ...actor, key: { id: 1 } as never }, kept.id, 0)).toBeNull();
    const yes = { keptId: kept.id, part: 0, words: offer.words, source: "web_form" } as const;
    await expect(acceptMetricOffer(s.actor, yes, effects.submission)).rejects.toThrow("no longer kept");
    const { metric, parts } = await acceptMetricOffer(actor, yes, effects.submission);
    expect(parts.map((p) => p.kind)).toEqual(["recorded"]);
    const [made] = (await getMetrics(s.w.id)).filter((m) => m.slug === metric.slug);
    expect(made.decimals).toBe(1);
    expect((await valuesOf(made.id)).map((o) => o.value)).toEqual([61.5]);
    await expect(acceptMetricOffer(actor, yes, effects.submission)).rejects.toThrow("no longer kept");
  });

  it("makes nothing for a second kept message once the first yes made the Metric", async () => {
    const s = await setup();
    await send(text(s.user, "Weight 75"));
    const first = last(s.user).buttons[0].callback_data;
    await send(text(s.user, "Weight 76"));
    const second = last(s.user).buttons[0].callback_data;
    expect(await send(press(s.user, first))).toBe("captured");
    expect(await send(press(s.user, second))).toBe("refused");
    expect(noticed()).toBe(NO_LONGER_OFFERED);
    expect(await metricsNamed(s.w.id, "Weight")).toHaveLength(1);
  });

  it("is not offered for a sentence, a day in the words, a unit, or a Metric the sender sees", async () => {
    const s = await setup();
    const seen = await s.w.metric(s.sara, { name: "Revenue", period: "day" });
    await db().from("shares").insert({ workspace_id: s.w.id, object_type: "metric", object_id: seen.id, user_id: s.ann, role: "viewer" }).throwOnError();
    // A positive control first, so that the absences below say something.
    await captureValue(s.actor, { message: "Weight 75", source: "telegram" }, effects.submission);
    const [control] = await listKeptMessages(s.actor);
    expect(await metricOffer(s.actor, control.id, 0)).not.toBeNull();
    for (const message of ["Revenue 100", "weight yesterday 75", "please call me back at around 5", "Weight 75 kg", "route 66: 12", "75", "https://example.com 5"]) {
      await captureValue(s.actor, { message, source: "telegram" }, effects.submission);
      const kept = (await listKeptMessages(s.actor)).find((k) => k.message === message);
      if (kept) expect(await metricOffer(s.actor, kept.id, 0), message).toBeNull();
    }
  });

  it("is not offered to a Guest or a Contact, whatever role the caller claims", async () => {
    const s = await setup();
    const guest = await s.w.person("guest");
    const contact = await s.w.contact({ email: `c-${id()}@contact.invalid` });
    for (const person of [guest, contact]) {
      await s.w.token(s.m.id, person);
      const actor = s.w.actor(person, "owner");
      await captureValue(actor, { message: "Weight 75", source: "web_form" }, effects.submission);
      const [kept] = await listKeptMessages(actor);
      expect(await metricOffer(actor, kept.id, 0)).toBeNull();
      await expect(acceptMetricOffer(actor, { keptId: kept.id, part: 0, words: "Weight 75", source: "web_form" }, effects.submission)).rejects.toThrow(NO_LONGER_OFFERED);
    }
    expect(await metricsNamed(s.w.id, "Weight")).toEqual([]);
  });

  it("is not offered past a Trial Limit or the Workspace Limit", async () => {
    const trial = await setup();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", trial.w.id).throwOnError();
    await send(text(trial.user, "Weight 75"));
    expect(last(trial.user).buttons.map((b) => b.text)).toEqual(["Yes, create it"]);
    // As many Metrics as a trial holds: the database refuses the next, and no offer is made for it.
    let full = false;
    for (let i = 0; i < 200 && !full; i++) full = await trial.w.metric(trial.sara, { name: `Filler ${i}` }).then(() => false, () => true);
    expect(full).toBe(true);
    await send(text(trial.user, "Weight 76"));
    expect(last(trial.user).buttons).toEqual([]);

    const sized = await setup();
    await db().from("workspace_limits").upsert({ workspace_id: sized.w.id, metrics: 1, set_by: "installation_admin" }).throwOnError();
    await send(text(sized.user, "Weight 75"));
    expect(last(sized.user).buttons).toEqual([]);
  });

  it("makes and records nothing by a button once Quick add is off", async () => {
    const s = await setup();
    await send(text(s.user, "900"));
    const choice = last(s.user).buttons[0].callback_data;
    await send(text(s.user, "Weight 75"));
    const yes = last(s.user).buttons[0].callback_data;
    await setQuickAdd(s.w.actor(s.sara), false);
    for (const data of [choice, yes]) {
      expect(await send(press(s.user, data))).toBe("refused");
      expect(noticed()).toBe(CAPTURE_OFF);
    }
    expect(await valuesOf(s.m.id)).toEqual([]);
    expect(await metricsNamed(s.w.id, "Weight")).toEqual([]);
    // A positive control: with the switch on again, both buttons still work.
    await setQuickAdd(s.w.actor(s.sara), true);
    expect(await send(press(s.user, choice))).toBe("captured");
    expect(await send(press(s.user, yes))).toBe("captured");
    expect(await valuesOf(s.m.id)).toHaveLength(1);
    expect(await metricsNamed(s.w.id, "Weight")).toHaveLength(1);
  });

  it("is checked again when the yes arrives", async () => {
    const s = await setup();
    await send(text(s.user, "Weight 75"));
    const yes = last(s.user).buttons[0].callback_data;
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.w.id).eq("user_id", s.ann).throwOnError();
    expect(await send(press(s.user, yes))).toBe("refused");
    expect(noticed()).toBe(NO_LONGER_OFFERED);
    expect(await metricsNamed(s.w.id, "Weight")).toEqual([]);
  });
});
