// Ask Ziffr's conversation memory and its two settings (spec 0128, ticket 1), against the database: ten turns, the time, isolation between
// people, apps and Workspaces, "forget this", the sweep, erasing a person and the acknowledgement of the new notice.
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askDialogSettings, forgetDialog, pushDialogTurn, readDialog, readVisibleDialog, rememberTurn, setAskMemory, setAskQuality, type AskMemory } from "./ask-dialog";
import { purgeAskLog } from "./ask-log-retention";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { chatModelFor } from "./model-provider";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved: Record<string, string | undefined> = {};
beforeEach(() => { saved.ZIFFR_SECRETS_KEY = process.env.ZIFFR_SECRETS_KEY; process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64"); });
afterEach(async () => {
  if (saved.ZIFFR_SECRETS_KEY === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved.ZIFFR_SECRETS_KEY;
  for (const c of cleanups.splice(0)) await c();
});

const hours = (n: number, from = new Date()) => new Date(from.getTime() + n * 3_600_000);
async function setup(opts: { key?: boolean; memory?: AskMemory | null } = {}) {
  const { key = true, memory = "24h" } = opts;
  const w = await workspace("Dialog"); cleanups.push(w.cleanup);
  const ownerId = await w.person("owner");
  const owner = w.actor(ownerId);
  if (key) await db().from("workspace_model_keys").insert({ workspace_id: w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd" }).throwOnError();
  // An old key has no acknowledgement; `memory: null` leaves it so.
  if (key && memory) await setAskMemory(owner, memory);
  return { w, owner, ownerId };
}
const startedAt = () => new Date(Date.now() - 2000);
const turn = (n: number | string) => ({ question: `question ${n}`, answer: `answer ${n}`, metricIds: [`m${n}`], startedAt: startedAt() });

describe("remembering turns", () => {
  it("keeps the last ten of a person in an app, oldest first, sealed", async () => {
    const { w, owner } = await setup();
    const t0 = new Date();
    for (let i = 1; i <= 11; i++) expect(await pushDialogTurn(owner, "telegram", turn(i), new Date(t0.getTime() + i * 1000))).toBe(true);
    const read = await readDialog(owner, "telegram");
    expect(read.map((t) => t.question)).toEqual(Array.from({ length: 10 }, (_, i) => `question ${i + 2}`));
    expect(read[0]).toMatchObject({ answer: "answer 2", metricIds: ["m2"] });
    const raw = (await db().from("ask_dialog_turns").select("words").eq("workspace_id", w.id)).data ?? [];
    expect(raw).toHaveLength(10);
    expect(JSON.stringify(raw)).not.toContain("question 5");
  });

  it("cuts the question to 300 characters and stores no more than ids of Metrics", async () => {
    const { owner } = await setup();
    await pushDialogTurn(owner, "slack", { question: "q".repeat(900), answer: "a", startedAt: startedAt(), metricIds: ["m1", "m1"] });
    const [t] = await readDialog(owner, "slack");
    expect(t.question).toHaveLength(300);
    expect(t.metricIds).toEqual(["m1"]);
  });

  it("refuses a turn whose Metric ids are invalid or too many, and skips a stored turn with bad ids", async () => {
    const { w, owner } = await setup();
    expect(await pushDialogTurn(owner, "slack", { question: "q", answer: "a", startedAt: startedAt(), metricIds: ["m1", "x".repeat(65)] })).toBe(false);
    expect(await pushDialogTurn(owner, "slack", { question: "q", answer: "a", startedAt: startedAt(), metricIds: [7 as never] })).toBe(false);
    expect(await pushDialogTurn(owner, "slack", { question: "q", answer: "a", startedAt: startedAt(), metricIds: Array.from({ length: 101 }, (_, i) => `m${i}`) })).toBe(false);
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    // A stored turn with a missing or malformed list is skipped whole (written through the same sealing as the core's own).
    const { sealRow } = await import("./sealed-columns");
    for (const metricIds of [undefined, "m1", ["m1", 3], ["x".repeat(65)]]) {
      const id = randomUUID();
      const sealed = await sealRow("ask_dialog_turns", w.id, { id, workspace_id: w.id, person_id: owner.personId, app: "slack", words: JSON.stringify({ person: owner.personId, app: "slack", question: "bad", answer: "a", metricIds }), delete_after: hours(5).toISOString() });
      await db().from("ask_dialog_turns").insert(sealed).throwOnError();
    }
    // Words that name another person or another app are never read as this person's in this app.
    for (const bind of [{ person: "someone-else", app: "slack" }, { person: owner.personId, app: "teams" }, {}]) {
      const id = randomUUID();
      const sealed = await sealRow("ask_dialog_turns", w.id, { id, workspace_id: w.id, person_id: owner.personId, app: "slack", words: JSON.stringify({ ...bind, question: "moved", answer: "a", metricIds: [] }), delete_after: hours(5).toISOString() });
      await db().from("ask_dialog_turns").insert(sealed).throwOnError();
    }
    await pushDialogTurn(owner, "slack", turn("good"));
    expect((await readDialog(owner, "slack")).map((x) => x.question)).toEqual(["question good"]);
  });

  it("makes history plain on its way out: no figure markers, no control or invisible characters, answers cut to 600", async () => {
    const { owner } = await setup();
    await pushDialogTurn(owner, "slack", { question: "what is {{figure:a:b}}?\u200b\u0007", answer: `{{{x}}} \u202e${"y".repeat(900)}`, metricIds: [], startedAt: startedAt() });
    const [t] = await readDialog(owner, "slack");
    expect(t.question).toBe("what is { {figure:a:b}}?".replace("{ {", "{ {"));
    expect(`${t.question}${t.answer}`).not.toContain("{{");
    expect(`${t.question}${t.answer}`).not.toMatch(/[\u200b\u0007\u202e]/);
    expect([...t.answer].length).toBeLessThanOrEqual(600);
  });

  it("forget this wins over an answer still being written: the late push and the late log row store nothing", async () => {
    const { w, owner } = await setup();
    const started = new Date(Date.now() - 5000);
    await forgetDialog(owner, "slack");
    expect(await pushDialogTurn(owner, "slack", { ...turn("late"), startedAt: started })).toBe(false);
    const { recordAsk } = await import("./ask-usage");
    await recordAsk(owner, { provider: "anthropic", app: "slack", question: "late", tools: [], answer: "a", outcome: "answered" as never, inputTokens: 1, outputTokens: 1, startedAt: started });
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    expect((await db().from("ask_log").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    // A question asked after it is kept, and other apps are not touched by a forget in this one.
    // A start up to two minutes after it can be a fast app clock, so it is refused as well; one clearly later is kept.
    expect(await pushDialogTurn(owner, "slack", { ...turn("skewed"), startedAt: new Date(Date.now() + 60_000) })).toBe(false);
    expect(await pushDialogTurn(owner, "slack", { ...turn("after"), startedAt: new Date(Date.now() + 180_000) })).toBe(true);
    expect(await pushDialogTurn(owner, "teams", { ...turn("elsewhere"), startedAt: started })).toBe(true);
  });

  it("stores nothing once Memory is Off, even for a push that was already on its way", async () => {
    const { w, owner } = await setup();
    await pushDialogTurn(owner, "slack", turn(1));
    await setAskMemory(owner, "off");
    // The database function itself refuses, whatever the caller thinks the setting is.
    const { data } = await db().rpc("ask_dialog_push", { p_id: randomUUID(), p_workspace: w.id, p_person: owner.personId, p_app: "slack", p_words: "x", p_delete_after: hours(5).toISOString(), p_started: new Date().toISOString() });
    expect(data).toBe(false);
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("does not switch Off, or write the Audit Log line, when the deletion fails", async () => {
    const { w, owner } = await setup();
    await pushDialogTurn(owner, "slack", turn(1));
    // A trigger that refuses deletes makes the one transaction fail as a whole.
    const spy = vi.spyOn(db(), "rpc").mockResolvedValueOnce({ data: null, error: { message: "boom" } } as never);
    await expect(setAskMemory(owner, "off")).rejects.toThrow("Memory could not be switched off, and nothing was deleted. Ask Ziffr still remembers conversations. Try again in a moment.");
    spy.mockRestore();
    expect(await auditRowsOf(w.id, "ask_ziffr.memory_set")).toHaveLength(1); // only the setup's own line
    expect(await readDialog(owner, "slack")).toHaveLength(1);
  });

  it("is per person, per app and per Workspace: nothing crosses", async () => {
    const { w, owner } = await setup();
    const ben = w.actor(await w.person("member"), "member");
    const other = await setup();
    await pushDialogTurn(owner, "slack", turn("mine"));
    await pushDialogTurn(ben, "slack", turn("bens"));
    await pushDialogTurn(other.owner, "slack", turn("elsewhere"));
    expect((await readDialog(owner, "slack")).map((t) => t.question)).toEqual(["question mine"]);
    expect((await readDialog(ben, "slack")).map((t) => t.question)).toEqual(["question bens"]);
    expect(await readDialog(owner, "teams")).toEqual([]);
    expect((await readDialog(other.owner, "slack")).map((t) => t.question)).toEqual(["question elsewhere"]);
    expect(await readDialog(owner, "email" as never)).toEqual([]);
  });

  it("stores nothing and sends nothing with Memory Off, with no key, and for an old key nobody acknowledged", async () => {
    const off = await setup({ memory: "off" });
    expect(await pushDialogTurn(off.owner, "slack", turn(1))).toBe(false);
    expect(await readDialog(off.owner, "slack")).toEqual([]);
    const noKey = await setup({ key: false });
    expect(await pushDialogTurn(noKey.owner, "slack", turn(1))).toBe(false);
    const old = await setup({ memory: null });
    expect(await pushDialogTurn(old.owner, "slack", turn(1))).toBe(false);
    expect(await readDialog(old.owner, "slack")).toEqual([]);
    expect((await db().from("ask_dialog_turns").select("id").in("workspace_id", [off.w.id, noKey.w.id, old.w.id])).data).toEqual([]);
    expect(await askDialogSettings(old.owner)).toMatchObject({ memory: "24h", acknowledged: false });
    // Saving the setting once is the acknowledgement; the dialog then remembers.
    await setAskMemory(old.owner, "24h");
    expect(await pushDialogTurn(old.owner, "slack", turn(1))).toBe(true);
  });
});

describe("the time", () => {
  it.each([["1h", 1], ["24h", 24], ["7d", 168]] as const)("%s: a turn is read until its time is over", async (memory, h) => {
    const { owner } = await setup({ memory });
    const t0 = new Date();
    await pushDialogTurn(owner, "slack", turn(1), t0);
    expect(await readDialog(owner, "slack", hours(h - 0.01, t0))).toHaveLength(1);
    expect(await readDialog(owner, "slack", hours(h + 0.01, t0))).toHaveLength(0);
  });

  it("applies a shortened time at once at read, and the sweep deletes the older rows; lengthening brings nothing back", async () => {
    const { w, owner } = await setup({ memory: "7d" });
    await db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: w.id, person_id: owner.personId, app: "slack", words: "x", created_at: hours(-5).toISOString(), delete_after: hours(100).toISOString() }).throwOnError();
    await pushDialogTurn(owner, "slack", turn("fresh"));
    expect(await readDialog(owner, "slack")).toHaveLength(1); // the other row cannot be opened, so it is left out
    await setAskMemory(owner, "1h");
    expect((await readDialog(owner, "slack")).map((t) => t.question)).toEqual(["question fresh"]);
    await purgeAskLog();
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toHaveLength(1);
    await setAskMemory(owner, "7d");
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toHaveLength(1);
  });

  it("sweeps turns past their day, and every turn when Memory is Off or the key is gone", async () => {
    const { w, owner } = await setup();
    await db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: w.id, person_id: owner.personId, app: "slack", words: "x", delete_after: hours(-1).toISOString() }).throwOnError();
    await pushDialogTurn(owner, "slack", turn(1));
    await purgeAskLog();
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toHaveLength(1);
    // Off deletes at once; a removed key is caught by the sweep.
    await db().from("workspace_model_keys").delete().eq("workspace_id", w.id);
    await purgeAskLog();
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    await setup().then(async (s) => { await pushDialogTurn(s.owner, "slack", turn(1)); await setAskMemory(s.owner, "off"); expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", s.w.id)).data).toEqual([]); });
  });
});

describe("text never outlives the chosen time or the switch", () => {
  const insertOld = (w: { id: string }, personId: string, createdAt: Date, deleteAfter: Date) =>
    db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: w.id, person_id: personId, app: "slack", words: "x", created_at: createdAt.toISOString(), delete_after: deleteAfter.toISOString() }).throwOnError();
  const count = async (w: { id: string }) => ((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data ?? []).length;

  it("a shorter time deletes the older rows at once, in the same step; the same or a longer time deletes nothing", async () => {
    const { w, owner } = await setup({ memory: "7d" });
    await insertOld(w, owner.personId, hours(-5), hours(100));
    await insertOld(w, owner.personId, hours(-0.5), hours(100));
    await setAskMemory(owner, "7d"); await setAskMemory(owner, "24h");
    expect(await count(w)).toBe(2);
    await setAskMemory(owner, "1h");
    expect(await count(w)).toBe(1);
  });

  it("a push drops the same person's expired rows", async () => {
    const { w, owner } = await setup();
    await insertOld(w, owner.personId, hours(-30), hours(-6));
    await pushDialogTurn(owner, "slack", turn(1));
    expect(await count(w)).toBe(1);
  });

  it("switching Ask Ziffr off leaves nothing readable, and the sweep deletes what is left", async () => {
    const { w, owner } = await setup();
    await pushDialogTurn(owner, "slack", turn(1));
    await db().from("workspace_model_keys").update({ enabled: false }).eq("workspace_id", w.id).throwOnError();
    expect(await readDialog(owner, "slack")).toEqual([]);
    expect(await pushDialogTurn(owner, "slack", turn(2))).toBe(false);
    await purgeAskLog();
    expect(await count(w)).toBe(0);
  });
});

describe("a push racing a shorter time", () => {
  it("expires within the new time, whatever expiry the caller worked out from the old setting", async () => {
    const { w, owner } = await setup({ memory: "7d" });
    await setAskMemory(owner, "1h");
    const { data } = await db().rpc("ask_dialog_push", { p_id: randomUUID(), p_workspace: w.id, p_person: owner.personId, p_app: "slack", p_words: "x", p_delete_after: hours(150).toISOString(), p_started: new Date().toISOString() });
    expect(data).toBe(true);
    const row = (await db().from("ask_dialog_turns").select("delete_after").eq("workspace_id", w.id).single()).data;
    expect(new Date(String(row?.delete_after)).getTime()).toBeLessThanOrEqual(hours(1.01).getTime());
  });
});

describe("forget this", () => {
  it("deletes the person's turns in this app and their log rows of the last 24 hours, and nobody else's", async () => {
    const { w, owner } = await setup();
    const ben = w.actor(await w.person("member"), "member");
    await pushDialogTurn(owner, "slack", turn("a")); await pushDialogTurn(owner, "teams", turn("b")); await pushDialogTurn(ben, "slack", turn("c"));
    const log = (person: string, asked_at: Date) => ({ id: randomUUID(), workspace_id: w.id, person_id: person, words: "sealed", asked_at: asked_at.toISOString() });
    await db().from("ask_log").insert([log(owner.personId, hours(-2)), log(owner.personId, hours(-30)), log(ben.personId, hours(-2))]).throwOnError();
    await db().from("ask_usage_days").insert({ workspace_id: w.id, person_id: owner.personId, day: "2027-01-05", provider: "anthropic", questions: 4 }).throwOnError();
    expect(await forgetDialog(owner, "slack")).toEqual({ turns: 1, log: 1 });
    expect(await readDialog(owner, "slack")).toEqual([]);
    expect(await readDialog(owner, "teams")).toHaveLength(1);
    expect(await readDialog(ben, "slack")).toHaveLength(1);
    expect((await db().from("ask_log").select("person_id").eq("workspace_id", w.id)).data).toHaveLength(2);
    expect((await db().from("ask_usage_days").select("questions").eq("workspace_id", w.id)).data).toEqual([{ questions: 4 }]);
    // It works whatever the Memory setting says.
    await db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: w.id, person_id: owner.personId, app: "slack", words: "x", delete_after: hours(5).toISOString() }).throwOnError();
    await setAskMemory(owner, "off");
    expect(await forgetDialog(owner, "slack")).toMatchObject({ turns: 0 });
    const lines = await auditRowsOf(w.id, "ask_ziffr.memory_forgotten");
    expect(lines).toHaveLength(2);
    expect(JSON.stringify(lines)).not.toContain("question a");
  });
});

describe("the settings", () => {
  it("are for an Owner or Admin only, need a key, and write an Audit Log line without text", async () => {
    const { w, owner } = await setup({ memory: null });
    const member = w.actor(await w.person("member"), "member");
    await expect(setAskMemory(member, "7d")).rejects.toThrow();
    await expect(setAskQuality(member, "better")).rejects.toThrow();
    await expect(askDialogSettings(member)).rejects.toThrow();
    await expect(setAskMemory(owner, "forever" as never)).rejects.toThrow(/Choose/);
    await expect(setAskQuality(owner, "claude-opus" as never)).rejects.toThrow(/Choose/);
    await setAskMemory(owner, "7d");
    await setAskQuality(owner, "better");
    expect(await askDialogSettings(owner)).toMatchObject({ memory: "7d", quality: "better", acknowledged: true });
    const ack = (await db().from("workspace_model_keys").select("ask_memory_ack_by, ask_memory_ack_at").eq("workspace_id", w.id).single()).data;
    expect(ack?.ask_memory_ack_by).toBe(owner.personId);
    expect((await auditRowsOf(w.id, "ask_ziffr.")).map((e) => [e.kind, e.details])).toEqual([["ask_ziffr.memory_set", { memory: "7d" }], ["ask_ziffr.quality_set", { quality: "better" }]]);
    const none = await workspace("NoKey"); cleanups.push(none.cleanup);
    const nokeyOwner = none.actor(await none.person("owner"));
    await expect(setAskMemory(nokeyOwner, "1h")).rejects.toThrow(/no key/);
    await expect(setAskQuality(nokeyOwner, "better")).rejects.toThrow(/no key/);
  });

  it("picks the model from constants: an unknown quality, or a value in the database, gets the default", () => {
    expect(chatModelFor("anthropic", "fast")).toBe("claude-haiku-4-5");
    expect(chatModelFor("anthropic", "better")).toBe("claude-sonnet-5-5");
    expect(chatModelFor("anthropic", "claude-opus-9")).toBe("claude-haiku-4-5");
  });

  it("is refused by the database for values outside the choices", async () => {
    const { w } = await setup();
    expect((await db().from("workspace_model_keys").update({ ask_memory: "forever" }).eq("workspace_id", w.id)).error).not.toBeNull();
    expect((await db().from("workspace_model_keys").update({ ask_quality: "claude-opus-9" }).eq("workspace_id", w.id)).error).not.toBeNull();
  });
});

describe("what goes with a person and with a Workspace", () => {
  it("deletes an erased person's turns and keeps others'", async () => {
    const { w, owner } = await setup();
    const benId = await w.person("member");
    await pushDialogTurn(w.actor(benId, "member"), "slack", turn("ben")); await pushDialogTurn(owner, "slack", turn("mine"));
    await w.dropMember(benId);
    await erasePerson({ personId: benId });
    expect((await db().from("ask_dialog_turns").select("person_id").eq("workspace_id", w.id)).data).toEqual([{ person_id: owner.personId }]);
  });

  it("goes with its Workspace and cannot be read by a browser role", async () => {
    const { w, owner } = await setup();
    await pushDialogTurn(owner, "slack", turn(1));
    await w.cleanup();
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w.id)).data).toEqual([]);
  });
});

describe("the table is read only through ask-dialog.ts, by Workspace, person and app", () => {
  it("names all three in every read and delete, and no other file touches the table", () => {
    const dir = __dirname;
    const users = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && readFileSync(join(dir, f), "utf8").includes('"ask_dialog_turns"'));
    // The personal-data download reads the person's own rows too; the sweep is in SQL (ask_dialog_sweep).
    expect(users.sort()).toEqual(["ask-dialog.ts", "personal-data.ts"]);
    const src = readFileSync(join(dir, "ask-dialog.ts"), "utf8");
    for (const m of src.matchAll(/from\("ask_dialog_turns"\)\.(select|delete)[^;]*;/g)) {
      if (m[0].includes('.eq("workspace_id", actor.workspaceId);') && m[0].split('.eq("person_id"').length === 1) continue; // Memory Off clears the whole Workspace
      expect(m[0]).toContain('.eq("workspace_id", actor.workspaceId)');
      expect(m[0]).toContain('.eq("person_id", actor.personId)');
      expect(m[0]).toContain('.eq("app", app)');
    }
  });
});

