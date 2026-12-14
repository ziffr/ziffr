// The capture operation against the database (spec 0077, "Capture" and "Security"): every outcome, each refusal, and
// that a Metric the sender does not submit to is never named.
import { addDays, format, parseISO } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { captureValue, type CaptureInput, type CaptureOutcome, type CapturedPart } from "./capture";
import { listRememberedChoices, removeRememberedChoice } from "./remembered-choices";
import { isSealed, workspaceCipher } from "./workspace-keys";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
import { setQuickAdd, workspaceQuickAdd } from "./workspace-settings";
import { workspaceToday } from "./workspace-clock";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

const quiet = { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };

/** The one part of an answer, without its place and words, for a message that holds one value. */
function only(parts: CapturedPart[]): CaptureOutcome {
  expect(parts).toHaveLength(1);
  const outcome: Record<string, unknown> = { ...parts[0] };
  delete outcome.part;
  delete outcome.words;
  return outcome as CaptureOutcome;
}

/** A Workspace with a sender who submits to a daily "Calories" (also "kcal"), and a colleague with a Metric of their own. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const sender = await w.person("member");
  const other = await w.person("member");
  const calories = await w.metric(owner, { name: "Calories", period: "day", sources: ["slack", "web_form"], submission_rule: "overwrite" });
  const hidden = await w.metric(owner, { name: "Payroll", period: "day", sources: ["slack"] });
  await w.token(calories.id, sender);
  await w.token(hidden.id, other);
  const sayAll = async (message: string, over: Partial<CaptureInput> = {}) => (await captureValue(w.actor(sender, "member"), { message, source: "slack", sender: "U1", ...over }, quiet)).parts;
  const say = async (message: string, over: Partial<CaptureInput> = {}) => only(await sayAll(message, over));
  const today = await workspaceToday(w.id);
  const yesterday = format(addDays(parseISO(today), -1), "yyyy-MM-dd");
  const values = async (metricId: number) => (await db().from("observations").select("id").eq("workspace_id", w.id).eq("metric_id", metricId)).data?.length ?? 0;
  const sayAs = async (person: string, message: string, over: Partial<CaptureInput> = {}) => only((await captureValue(w.actor(person, "member"), { message, source: "slack", sender: "U2", ...over }, quiet)).parts);
  /** A Prompt for "Calories" that nobody answered yet. */
  const ask = async (person: string, period: string, over: Record<string, unknown> = {}) => {
    const { error } = await db().from("prompts").insert({ workspace_id: w.id, metric_id: calories.id, submitter_id: person, source: "slack", text: "Calories?", period_start: period, ...over });
    expect(error).toBeNull();
  };
  return { w, owner, sender, other, calories, hidden, say, sayAll, sayAs, ask, today, yesterday, values };
}

/** Someone, a member unless `role` says otherwise, who stands in for the sender of "Calories". */
async function standInFor(s: Awaited<ReturnType<typeof setup>>, role: "member" | "guest" = "member") {
  const standIn = await s.w.person(role);
  await db().from("tokens").update({ stand_in_id: standIn }).eq("metric_id", s.calories.id).eq("submitter_id", s.sender);
  await s.w.token(s.calories.id, standIn, { stands_in_for: s.sender });
  return standIn;
}

