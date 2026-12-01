// The home page's way into Quick add against the database (spec 0077 part 2; GLOSSARY: Quick add, Submitter): the page
// offers a person only their own Metrics that take web form values, in the order they sent to them, and a choice shown
// there records the value once under their own name.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { captureValue, type CaptureInput } from "./capture";
import { db } from "./db";
import { finishKeptMessage } from "./kept-message-finish";
import { listKeptMessages } from "./kept-messages";
import { acceptMetricOffer } from "./metric-offer";
import { updateMetricDetails } from "./metrics";
import { QUICK_METRICS, quickAnswers, quickPickFrom, recentQuickMetrics } from "./quick-add-home";
import { setQuickAdd } from "./workspace-settings";
import { opened, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

const quiet = { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };

/** A sender who submits to three Metrics on the web form and one that takes Slack only; "Payroll" is someone else's. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const sender = await w.person("member");
  const other = await w.person("member");
  const make = async (name: string, submitter = sender, sources = ["web_form"]) => {
    const m = await w.metric(owner, { name, period: "day", sources, submission_rule: "overwrite" });
    await w.token(m.id, submitter);
    return m;
  };
  const calories = await make("Calories");
  const distance = await make("Running distance");
  const time = await make("Running time");
  await make("Slack only", sender, ["slack"]);
  await make("Payroll", other);
  const mine = w.actor(sender, "member");
  const send = (message: string, pick?: CaptureInput["pick"]) => captureValue(mine, { message, source: "web_form", pick }, quiet);
  const names = async (actor: Actor = mine) => (await recentQuickMetrics(actor)).map((m) => m.name);
  return { w, owner, sender, other, calories, distance, time, make, mine, send, names };
}

describe("the Metrics the page offers", () => {
  it("are the person's own that take web form values, by name until they send", async () => {
    const s = await setup();
    expect(await s.names()).toEqual(["Calories", "Running distance", "Running time"]);
    expect(await s.names(s.w.actor(s.other, "member"))).toEqual(["Payroll"]);
    // A role brings no Metric: the Workspace Owner submits to none.
    expect(await s.names(s.w.actor(s.owner, "owner"))).toEqual([]);
    expect(Object.keys((await recentQuickMetrics(s.mine))[0]).sort()).toEqual(["name", "slug"]);
  });

  it("start with those sent to last, and stop at the limit", async () => {
    const s = await setup();
    await s.send("Running time 30");
    expect(await s.names()).toEqual(["Running time", "Calories", "Running distance"]);
    for (let i = 0; i < QUICK_METRICS; i++) await s.make(`Extra ${i}`);
    expect(await s.names()).toHaveLength(QUICK_METRICS);
    expect((await s.names())[0]).toBe("Running time");
  });

  it("are none while Quick add is off or for someone outside, and a key is refused", async () => {
    const s = await setup();
    const elsewhere = await workspace();
    cleanups.push(elsewhere.cleanup);
    expect(await s.names({ ...s.mine, workspaceId: elsewhere.id })).toEqual([]);
    const key = { ...s.mine, key: { id: "k", scopes: [] } } as unknown as Actor;
    await expect(recentQuickMetrics(key)).rejects.toThrow(Forbidden);
    await expect(quickAnswers(key, [])).rejects.toThrow(Forbidden);
    await setQuickAdd(s.w.actor(s.owner), false);
    expect(await s.names()).toEqual([]);
  });
});

describe("a choice shown on the page", () => {
  it("records the value once, under the sender, from a message that was kept", async () => {
    const s = await setup();
    for (const m of [s.distance, s.time]) await updateMetricDetails(s.w.actor(s.owner), m.id, { name: m.id === s.time.id ? "Running time" : "Running distance", otherNames: ["run"] });
    const asked = await quickAnswers(s.mine, (await s.send("run 5")).parts);
    expect(asked).toMatchObject([{ tone: "ask", text: "Which Metric do you mean?", undo: null }]);
    const choice = asked[0].choices.find((c) => c.label.startsWith("Running time: "))!;
    const [kept] = await listKeptMessages(s.mine);
    const { parts } = await finishKeptMessage(s.mine, kept.id, { source: "web_form", pick: quickPickFrom(choice.pick) }, quiet);
    const done = await quickAnswers(s.mine, parts, choice.pick);
    expect(done).toMatchObject([{ tone: "done", choices: [] }]);
    expect(done[0].undo).not.toBeNull();
    const rows = (await db().from("observations").select("metric_id, submitter_id").eq("workspace_id", s.w.id).throwOnError()).data!;
    expect(rows).toEqual([{ metric_id: s.time.id, submitter_id: s.sender }]);
    expect(await listKeptMessages(s.mine)).toEqual([]);
  });

  it("never names another person's Metric", async () => {
    const s = await setup();
    const answers = await quickAnswers(s.mine, (await s.send("Payroll 5")).parts);
    expect(answers).toMatchObject([{ tone: "stop", choices: [] }]);
    expect(JSON.stringify(answers)).not.toContain("payroll");
  });
});

describe("a value that fits no Metric on the page", () => {
  it("is offered a new Metric, made by the yes and holding the value", async () => {
    const s = await setup();
    const sent = await s.send("Weight 75");
    const [kept] = await listKeptMessages(s.mine);
    const [answer] = await quickAnswers(s.mine, sent.parts, undefined, kept.id);
    expect(answer).toMatchObject({ tone: "stop", offer: "Weight 75", text: expect.stringContaining("Create a new Metric “Weight”?") });
    const yes = { keptId: kept.id, part: answer.part, words: quickPickFrom({ part: answer.part, words: answer.offer })!.words!, source: "web_form" } as const;
    const { metric, parts } = await acceptMetricOffer(s.mine, yes, quiet);
    expect(await quickAnswers(s.mine, parts)).toMatchObject([{ tone: "done", text: expect.stringContaining("Weight") }]);
    const stored = (await db().from("observations").select("id, value, value_sealed, submitter_id, source").eq("workspace_id", s.w.id).throwOnError()).data!;
    expect(await opened("observations", s.w.id, stored)).toMatchObject([{ value: 75, submitter_id: s.sender, source: "web_form" }]);
    expect((await s.names())[0]).toBe(metric.name);
  });

  it("is offered nothing while Quick add is off, and nothing to a Guest", async () => {
    const s = await setup();
    const sent = await s.send("Weight 75");
    const [kept] = await listKeptMessages(s.mine);
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.w.id).eq("user_id", s.sender).throwOnError();
    expect((await quickAnswers(s.mine, sent.parts, undefined, kept.id))[0]).not.toHaveProperty("offer");
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", s.sender).throwOnError();
    await setQuickAdd(s.w.actor(s.owner), false);
    expect((await quickAnswers(s.mine, sent.parts, undefined, kept.id))[0]).not.toHaveProperty("offer");
  });
});