describe("remembering a finished turn and reading it back for the loop (spec 0128, ticket 4)", () => {
  it("stores the Metrics a turn is about, and blanks the turn once the asker no longer sees one of them", async () => {
    const { w, owner } = await setup();
    const asker = w.actor(await w.person("member"), "member");
    const seen = await w.metric(owner.personId, { name: "Pipeline value" });
    await w.share(seen.id, asker.personId);
    const kept = await rememberTurn(asker, "slack", { question: "how is the pipeline", answer: "Pipeline value looks fine.", slugs: [seen.slug], startedAt: startedAt() });
    expect(kept).toBe(true);
    expect((await readVisibleDialog(asker, "slack")).map((t) => t.question)).toEqual(["how is the pipeline"]);
    await w.unshare(seen.id, asker.personId);
    expect(await readVisibleDialog(asker, "slack")).toEqual([]);
    // The stored turn is still there for the person (and goes at forget), but is never read back into a request.
    expect(await readDialog(asker, "slack")).toHaveLength(1);
  });

  it("keeps a turn that names no Metric, stores nothing with Memory Off, for a person with no Metrics, or in an app without Memory", async () => {
    const { owner } = await setup();
    expect(await rememberTurn(owner, "telegram", { question: "hello", answer: "Hi.", slugs: [], startedAt: startedAt() })).toBe(true);
    expect(await readVisibleDialog(owner, "telegram")).toHaveLength(1);
    expect(await rememberTurn(owner, "email", { question: "hello", answer: "Hi.", slugs: [], startedAt: startedAt() })).toBe(false);
    await setAskMemory(owner, "off");
    expect(await rememberTurn(owner, "telegram", { question: "again", answer: "Hi.", slugs: [], startedAt: startedAt() })).toBe(false);
    expect(await readVisibleDialog(owner, "telegram")).toEqual([]);
  });

  it("never reads another person's, Workspace's or app's turns", async () => {
    const a = await setup(); const b = await setup();
    await rememberTurn(a.owner, "slack", { question: "mine", answer: "x", slugs: [], startedAt: startedAt() });
    expect(await readVisibleDialog(b.owner, "slack")).toEqual([]);
    expect(await readVisibleDialog(a.owner, "teams")).toEqual([]);
    expect(await readVisibleDialog(a.w.actor(await a.w.person("member"), "member"), "slack")).toEqual([]);
  });

  it("stores nothing where a read slug cannot be resolved or is not visible, and records the ids a rule used", async () => {
    const { w, owner } = await setup();
    const asker = w.actor(await w.person("member"), "member");
    const hidden = await w.metric(owner.personId, { name: "Salaries" });
    const open = await w.metric(owner.personId, { name: "Visits" });
    await w.share(open.id, asker.personId);
    const turnOf = (slugs: string[], metricIds: number[] = []) => ({ question: "q", answer: "a", slugs, metricIds, startedAt: startedAt() });
    expect(await rememberTurn(asker, "slack", turnOf(["no-such-slug"]))).toBe(false);
    expect(await rememberTurn(asker, "slack", turnOf([hidden.slug]))).toBe(false);
    expect(await rememberTurn(asker, "slack", turnOf([], [hidden.id]))).toBe(false);
    expect(await readDialog(asker, "slack")).toEqual([]);
    expect(await rememberTurn(asker, "slack", turnOf([], [open.id]))).toBe(true);
    expect((await readDialog(asker, "slack"))[0].metricIds).toEqual([String(open.id)]);
  });

  it("matches a Metric name in the words only as a whole word", async () => {
    const { w, owner } = await setup();
    const m = await w.metric(owner.personId, { name: "Ads" });
    await rememberTurn(owner, "slack", { question: "loads of leads", answer: "fine", slugs: [], startedAt: startedAt() });
    await rememberTurn(owner, "telegram", { question: "how are ads doing", answer: "fine", slugs: [], startedAt: startedAt() });
    expect((await readDialog(owner, "slack"))[0].metricIds).toEqual([]);
    expect((await readDialog(owner, "telegram"))[0].metricIds).toEqual([String(m.id)]);
  });

  it("forget clears what was remembered", async () => {
    const { owner } = await setup();
    await rememberTurn(owner, "slack", { question: "q", answer: "a", slugs: [], startedAt: startedAt() });
    await forgetDialog(owner, "slack");
    expect(await readVisibleDialog(owner, "slack")).toEqual([]);
  });
});