describe("captureValue", () => {
  it("records a value for a named Metric and answers with the total and Undo", async () => {
    const s = await setup();
    const first = await s.say("Calories 900");
    expect(first).toMatchObject({ kind: "recorded", status: "recorded", value: 900, metric: { slug: s.calories.slug, name: "Calories" }, period: { period: s.today }, total: { before: null, after: 900 } });
    expect(first.kind === "recorded" && first.undo).toBeTruthy();
    expect(await s.say("calories 1000")).toMatchObject({ kind: "recorded", status: "overwritten", total: { before: 900, after: 1000 } });
  });

  it("matches an Other Name, on the home page too", async () => {
    const s = await setup();
    await updateMetricDetails(s.w.actor(s.owner), s.calories.id, { name: "Calories", otherNames: ["kcal"] });
    expect(await s.say("1233 kcal", { source: "web_form", sender: undefined })).toMatchObject({ kind: "recorded", value: 1233 });
  });

  it("asks which Metric for a number alone, and records the pick", async () => {
    const s = await setup();
    expect(await s.say("900")).toEqual({ kind: "which_metric", choices: [{ slug: s.calories.slug, name: "Calories", value: 900, period: null }] });
    expect(await s.values(s.calories.id)).toBe(0);
    expect(await s.say("900", { pick: { metric: s.calories.slug } })).toMatchObject({ kind: "recorded", value: 900 });
  });

  it("never names or records a Metric the sender does not submit to", async () => {
    const s = await setup();
    expect(await s.say("Payroll 5")).toEqual({ kind: "no_match" });
    const picked = await s.say("900", { pick: { metric: s.hidden.slug } });
    expect(picked.kind).toBe("which_metric");
    expect(JSON.stringify(picked)).not.toContain("Payroll");
    expect(JSON.stringify(await s.say("Payroll 900", { pick: { metric: s.hidden.slug } }))).not.toContain("Payroll");
    expect(await s.values(s.hidden.id)).toBe(0);
  });

  it("asks about words, values and periods it cannot settle, and records nothing", async () => {
    const s = await setup();
    expect(await s.say("Calories about 900")).toMatchObject({ kind: "unclear", why: "unread_words" });
    expect(await s.say(`Calories ${"9".repeat(600)}`)).toEqual({ kind: "unclear", metrics: [], why: "too_long", unread: [] });
    expect(await s.say("Calories")).toMatchObject({ kind: "which_value", why: "no_number" });
    expect(await s.say("Calories 900 yesterday today")).toMatchObject({ kind: "which_period", why: "several_periods", choices: [] });
    expect(await s.say("Calories 900", { pick: { period: "2999-01-01" } })).toMatchObject({ kind: "which_period", why: "future_period" });
    expect(await s.say("Calories 900", { pick: { period: "x' or 1=1" } })).toMatchObject({ kind: "which_period", why: "no_such_period" });
    expect(await s.say("Calories 900 yesterday", { pick: { period: s.today } })).toMatchObject({ kind: "which_period", choices: [{ period: s.yesterday }] });
    expect(await s.values(s.calories.id)).toBe(0);
    expect(await s.say("Calories 900", { pick: { period: s.yesterday } })).toMatchObject({ kind: "recorded", period: { period: s.yesterday } });
  });

  it("refuses a way the Metric does not take, in words", async () => {
    const s = await setup();
    expect(await s.say("Calories 900", { source: "telegram" })).toMatchObject({ kind: "refused", reason: "rejected_source", metric: { slug: s.calories.slug } });
    expect(await s.values(s.calories.id)).toBe(0);
  });

  it("hands on the intake's refusal", async () => {
    const s = await setup();
    await db().from("metrics").update({ submission_rule: "reject" }).eq("id", s.calories.id);
    await s.say("Calories 900");
    expect(await s.say("Calories 901")).toMatchObject({ kind: "refused", reason: "rejected_duplicate" });
    expect(await s.values(s.calories.id)).toBe(1);
  });

  it("proposes a Correction for a locked period", async () => {
    const s = await setup();
    await s.say("Calories 900 yesterday");
    await db().from("period_states").upsert({ workspace_id: s.w.id, metric_id: s.calories.id, period_start: s.yesterday, state: "locked" }, { onConflict: "metric_id,period_start" });
    expect(await s.say("Calories 950 yesterday")).toMatchObject({ kind: "proposed", value: 950, period: { period: s.yesterday } });
  });

  it("tells a sender who only stands in no total and no replaced value", async () => {
    const s = await setup();
    await s.say("Calories 777 yesterday");
    const standIn = await standInFor(s);
    const answer = await s.sayAs(standIn, "Calories 5 yesterday");
    // Nobody asked them, so they may not fill in: refused, in words that hold nothing of the period.
    expect(answer).toMatchObject({ kind: "refused", reason: "rejected_fill_in" });
    expect(JSON.stringify(answer)).not.toContain("777");
    expect(await s.values(s.calories.id)).toBe(1);
  });

  it("asks a Stand-in which period by their own Prompts only, and no longer once that period's number is in", async () => {
    const s = await setup();
    const standIn = await standInFor(s);
    await s.ask(standIn, s.yesterday, { stands_in_for: s.sender });
    const question = { kind: "which_period", why: "last_missing", choices: [{ period: s.yesterday }, { period: s.today }] };
    const before = await s.sayAs(standIn, "Calories 5");
    expect(before).toMatchObject(question);
    expect(await s.values(s.calories.id)).toBe(0);
    await s.say("Calories 777 yesterday");
    // Yesterday's number is in now (whoever filled it): the Stand-in's Prompt for it is closed and nobody asks them again.
    expect(await s.sayAs(standIn, "Calories 5")).toMatchObject({ kind: "refused" });
    expect(await s.values(s.calories.id)).toBe(1);
  });

  it("does not ask a Stand-in about a period only the submitter was asked for", async () => {
    const s = await setup();
    const standIn = await standInFor(s);
    await s.ask(s.sender, s.yesterday);
    // Straight to the running period, which nobody asked them about, so they may not fill it in.
    expect(await s.sayAs(standIn, "Calories 5")).toMatchObject({ kind: "refused", reason: "rejected_fill_in" });
    expect(await s.values(s.calories.id)).toBe(0);
  });

  it("answers a sender who may not read with plain recorded, whatever became of an earlier value", async () => {
    const s = await setup();
    await s.say("Calories 777");
    // A Guest who stands in records their own value, so the In-period Aggregation meets the value already there.
    const guest = await standInFor(s, "guest");
    const answer = await s.sayAs(guest, "Calories 5");
    expect(answer).toMatchObject({ kind: "recorded", status: "recorded", period: { period: s.today }, total: null, undo: null, detail: "Recorded." });
    expect(JSON.stringify(answer)).not.toContain("777");
    await s.ask(guest, s.yesterday, { stands_in_for: s.sender });
    expect(await s.sayAs(guest, "Calories 6")).toMatchObject({ kind: "which_period", choices: [{ period: s.yesterday }, { period: s.today }] });
    expect(await s.sayAs(guest, "Calories 6", { pick: { period: s.yesterday } })).toMatchObject({ kind: "recorded", status: "recorded", period: { period: s.yesterday } });
  });

  it("says nothing to someone without a Token, and refuses an Access Key", async () => {
    const s = await setup();
    const nobody = await s.w.person("admin");
    expect(await captureValue(s.w.actor(nobody, "admin"), { message: "Calories 5", source: "slack" }, quiet)).toEqual({ parts: [{ part: 0, words: "", kind: "no_match" }] });
    await expect(captureValue({ ...s.w.actor(s.sender, "member"), key: { id: "1", scopes: [] } } as never, { message: "Calories 5", source: "slack" }, quiet)).rejects.toThrow(Forbidden);
    await expect(s.say("Calories 5", { source: "api" as never })).rejects.toThrow();
  });
});

