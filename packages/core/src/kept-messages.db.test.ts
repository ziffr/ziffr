// Kept Messages against the database (spec 0077, "Capture"; GLOSSARY: Kept Message): what is kept and what is not, that
// only the sender sees, finishes or discards one, that a value is never sent twice from it, and when it goes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { captureValue, type CaptureInput } from "./capture";
import { db } from "./db";
import { finishKeptMessage } from "./kept-message-finish";
import { discardKeptMessage, KEPT_DAYS, KEPT_MESSAGES, listKeptMessages, purgeExpiredKeptMessages, settleKeptMessage } from "./kept-messages";
import { updateMetricDetails } from "./metrics";
import { isSealed, workspaceCipher } from "./workspace-keys";
import { setQuickAdd } from "./workspace-settings";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

const quiet = { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };

/** A sender who submits to "Calories", to two Metrics both known as "run" and two both known as "swim"; "Payroll" is
 * someone else's. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const sender = await w.person("member");
  const other = await w.person("member");
  const make = async (name: string, known: string[] = [], submitter = sender) => {
    const m = await w.metric(owner, { name, period: "day", sources: ["slack", "web_form"], submission_rule: "overwrite" });
    if (known.length) await updateMetricDetails(w.actor(owner), m.id, { name, otherNames: known });
    await w.token(m.id, submitter);
    return m;
  };
  const calories = await make("Calories");
  const distance = await make("Running distance", ["run"]);
  const time = await make("Running time", ["run"]);
  const laps = await make("Swimming laps", ["swim"]);
  await make("Swimming time", ["swim"]);
  const payroll = await make("Payroll", [], other);
  const mine = w.actor(sender, "member");
  const say = async (message: string, over: Partial<CaptureInput> = {}, actor: Actor = mine) =>
    (await captureValue(actor, { message, source: "slack", sender: "U1", ...over }, quiet)).parts;
  const finish = async (id: string, pick?: CaptureInput["pick"], actor: Actor = mine) =>
    (await finishKeptMessage(actor, id, { source: "web_form", pick }, quiet)).parts;
  const values = async (metricId: number) => (await db().from("observations").select("id").eq("workspace_id", w.id).eq("metric_id", metricId)).data?.length ?? 0;
  const rows = async () => (await db().from("kept_messages").select("words, kept_at").eq("workspace_id", w.id).throwOnError()).data!;
  return { w, owner, sender, other, calories, distance, time, laps, payroll, mine, say, finish, values, rows };
}

describe("what is kept", () => {
  it("keeps a message with no match, an unplaced word or a choice to make", async () => {
    const s = await setup();
    for (const message of ["Payroll 5", "Calories about 900", "run 5"]) await s.say(message);
    const kept = await listKeptMessages(s.mine);
    expect(kept.map((k) => k.message).sort()).toEqual(["Calories about 900", "Payroll 5", "run 5"]);
    expect(kept[0]).toMatchObject({ way: "slack", done: [] });
    expect(Date.parse(kept[0].until) - Date.parse(kept[0].keptAt)).toBe(KEPT_DAYS * 86_400_000);
  });

  it("keeps what someone who submits to nothing sends", async () => {
    const s = await setup();
    const idle = s.w.actor(await s.w.person("member"), "member");
    await s.say("Calories 900", {}, idle);
    expect(await listKeptMessages(idle)).toMatchObject([{ message: "Calories 900" }]);
  });

  it("keeps nothing that went in, must be written again, or comes while Quick add is off", async () => {
    const s = await setup();
    await s.say("Calories 900");
    await s.say("Calories");
    await s.say(`Payroll ${"9".repeat(600)}`);
    // One value in, one to choose: the message did record something.
    await s.say("Calories 900, run 5");
    await setQuickAdd(s.w.actor(s.owner), false);
    await s.say("Payroll 5");
    expect(await s.rows()).toEqual([]);
  });

  it("keeps one copy, sealed where the Workspace seals", async () => {
    const s = await setup();
    await s.say("Payroll 5");
    const [first] = await s.rows();
    await s.say("Payroll 5");
    const rows = await s.rows();
    expect(rows).toHaveLength(1);
    // Sending it again does not make it wait longer.
    expect(rows[0].kept_at).toBe(first.kept_at);
    const { sealing } = await workspaceCipher(s.w.id);
    expect(isSealed(rows[0].words as string)).toBe(sealing);
  });

  it("holds a limited number for one person, and drops the oldest", async () => {
    const s = await setup();
    for (let i = 0; i <= KEPT_MESSAGES; i++)
      await settleKeptMessage(s.mine, { message: `unknown ${i}`, way: "slack", picked: false, values: 1 }, [{ part: 0, words: "", kind: "no_match" }]);
    const kept = await listKeptMessages(s.mine);
    expect(kept).toHaveLength(KEPT_MESSAGES);
    expect(kept.map((k) => k.message)).not.toContain("unknown 0");
  });
});

describe("whose it is", () => {
  it("is seen, finished and discarded by its sender alone, whatever another's role", async () => {
    const s = await setup();
    await s.say("run 5");
    const [kept] = await listKeptMessages(s.mine);
    for (const actor of [s.w.actor(s.owner, "owner"), s.w.actor(s.other, "admin"), s.w.actor(s.other, "member")]) {
      expect(await listKeptMessages(actor)).toEqual([]);
      await discardKeptMessage(actor, kept.id);
      await expect(s.finish(kept.id, { metric: s.time.slug }, actor)).rejects.toThrow("no longer kept");
    }
    const key = { ...s.mine, key: { id: "k", scopes: [] } } as unknown as Actor;
    await expect(listKeptMessages(key)).rejects.toThrow(Forbidden);
    await expect(discardKeptMessage(key, kept.id)).rejects.toThrow(Forbidden);
    await expect(s.finish(kept.id, undefined, key)).rejects.toThrow(Forbidden);
    expect(await listKeptMessages(s.mine)).toHaveLength(1);
    expect(await s.values(s.time.id)).toBe(0);
    await discardKeptMessage(s.mine, "x' or 1=1");
    await discardKeptMessage(s.mine, kept.id);
    expect(await s.rows()).toEqual([]);
  });
});

describe("finishing", () => {
  it("records the chosen value once and removes the message", async () => {
    const s = await setup();
    await s.say("run 5");
    const [kept] = await listKeptMessages(s.mine);
    expect(await s.finish(kept.id, { metric: s.time.slug })).toMatchObject([{ kind: "recorded", value: 5 }]);
    expect(await s.rows()).toEqual([]);
    await expect(s.finish(kept.id, { metric: s.time.slug })).rejects.toThrow("no longer kept");
    expect(await s.values(s.time.id)).toBe(1);
  });

  it("records once when asked twice at the same moment", async () => {
    const s = await setup();
    await s.say("run 5");
    const [kept] = await listKeptMessages(s.mine);
    const both = await Promise.allSettled([s.finish(kept.id, { metric: s.time.slug }), s.finish(kept.id, { metric: s.distance.slug })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await s.values(s.time.id)) + (await s.values(s.distance.id))).toBe(1);
  });

  it("goes when the choice is made where the message came from", async () => {
    const s = await setup();
    await s.say("run 5");
    await s.say("run 5", { pick: { metric: s.time.slug } });
    expect(await s.rows()).toEqual([]);
  });

  it("stays until every value is sent, and sends none a second time", async () => {
    const s = await setup();
    await s.say("run 5, swim 3");
    const [kept] = await listKeptMessages(s.mine);
    const first = { part: 0, words: "run 5", metric: s.time.slug };
    expect(await s.finish(kept.id, first)).toMatchObject([{ kind: "recorded" }]);
    expect(await listKeptMessages(s.mine)).toMatchObject([{ id: kept.id, done: [0] }]);
    await expect(s.finish(kept.id, first)).rejects.toThrow("sent already");
    await expect(s.finish(kept.id)).rejects.toThrow("Choose which value");
    expect(await s.finish(kept.id, { part: 1, words: "swim 3", metric: s.laps.slug })).toMatchObject([{ kind: "recorded" }]);
    expect(await s.rows()).toEqual([]);
    expect([await s.values(s.time.id), await s.values(s.laps.id)]).toEqual([1, 1]);
  });

  it("reads the message with what the sender may send to now, and keeps it while nothing fits", async () => {
    const s = await setup();
    await s.say("Payroll 5");
    const [kept] = await listKeptMessages(s.mine);
    expect(await s.finish(kept.id)).toMatchObject([{ kind: "no_match" }]);
    expect(await listKeptMessages(s.mine)).toEqual([kept]);
    await s.w.token(s.payroll.id, s.sender);
    expect(await s.finish(kept.id)).toMatchObject([{ kind: "recorded" }]);
    expect(await s.rows()).toEqual([]);
  });
});

describe("when it goes", () => {
  it("is not read after 7 days, and the job removes it", async () => {
    const s = await setup();
    await s.say("Payroll 5");
    const [kept] = await listKeptMessages(s.mine);
    const old = new Date(Date.now() - (KEPT_DAYS * 86_400_000 + 60_000)).toISOString();
    await db().from("kept_messages").update({ kept_at: old }).eq("id", kept.id).throwOnError();
    expect(await listKeptMessages(s.mine)).toEqual([]);
    await expect(s.finish(kept.id)).rejects.toThrow("no longer kept");
    await purgeExpiredKeptMessages();
    expect(await s.rows()).toEqual([]);
  });

  it("goes with the sender's membership", async () => {
    const s = await setup();
    await s.say("Payroll 5");
    await s.w.dropMember(s.sender);
    expect(await s.rows()).toEqual([]);
  });

  it("goes with a Contact who is removed", async () => {
    const s = await setup();
    const contact = await s.w.contact({ slack_handle: "@cleo" });
    await s.say("Payroll 5", {}, s.w.actor(contact, "member"));
    expect(await s.rows()).toHaveLength(1);
    await db().from("contacts").delete().eq("workspace_id", s.w.id).eq("person_id", contact).throwOnError();
    expect(await s.rows()).toEqual([]);
  });
});
