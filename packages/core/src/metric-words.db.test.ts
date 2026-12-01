// A Metric found by a person's words against the real database (spec 0077, #1548; GLOSSARY: Access Key, Other Name,
// Submitter): only the Metrics the key's creator sends to with a Token of their own are found or named, and a key
// without both scopes gets no answer.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor } from "./actor";
import { db } from "./db";
import { metricsForWords, WORDS_PER_CALL } from "./metric-words";
import { updateMetricDetails } from "./metrics";
import { workspace } from "./test/db-fixtures";
import { setQuickAdd } from "./workspace-settings";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** A member who sends "Calories" (also "kcal"), "Energy" (also "kcal") and "Steps" (not by API), beside a "Payroll"
 * they do not see, a "Margin" they own but do not send to and a "Visitors" they only stand in for. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const make = async (owner: string, name: string, otherNames: string[] = [], over: Record<string, unknown> = {}) => {
    const m = await w.metric(owner, { name, sources: ["web_form", "api"], ...over });
    if (otherNames.length) await updateMetricDetails(w.actor(owner, owner === ben ? "member" : "owner"), m.id, { name, otherNames });
    return m;
  };
  const calories = await make(ben, "Calories", ["kcal"], { unit: "kcal", period: "day" });
  const energy = await make(ben, "Energy", ["kcal"]);
  const steps = await make(ben, "Steps", [], { sources: ["web_form"] });
  const payroll = await make(sara, "Payroll", ["wages"]);
  await make(ben, "Margin");
  const visitors = await make(sara, "Visitors");
  for (const m of [calories, energy, steps]) await w.token(m.id, ben);
  await w.token(payroll.id, sara);
  await w.token(visitors.id, sara, { stand_in_id: ben });
  await w.token(visitors.id, ben, { stands_in_for: sara });
  const key = async (scopes: ("metrics:read" | "values:submit" | "metrics:write")[] = ["metrics:read", "values:submit"], person = ben) => {
    const { secret } = await createAccessKey(w.actor(person, "member"), { name: "Assistant", scopes, expiresOn: inDays(30) });
    return (await actorForKey(secret)) as KeyActor;
  };
  return { w, sara, ben, calories, energy, steps, key };
}

describe("metricsForWords", () => {
  it("finds a Metric by its name or Other Name and gives every one that fits", async () => {
    const s = await setup();
    const found = await metricsForWords(await s.key(), ["calories", "KCAL", "calories today"]);
    expect(found[0]).toEqual({ words: "calories", metrics: [{ slug: s.calories.slug, name: "Calories", unit: "kcal", period: "day" }] });
    expect(found[1].metrics.map((m) => m.slug)).toEqual([s.calories.slug, s.energy.slug]);
    expect(found[2].metrics).toEqual([]);
  });

  it("names no Metric the creator does not send to with a Token of their own", async () => {
    const s = await setup();
    const found = await metricsForWords(await s.key(), ["Payroll", "wages", "Margin", "Visitors"]);
    expect(found.map((f) => f.metrics)).toEqual([[], [], [], []]);
  });

  it("also gives a Metric that takes no values from the API, after those that do", async () => {
    const s = await setup();
    const key = await s.key();
    expect((await metricsForWords(key, ["steps"]))[0].metrics.map((m) => m.slug)).toEqual([s.steps.slug]);
    await updateMetricDetails(s.w.actor(s.ben, "member"), s.steps.id, { name: "Steps", otherNames: ["calories"] });
    expect((await metricsForWords(key, ["calories"]))[0].metrics.map((m) => m.slug)).toEqual([s.calories.slug, s.steps.slug]);
  });

  it("names no archived Metric", async () => {
    const s = await setup();
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.calories.id);
    expect((await metricsForWords(await s.key(), ["calories"]))[0].metrics).toEqual([]);
  });

  it("answers a key without both scopes nothing, whether or not the words fit", async () => {
    const s = await setup();
    for (const scopes of [["values:submit"], ["metrics:read"]] as const) {
      const key = await s.key([...scopes]);
      for (const words of ["calories", "nothing of that name"]) await expect(metricsForWords(key, [words])).rejects.toBeInstanceOf(Forbidden);
    }
  });

  it("offers a new Metric, where nothing fits, only to a key that may create Metrics", async () => {
    const s = await setup();
    const all = ["metrics:read", "values:submit", "metrics:write"] as const;
    const without = await metricsForWords(await s.key(), ["Weight"]);
    expect(without[0]).not.toHaveProperty("offer");
    const found = await metricsForWords(await s.key([...all]), ["Weight", "Calories", "Margin", "Payroll", "Weight 75 kg yesterday"]);
    expect(found[0].offer).toEqual({
      text: expect.stringContaining("Create a new Metric “Weight”?"),
      metric: { name: "Weight", unit: "", format: "number", period: "day", submission_rule: "overwrite", submit: true },
    });
    expect(found[1]).not.toHaveProperty("offer");
    // Beside a Metric the creator sees, none; a Metric they do not see changes nothing, so the offer confirms no name.
    expect(found[2]).not.toHaveProperty("offer");
    expect(found[3].offer?.metric.name).toBe("Payroll");
    expect(found[4]).not.toHaveProperty("offer");
    expect((await db().from("metrics").select("id").eq("workspace_id", s.w.id).eq("name", "Weight").throwOnError()).data).toEqual([]);
  });

  it("offers nothing to a key whose creator is now a Guest, and nothing while Quick add is off", async () => {
    const s = await setup();
    const all = ["metrics:read", "values:submit", "metrics:write"] as const;
    // Someone who owns no Metric, so that their role can change.
    const cara = await s.w.person("member");
    const key = await s.key([...all], cara);
    const offered = async () => "offer" in (await metricsForWords(key, ["Weight"]).catch(() => [{}]))[0];
    const become = (role: "member" | "guest") => db().from("memberships").update({ role }).eq("workspace_id", s.w.id).eq("user_id", cara).throwOnError();
    expect(await offered()).toBe(true);
    await become("guest");
    expect(await offered()).toBe(false);
    await become("member");
    await setQuickAdd(s.w.actor(s.sara), false);
    expect(await offered()).toBe(false);
  });

  it("refuses a list that is empty, too long or holds words too long", async () => {
    const s = await setup();
    const key = await s.key();
    for (const words of [[], Array.from({ length: WORDS_PER_CALL + 1 }, () => "a"), ["a".repeat(201)]])
      await expect(metricsForWords(key, words)).rejects.toBeInstanceOf(Refused);
  });
});