describe("several values in one message", () => {
  /** Beside "Calories": daily "Steps" and "Weight" the sender submits to. */
  async function several() {
    const s = await setup();
    const steps = await s.w.metric(s.owner, { name: "Steps", period: "day", sources: ["slack"], submission_rule: "overwrite" });
    const weight = await s.w.metric(s.owner, { name: "Weight", period: "day", sources: ["slack"], submission_rule: "add", unit: "kg" });
    await s.w.token(steps.id, s.sender);
    await s.w.token(weight.id, s.sender);
    return { ...s, steps, weight };
  }

  it("records each, in order, with an answer of its own", async () => {
    const s = await several();
    expect(await s.sayAll("weight 81.2, steps 9000")).toMatchObject([
      { part: 0, words: "weight 81.2", kind: "recorded", value: 81.2, metric: { slug: s.weight.slug } },
      { part: 1, words: "steps 9000", kind: "recorded", value: 9000, metric: { slug: s.steps.slug } },
    ]);
    expect([await s.values(s.weight.id), await s.values(s.steps.id)]).toEqual([1, 1]);
  });

  it("lets an unclear part hold up no other, and takes a pick for that part alone", async () => {
    const s = await several();
    const message = "81 kg, steps 9000, calories lots, Payroll lots";
    const answer = await s.sayAll(message);
    expect(answer.map((p) => p.kind)).toEqual(["which_metric", "recorded", "unclear", "no_match"]);
    expect(JSON.stringify(answer.map((p) => ({ ...p, words: "" })))).not.toContain("Payroll");
    expect(await s.values(s.hidden.id)).toBe(0);
    await expect(s.sayAll(message, { pick: { part: 0, words: "steps 9000", metric: s.weight.slug } })).rejects.toThrow("Say which part");
    const picked = await s.sayAll(message, { pick: { part: 0, words: "81 kg", metric: s.weight.slug } });
    expect(picked).toMatchObject([{ part: 0, words: "81 kg", kind: "recorded", value: 81, metric: { slug: s.weight.slug } }]);
    expect([await s.values(s.weight.id), await s.values(s.steps.id)]).toEqual([1, 1]);
  });

  it("records nothing for a pick that names no part of several, or none that exists", async () => {
    const s = await several();
    for (const part of [undefined, 2, -1, 0.5, "0" as never])
      await expect(s.sayAll("weight 81, steps 9000", { pick: { part, words: "steps 9000", metric: s.steps.slug } })).rejects.toThrow("which part");
    // A place among several parts without that part's words is refused too.
    await expect(s.sayAll("weight 81, steps 9000", { pick: { part: 1, metric: s.steps.slug } })).rejects.toThrow("which part");
    expect([await s.values(s.weight.id), await s.values(s.steps.id)]).toEqual([0, 0]);
  });

  it("asks about a value whose period may be the one named beside another", async () => {
    const s = await several();
    const message = "yesterday, weight 81, steps 9000";
    const question = { kind: "which_period", why: "period_elsewhere", choices: [{ period: s.yesterday }, { period: s.today }] };
    expect(await s.sayAll(message)).toMatchObject([question, question]);
    expect(await s.values(s.weight.id)).toBe(0);
    expect(await s.sayAll(message, { pick: { part: 1, words: "steps 9000", period: s.yesterday } })).toMatchObject([{ part: 1, kind: "recorded", period: { period: s.yesterday } }]);
    expect(await s.sayAll("weight 81 today, steps 8000")).toMatchObject([{ kind: "recorded" }, { kind: "recorded" }]);
  });

  it("records neither of two values for one Metric and period unless they add up", async () => {
    const s = await several();
    expect(await s.sayAll("steps 9000, steps 8000")).toMatchObject([{ kind: "which_value", why: "several_numbers" }, { kind: "which_value", why: "several_numbers" }]);
    expect(await s.values(s.steps.id)).toBe(0);
    expect(await s.sayAll("weight 1, weight 2")).toMatchObject([{ kind: "recorded" }, { kind: "recorded", total: { before: 1, after: 3 } }]);
  });

  it("records nothing of a message with more than ten values", async () => {
    const s = await several();
    const message = Array.from({ length: 11 }, () => "weight 1").join(", ");
    expect(await s.sayAll(message)).toEqual([{ part: 0, words: "", kind: "unclear", metrics: [], why: "too_many", unread: [] }]);
    expect(await s.values(s.weight.id)).toBe(0);
  });

  it("keeps the other answers when one value fails", async () => {
    const s = await several();
    const failing = { ...quiet, afterValue: vi.fn(async () => []) };
    failing.afterValue.mockRejectedValueOnce(new Error("boom"));
    const { parts } = await captureValue(s.w.actor(s.sender, "member"), { message: "weight 81, steps 9000", source: "slack" }, failing);
    expect(parts).toMatchObject([{ part: 0, kind: "failed" }, { part: 1, kind: "recorded" }]);
  });
});

describe("remembered choices", () => {
  /** Beside "Calories": two daily Metrics the sender submits to that are both known as "run", and a second sender of both. */
  async function shared() {
    const s = await setup();
    const make = async (name: string) => {
      const m = await s.w.metric(s.owner, { name, period: "day", sources: ["slack"], submission_rule: "overwrite" });
      await updateMetricDetails(s.w.actor(s.owner), m.id, { name, otherNames: ["run"] });
      await s.w.token(m.id, s.sender);
      await s.w.token(m.id, s.other);
      return m;
    };
    const distance = await make("Running distance");
    const time = await make("Running time");
    const mine = s.w.actor(s.sender, "member");
    return { ...s, distance, time, mine };
  }
  const asked = { kind: "which_metric" };

  it("asks once, then sends the same words to the chosen Metric", async () => {
    const s = await shared();
    expect(await s.say("run 5")).toMatchObject(asked);
    expect(await listRememberedChoices(s.mine)).toEqual([]);
    expect(await s.say("run 5", { pick: { metric: s.time.slug } })).toMatchObject({ kind: "recorded", metric: { slug: s.time.slug } });
    expect(await s.say("RUN 6")).toMatchObject({ kind: "recorded", metric: { slug: s.time.slug }, value: 6 });
    expect(await listRememberedChoices(s.mine)).toEqual([{ id: expect.any(String), words: "run", metric: { slug: s.time.slug, name: "Running time" } }]);
    // A later choice takes the earlier one's place.
    await s.say("run 7", { pick: { metric: s.distance.slug } });
    expect(await listRememberedChoices(s.mine)).toMatchObject([{ words: "run", metric: { slug: s.distance.slug } }]);
  });

  it("keeps the words sealed where the Workspace seals", async () => {
    const s = await shared();
    await s.say("run 5", { pick: { metric: s.time.slug } });
    const { data } = await db().from("remembered_choices").select("words, words_index").eq("workspace_id", s.w.id).throwOnError();
    expect(data).toHaveLength(1);
    expect(isSealed(data![0].words as string)).toBe((await workspaceCipher(s.w.id)).sealing);
  });

  it("is one person's alone: another is asked, sees none and removes none", async () => {
    const s = await shared();
    await s.say("run 5", { pick: { metric: s.time.slug } });
    const [choice] = await listRememberedChoices(s.mine);
    expect(await s.sayAs(s.other, "run 5")).toMatchObject(asked);
    for (const actor of [s.w.actor(s.other, "member"), s.w.actor(s.owner, "owner")]) {
      expect(await listRememberedChoices(actor)).toEqual([]);
      await removeRememberedChoice(actor, choice.id);
    }
    expect(await listRememberedChoices(s.mine)).toHaveLength(1);
    await removeRememberedChoice(s.mine, choice.id);
    expect(await listRememberedChoices(s.mine)).toEqual([]);
    expect(await s.say("run 6")).toMatchObject(asked);
  });

  it("counts only while the person still submits to the Metric, and then does not name it", async () => {
    const s = await shared();
    await s.say("run 5", { pick: { metric: s.time.slug } });
    await db().from("tokens").delete().eq("metric_id", s.time.id).eq("submitter_id", s.sender).throwOnError();
    // Only one reading is left, which the message does not choose by itself: it is read as the one Metric it names.
    expect(await s.say("run 6")).toMatchObject({ kind: "recorded", metric: { slug: s.distance.slug } });
    expect(await listRememberedChoices(s.mine)).toMatchObject([{ words: "run", metric: null }]);
    expect(await s.values(s.time.id)).toBe(1);
  });

  it("remembers nothing for a bare number", async () => {
    const s = await shared();
    await s.say("5", { pick: { metric: s.time.slug } });
    expect(await listRememberedChoices(s.mine)).toEqual([]);
  });

  it("is a Contact's too, and ends when they are removed", async () => {
    const s = await shared();
    const contact = await s.w.contact({ slack_handle: "@cleo" });
    for (const m of [s.distance, s.time]) await s.w.token(m.id, contact);
    await s.sayAs(contact, "run 5", { pick: { metric: s.time.slug } });
    const kept = async () => (await db().from("remembered_choices").select("id").eq("workspace_id", s.w.id).throwOnError()).data?.length;
    expect(await kept()).toBe(1);
    await db().from("contacts").delete().eq("workspace_id", s.w.id).eq("person_id", contact).throwOnError();
    expect(await kept()).toBe(0);
  });

  it("ends with the person's membership", async () => {
    const s = await shared();
    await s.say("run 5", { pick: { metric: s.time.slug } });
    await s.w.dropMember(s.sender);
    expect((await db().from("remembered_choices").select("id").eq("workspace_id", s.w.id).throwOnError()).data).toEqual([]);
  });
});

describe("the Quick add switch", () => {
  it("is on by default, is set by an Owner or Admin only, and stops capture", async () => {
    const s = await setup();
    expect(await workspaceQuickAdd(s.w.actor(s.sender, "member"))).toBe(true);
    await expect(setQuickAdd(s.w.actor(s.sender, "member"), false)).rejects.toThrow(Forbidden);
    await expect(setQuickAdd(s.w.actor(s.owner), "off")).rejects.toThrow();
    await setQuickAdd(s.w.actor(s.owner), false);
    expect(await s.say("Calories 900")).toEqual({ kind: "off" });
    expect(await s.values(s.calories.id)).toBe(0);
  });
});
